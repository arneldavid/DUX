import { z } from 'zod';
import { AiService, type AiConnection } from '../services/ai';
import { resolveModel } from '../shared/models';
import { PROVIDERS, PROVIDER_INFO, PROVIDER_SECRET_KEY, hostPermissionPattern, normalizeBaseUrl, type ProviderId } from '../shared/providers';
import { credentialProblem, normalizeBaseId } from '../shared/credentials';
import type { ModelRun } from '../features/letters/service';
import { withLocalSignature } from '../features/letters/prompt';
import { listen, type Handlers } from '../messaging/router';
import { chromeKv } from '../storage/kv';
import { localApplications, localProfile, localSecrets, localSettings, localSnippets } from '../storage/repositories/local';
import { STORAGE_KEYS } from '../shared/constants';
import { readVersioned, writeVersioned } from '../storage/versioned';
import { WriteDraftSchema, jobUrlOf, mergeQa } from '../features/capture/draft';
import { DuxError } from '../shared/errors';
import { activeTabInfo, captureActiveTab, guessCompanyWebsite } from '../features/capture/service';
import { askQuestion, generateLetter, reviseLetter, shortMessage } from '../features/letters/service';
import { normalizeCompanyOrigin, researchCompany, sameCompanySite, summarizeCompanyText } from '../features/research/service';
import { applyStatus, dashboard, dueFollowUps, fromCsv, makeApplicationFromDraft, toCsv } from '../features/tracker/service';
import { buildTagSystemPrompt, buildTagUserPrompt, parseSuggestedTags } from '../features/tracker/tags';
import { canAutofillUrl, materializeStarterSnippets, reorderSnippets, sortSnippets } from '../features/snippets/service';
import { airtableTestConnection } from '../services/airtable';
import { syncWithAirtable } from '../features/sync/service';
import { reconcile } from '../features/sync/merge';
import {
  AiSettingsSchema,
  LocalPrefsSchema,
  ProfileSchema,
  SettingsSchema,
  SnippetSchema,
  SNIPPET_CATEGORIES,
  type Application,
  type Secrets,
  type Settings,
  type Snippet,
} from '../storage/schema';

/** Background service worker: the only place that calls external APIs and reads secrets (spec section 4). */
export default defineBackground(() => {
  const settings = localSettings(chromeKv);
  const profile = localProfile(chromeKv);
  const secrets = localSecrets(chromeKv);
  const applications = localApplications(chromeKv);
  const snippets = localSnippets(chromeKv);
  const ai = new AiService();

  /** Builds the connection for a provider: its key from secrets, and for LM Studio the server address. */
  const connectionFor = async (provider: ProviderId, baseUrlOverride?: string): Promise<AiConnection> => {
    const info = PROVIDER_INFO[provider];
    const apiKey = (await secrets.get())[PROVIDER_SECRET_KEY[provider]].trim();
    if (info.requiresKey && !apiKey) throw new DuxError('no_api_key', `Add your ${info.keyLabel} in Settings → AI providers first.`);
    if (provider !== 'lmstudio') return { provider, apiKey };
    const baseUrl = normalizeBaseUrl(baseUrlOverride ?? (await settings.get()).ai.lmstudio.baseUrl);
    const pattern = hostPermissionPattern(baseUrl);
    if (!baseUrl || !pattern) throw new DuxError('bad_request', 'The LM Studio server address is not valid. Fix it in Settings → AI providers.');
    // Without host access the browser blocks the call (LM Studio doesn't send CORS headers by default).
    if (!(await chrome.permissions.contains({ origins: [pattern] }))) {
      throw new DuxError('no_access', 'DUX needs permission to reach LM Studio. Open Settings → AI providers → LM Studio and press Test connection.');
    }
    return { provider, apiKey, baseUrl };
  };

  /**
   * Chrome stops an idle service worker after 30 s; calling an extension API resets that timer
   * (https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle).
   * Slow models, especially local ones, can take longer, so AI calls ping while they run.
   */
  const withKeepAlive = async <T>(work: () => Promise<T>): Promise<T> => {
    const timer = setInterval(() => void chrome.runtime.getPlatformInfo().catch(() => {}), 20_000);
    try {
      return await work();
    } finally {
      clearInterval(timer);
    }
  };

  /** Resolves the model the user picked (or the default) and its connection. */
  const modelRun = async (requested: string): Promise<ModelRun> => {
    const cfg = await settings.get();
    const model = resolveModel(cfg.ai, requested, cfg.defaultModel);
    if (!model) throw new DuxError('no_model', 'Add a model in Settings → AI providers first.');
    return { ai, conn: await connectionFor(model.provider), model };
  };

  const getPrefs = () => readVersioned(chromeKv, STORAGE_KEYS.localPrefs, LocalPrefsSchema, LocalPrefsSchema.parse({}));

  /**
   * Desktop notification when an AI result is ready, if the user wants one.
   * https://developer.chrome.com/docs/extensions/reference/api/notifications
   */
  const notifyResult = async (title: string, message: string): Promise<void> => {
    try {
      if (!chrome.notifications || !(await getPrefs()).notifyOnResult) return;
      await chrome.notifications.create(`dux-result-${Date.now()}`, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('/icon/128.png'),
        title,
        message,
        priority: 1,
      });
    } catch {
      // A notification is a nice-to-have; never fail the request because of it.
    }
  };
  chrome.notifications?.onClicked.addListener((id) => {
    if (!id.startsWith('dux-result-')) return;
    void chrome.notifications.clear(id);
    void chrome.windows.getLastFocused().then((w) => (w.id !== undefined ? chrome.windows.update(w.id, { focused: true }) : undefined)).catch(() => {});
  });

  const letterTitle = (draft: z.infer<typeof WriteDraftSchema>): string =>
    [draft.jobForm.company.trim(), draft.jobForm.roleTitle.trim()].filter(Boolean).join(' · ');

  const tagRequest = (run: ModelRun, system: string, user: string) => ({
    model: run.model.config.id,
    system,
    messages: [{ role: 'user' as const, content: user }],
    maxTokens: Math.max(128, Math.min(512, run.model.config.maxTokens ?? 256)),
    temperature: run.model.config.temperature,
    effort: run.model.config.effort,
  });

  const hasSidePanel = typeof chrome.sidePanel?.open === 'function';
  const SNIPPET_MENU_ROOT = 'dux-snippets-root';
  const SNIPPET_MENU_PREFIX = 'dux-snippet:';
  const AIRTABLE_META_KEY = 'dux:airtable-meta';
  const ConfigBundleSchema = z.object({
    version: z.literal(1),
    exportedAt: z.string(),
    settings: SettingsSchema,
    profile: ProfileSchema,
    snippets: z.array(SnippetSchema),
  });
  const AirtableMetaSchema = z.object({
    month: z.string().default(() => new Date().toISOString().slice(0, 7)),
    callsThisMonth: z.number().int().min(0).default(0),
    configDirty: z.boolean().default(true),
    /** Airtable record IDs of records deleted in DUX, removed from Airtable on the next sync. */
    deletedApplications: z.array(z.string()).default([]),
    deletedSnippets: z.array(z.string()).default([]),
    lastSyncAt: z.string().default(''),
    /** Goes up on every profile/settings edit, so a sync only clears configDirty if nothing was edited meanwhile. */
    configVersion: z.number().int().min(0).default(0),
  });
  type AirtableMeta = z.infer<typeof AirtableMetaSchema>;

  const getAirtableMeta = async (): Promise<AirtableMeta> =>
    readVersioned(chromeKv, AIRTABLE_META_KEY, AirtableMetaSchema, AirtableMetaSchema.parse({}));
  // Meta is read-modify-written from several places at once (parallel downloads, deletes); one change at a time.
  let metaLock: Promise<unknown> = Promise.resolve();
  const updateAirtableMeta = (change: (meta: AirtableMeta) => AirtableMeta): Promise<AirtableMeta> => {
    const next = metaLock.then(async () => {
      const meta = change(await getAirtableMeta());
      await writeVersioned(chromeKv, AIRTABLE_META_KEY, AirtableMetaSchema, meta);
      return meta;
    });
    metaLock = next.catch(() => {});
    return next;
  };
  const markConfigDirty = async (): Promise<void> => {
    await updateAirtableMeta((m) => ({ ...m, configDirty: true, configVersion: m.configVersion + 1 }));
  };
  const bumpAirtableCall = async (): Promise<void> => {
    const month = new Date().toISOString().slice(0, 7);
    await updateAirtableMeta((m) => (m.month !== month
      ? { ...m, month, callsThisMonth: 1 }
      : { ...m, callsThisMonth: m.callsThisMonth + 1 }));
  };
  /** Remembers that a synced record was deleted here, so the next sync deletes it in Airtable too. */
  const rememberDeleted = async (kind: 'deletedApplications' | 'deletedSnippets', recordId: string | null | undefined) => {
    if (!recordId) return;
    await updateAirtableMeta((m) => (m[kind].includes(recordId) ? m : { ...m, [kind]: [...m[kind], recordId] }));
  };
  const forgetDeleted = async (kind: 'deletedApplications' | 'deletedSnippets', recordId: string | null | undefined) => {
    if (!recordId) return;
    await updateAirtableMeta((m) => (m[kind].includes(recordId) ? { ...m, [kind]: m[kind].filter((x) => x !== recordId) } : m));
  };
  const toSyncState = async () => ((await settings.get()).airtable.enabled ? 'pending' : 'local-only') as Application['syncState'];

  const insertInFocusedField = async (tabId: number, value: string, frameId?: number): Promise<boolean> => {
    const [result] = await chrome.scripting.executeScript({
      target: frameId === undefined ? { tabId } : { tabId, frameIds: [frameId] },
      func: (text: string) => {
        const active = document.activeElement as (HTMLInputElement | HTMLTextAreaElement | HTMLElement | null);
        if (!active) return false;
        if (active instanceof HTMLInputElement) {
          const disallowed = ['password', 'file', 'hidden'];
          if (disallowed.includes(active.type)) return false;
          const start = active.selectionStart ?? active.value.length;
          const end = active.selectionEnd ?? active.value.length;
          active.setRangeText(text, start, end, 'end');
          active.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
          active.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }
        if (active instanceof HTMLTextAreaElement) {
          const start = active.selectionStart ?? active.value.length;
          const end = active.selectionEnd ?? active.value.length;
          active.setRangeText(text, start, end, 'end');
          active.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
          active.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }
        if (active.isContentEditable) {
          const ok = document.execCommand('insertText', false, text);
          if (!ok) {
            active.textContent = `${active.textContent ?? ''}${text}`;
          }
          active.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
          active.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }
        return false;
      },
      args: [value],
    });
    return !!result?.result;
  };

  const refreshSnippetContextMenus = async () => {
    await chrome.contextMenus.removeAll();
    const all = sortSnippets(await snippets.list()).slice(0, 12);
    chrome.contextMenus.create({ id: SNIPPET_MENU_ROOT, title: 'Insert with DUX', contexts: ['editable'] });
    for (const snippet of all) {
      chrome.contextMenus.create({
        id: `${SNIPPET_MENU_PREFIX}${snippet.id}`,
        parentId: SNIPPET_MENU_ROOT,
        title: snippet.label,
        contexts: ['editable'],
      });
    }
  };

  const maybeInjectAutofillPopup = async (tab?: chrome.tabs.Tab) => {
    if (!tab?.id || !tab.url) return;
    const allow = canAutofillUrl(tab.url, await settings.get());
    if (!allow.ok) return;
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['/autofillPopup.js'] });
    } catch {
      // Ignore unsupported pages and missing host-access pages.
    }
  };

  const updateBadge = async () => {
    const count = dueFollowUps(await applications.list());
    await chrome.action.setBadgeText({ text: count > 0 ? String(count) : '' });
    await chrome.action.setBadgeBackgroundColor({ color: '#F59E0B' });
  };

  /**
   * Two-way sync with Airtable: download everything, merge, upload local changes and deletions.
   * reload = true replaces local data with Airtable's (unsaved local changes are dropped).
   */
  let syncRunning: Promise<unknown> | null = null;
  const runAirtableSync = async (reload: boolean) => {
    if (syncRunning) throw new DuxError('bad_request', 'A sync is already running. Please wait a moment.');
    const work = (async () => {
      const cfg = await settings.get();
      const sec = await secrets.get();
      if (!cfg.airtable.baseId || !sec.airtableToken) {
        throw new DuxError('bad_request', 'Set up Airtable first: Settings → Airtable connection → Airtable setup.');
      }
      const meta = await getAirtableMeta();
      const before = meta.callsThisMonth;
      const appSnapshot = await applications.list();
      const snippetSnapshot = await snippets.list();
      const profileSnapshot = await profile.get();
      // Records that were synced before mean this isn't really a first sync (e.g. right after updating DUX).
      const hasSynced = [...appSnapshot, ...snippetSnapshot].some((r) => !!r.airtableRecordId);
      const result = await syncWithAirtable({
        token: sec.airtableToken,
        baseId: cfg.airtable.baseId,
        applicationsTable: cfg.airtable.applicationsTable,
        snippetsTable: cfg.airtable.snippetsTable,
        configTable: cfg.airtable.configTable,
      }, {
        applications: appSnapshot,
        snippets: snippetSnapshot,
        profile: profileSnapshot,
        settings: cfg,
        deletedApplications: meta.deletedApplications,
        deletedSnippets: meta.deletedSnippets,
        configDirty: meta.configDirty,
        preferRemote: reload,
        firstSync: !meta.lastSyncAt && !hasSynced,
      }, bumpAirtableCall);

      // The user may have kept working during the sync; merge the result into the lists as they are now.
      const appsNow = reconcile(appSnapshot, await applications.list(), result.applications);
      const snippetsNow = reconcile(snippetSnapshot, await snippets.list(), result.snippets);
      await applications.replaceAll(appsNow.records);
      await snippets.replaceAll(snippetsNow.records);
      const latest = await getAirtableMeta();
      const configUntouched = latest.configVersion === meta.configVersion;
      if (configUntouched) {
        if (result.profilePatch && Object.keys(result.profilePatch).length) await profile.save(result.profilePatch);
        if (result.settingsPatch && Object.keys(result.settingsPatch).length) await settings.update(result.settingsPatch);
      }
      const done = (kind: 'deletedApplications' | 'deletedSnippets') => new Set(meta[kind]);
      const after = await updateAirtableMeta((m) => ({
        ...m,
        configDirty: m.configVersion === meta.configVersion ? false : m.configDirty,
        // Keep deletions made during the sync, and records deleted while their upload was in flight.
        deletedApplications: [...m.deletedApplications.filter((id) => !done('deletedApplications').has(id)), ...appsNow.orphanRecordIds],
        deletedSnippets: [...m.deletedSnippets.filter((id) => !done('deletedSnippets').has(id)), ...snippetsNow.orphanRecordIds],
        lastSyncAt: new Date().toISOString(),
      }));
      await updateBadge();
      await refreshSnippetContextMenus();
      return { ...result.stats, callsUsed: Math.max(0, after.callsThisMonth - before), callsThisMonth: after.callsThisMonth };
    })();
    syncRunning = work;
    try {
      return await work;
    } finally {
      syncRunning = null;
    }
  };

  const handlers: Handlers = {
    'settings.get': () => settings.get(),
    'settings.update': async (p) => {
      const saved = await settings.update(p);
      await markConfigDirty();
      return saved;
    },
    'prefs.get': () => getPrefs(),
    'prefs.update': async (p) => writeVersioned(chromeKv, STORAGE_KEYS.localPrefs, LocalPrefsSchema, { ...(await getPrefs()), ...p }),
    'profile.get': () => profile.get(),
    'profile.save': async (p) => {
      const saved = await profile.save(p);
      await markConfigDirty();
      return saved;
    },
    'config.export': async () => ConfigBundleSchema.parse({
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: await settings.get(),
      profile: await profile.get(),
      snippets: sortSnippets(await snippets.list()),
    }),
    'config.import': async ({ bundle }) => {
      const parsed = ConfigBundleSchema.safeParse(bundle);
      if (!parsed.success) {
        throw new DuxError('bad_request', 'Config file is invalid or unsupported. Export again from DUX and try once more.');
      }
      const data = parsed.data;

      const previousSnippets = await snippets.list();
      const importedIds = new Set(data.snippets.map((s) => s.id));
      for (const old of previousSnippets) {
        if (!importedIds.has(old.id)) await rememberDeleted('deletedSnippets', old.airtableRecordId);
      }

      await settings.update(data.settings);
      await profile.save(data.profile);
      await markConfigDirty();

      const syncState = (await settings.get()).airtable.enabled ? 'pending' : 'local-only';
      const now = new Date().toISOString();
      await snippets.replaceAll(data.snippets.map((s) => ({ ...s, updatedAt: now, syncState })));
      await refreshSnippetContextMenus();

      return { snippets: data.snippets.length };
    },
    'secrets.status': async () => {
      const s = await secrets.get();
      return {
        claudeApiKey: !!s.claudeApiKey,
        openaiApiKey: !!s.openaiApiKey,
        openrouterApiKey: !!s.openrouterApiKey,
        lmstudioApiKey: !!s.lmstudioApiKey,
        airtableToken: !!s.airtableToken,
      };
    },
    'secrets.set': async (p) => {
      const clean = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v ?? '').trim()])) as Partial<Secrets>;
      // An empty value removes the secret. Anything else must look like the right kind of key.
      for (const [field, value] of Object.entries(clean)) {
        if (!value) continue;
        const kind = field === 'airtableToken' ? 'airtableToken' : PROVIDERS.find((x) => PROVIDER_SECRET_KEY[x] === field);
        const problem = kind ? credentialProblem(kind, value) : null;
        if (problem) throw new DuxError('bad_request', problem);
      }
      await secrets.update(clean);
    },
    'ai.testProvider': async ({ provider, baseUrl }) => ai.test(await connectionFor(provider, baseUrl)),
    'tab.active': async () => {
      const { url, domain, pageType } = await activeTabInfo();
      return { url, domain, pageType, companyWebsite: guessCompanyWebsite(url) };
    },
    'capture.run': ({ kind }) => captureActiveTab(kind),
    'draft.get': () => readVersioned(chromeKv, STORAGE_KEYS.writeDraft, WriteDraftSchema, WriteDraftSchema.parse({})),
    'draft.save': async (d) => void (await writeVersioned(chromeKv, STORAGE_KEYS.writeDraft, WriteDraftSchema, d)),
    'letter.generate': async ({ draft, options }) => {
      const res = await withKeepAlive(async () => generateLetter(await modelRun(options.model), await profile.get(), draft, options));
      void notifyResult('Cover letter ready', letterTitle(draft) || 'Your cover letter is ready in DUX.');
      return res;
    },
    'letter.revise': async ({ draft, options, currentLetter, instruction }) => {
      const res = await withKeepAlive(async () => reviseLetter(await modelRun(options.model), await profile.get(), draft, options, currentLetter, instruction));
      void notifyResult('Revised letter ready', letterTitle(draft) || 'Your revised letter is ready in DUX.');
      return res;
    },
    'letter.ask': async ({ draft, question, maxChars, model }) => {
      const res = await withKeepAlive(async () => askQuestion(await modelRun(model), await profile.get(), draft, question, maxChars));
      void notifyResult('Answer ready', question.trim().slice(0, 120) || 'Your answer is ready in DUX.');
      return res;
    },
    'letter.shortMessage': async ({ letterText, model }) =>
      withKeepAlive(async () => shortMessage(await modelRun(model), await profile.get(), letterText)),
    'letter.applySignOff': async ({ letterText, includeSignOff }) => ({
      text: withLocalSignature(letterText, await profile.get(), includeSignOff),
    }),
    'research.company': async ({ website, company, roleTitle, model, maxUses }) =>
      withKeepAlive(async () => researchCompany(await modelRun(model), { website, company, roleTitle, maxUses })),
    'research.activePage': async ({ website, company, roleTitle, model, maxChars }) => {
      const run = await modelRun(model);
      const origin = normalizeCompanyOrigin(website);
      if (!origin) throw new DuxError('bad_request', 'Add a valid company website first.');
      const tab = await activeTabInfo();
      if (!tab.url || !sameCompanySite(tab.url, origin)) {
        throw new DuxError('bad_request', 'Open the company website page you want to summarize, then try again.');
      }
      const captured = await captureActiveTab('job', maxChars ?? 12000);
      return withKeepAlive(() => summarizeCompanyText(run, {
        company,
        roleTitle,
        pageUrl: captured.url,
        pageText: captured.mainText,
      }));
    },
    'tracker.list': () => applications.list(),
    'tracker.save': async (app) => {
      await forgetDeleted('deletedApplications', app.airtableRecordId);
      const saved = await applications.save({ ...app, syncState: await toSyncState() });
      await updateBadge();
      return saved;
    },
    'tracker.remove': async ({ id }) => {
      await rememberDeleted('deletedApplications', (await applications.get(id))?.airtableRecordId);
      await applications.remove(id);
      await updateBadge();
    },
    'tracker.upsertFromDraft': async ({ draft, save }) => {
      const list = await applications.list();
      // Same draft saved before (works for hand-typed jobs without a URL), otherwise the same job page.
      const url = jobUrlOf(draft);
      const existing = (draft.savedApplicationId ? list.find((a) => a.id === draft.savedApplicationId) : undefined)
        ?? (url ? list.find((a) => a.jobUrl === url) : undefined);
      const base = makeApplicationFromDraft(draft, save);
      const now = new Date().toISOString();
      const syncState = await toSyncState();
      const app: Application = existing
        ? (() => {
          const mergedCore: Application = {
            ...existing,
            company: base.company,
            roleTitle: base.roleTitle,
            jobUrl: base.jobUrl || existing.jobUrl,
            source: base.jobUrl ? base.source : existing.source,
            location: base.location || existing.location,
            workType: base.workType || existing.workType,
            jobDescription: base.jobDescription || existing.jobDescription,
            recruiterName: base.recruiterName || existing.recruiterName,
            recruiterTitle: base.recruiterTitle || existing.recruiterTitle,
            recruiterProfileUrl: base.recruiterProfileUrl || existing.recruiterProfileUrl,
            contactEmail: base.contactEmail || existing.contactEmail,
            companyProfileUrl: base.companyProfileUrl || existing.companyProfileUrl,
            companyWebsite: base.companyWebsite || existing.companyWebsite,
            companySummary: base.companySummary || existing.companySummary,
            coverLetter: base.coverLetter || existing.coverLetter,
            letterVersions: base.letterVersions.length ? base.letterVersions : existing.letterVersions,
            qa: mergeQa(existing.qa, draft.qa),
            updatedAt: now,
            activity: [...existing.activity, { at: now, text: 'Updated from Write tab' }],
            syncState: 'pending',
          };

          let next = mergedCore;
          if (save?.status) {
            next = applyStatus(next, save.status);
            if (save.status === 'Applied') next.appliedDate = save.appliedDate || next.appliedDate || now.slice(0, 10);
            if (save.status === 'Saved') next.appliedDate = undefined;
          }
          if (save?.notes !== undefined) next.notes = save.notes;
          if (save?.appliedVia !== undefined) next.appliedVia = save.appliedVia;
          if (save?.contactEmail !== undefined) next.contactEmail = save.contactEmail;
          return { ...next, syncState };
        })()
        : { ...base, syncState };
      const saved = await applications.save(app);

      if (!saved.tags.length && draft.letterText.trim()) {
        void withKeepAlive(async () => {
          try {
            const latest = await applications.get(saved.id);
            if (!latest || latest.tags.length) return;
            const run = await modelRun(draft.letterOptions.model);
            const aiRes = await run.ai.complete(
              run.conn,
              tagRequest(run, buildTagSystemPrompt(), buildTagUserPrompt(draft, draft.letterText)),
            );
            const tags = parseSuggestedTags(aiRes.text);
            if (!tags.length) return;
            const current = await applications.get(saved.id);
            if (!current || current.tags.length) return;
            await applications.save({
              ...current,
              tags,
              syncState: await toSyncState(),
              activity: [...current.activity, { at: new Date().toISOString(), text: 'Tags suggested by AI' }],
            });
          } catch {
            // Tag suggestions are best-effort and must never block saving.
          }
        });
      }

      await updateBadge();
      return saved;
    },
    'tracker.dashboard': async () => dashboard(await applications.list()),
    'tracker.exportCsv': async () => ({ csv: toCsv(await applications.list()) }),
    'tracker.importCsv': async ({ csv }) => {
      const rows = fromCsv(csv);
      let imported = 0;
      for (const row of rows) {
        if (!row.company || !row.roleTitle) continue;
        const now = new Date().toISOString();
        const app = {
          ...(makeApplicationFromDraft(WriteDraftSchema.parse({}))),
          ...row,
          id: row.id || crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
          activity: [{ at: now, text: 'Imported from CSV' }],
          syncState: await toSyncState(),
        } as Application;
        await applications.save(app);
        imported += 1;
      }
      await updateBadge();
      return { imported };
    },
    'tracker.bulkStatus': async ({ ids, status }) => {
      const list = await applications.list();
      let updated = 0;
      for (const app of list) {
        if (!ids.includes(app.id)) continue;
        await applications.save({ ...applyStatus(app, status), syncState: await toSyncState() });
        updated += 1;
      }
      await updateBadge();
      return { updated };
    },
    'tracker.bulkDelete': async ({ ids }) => {
      let removed = 0;
      for (const id of ids) {
        await rememberDeleted('deletedApplications', (await applications.get(id))?.airtableRecordId);
        await applications.remove(id);
        removed += 1;
      }
      await updateBadge();
      return { removed };
    },
    'snippets.list': async () => sortSnippets(await snippets.list()),
    'snippets.save': async (snippet) => {
      await forgetDeleted('deletedSnippets', snippet.airtableRecordId);
      const saved = await snippets.save({ ...snippet, syncState: (await settings.get()).airtable.enabled ? 'pending' : 'local-only' });
      await refreshSnippetContextMenus();
      return saved;
    },
    'snippets.remove': async ({ id }) => {
      await rememberDeleted('deletedSnippets', (await snippets.get(id))?.airtableRecordId);
      await snippets.remove(id);
      await refreshSnippetContextMenus();
    },
    'snippets.reorder': async ({ ids }) => {
      const list = await snippets.list();
      const reordered = reorderSnippets(sortSnippets(list), ids);
      for (const snippet of reordered) {
        await snippets.save({ ...snippet, syncState: (await settings.get()).airtable.enabled ? 'pending' : 'local-only' });
      }
      await refreshSnippetContextMenus();
    },
    'snippets.seedStarter': async () => {
      const list = await snippets.list();
      if (list.length > 0) return { created: 0 };
      const syncState = (await settings.get()).airtable.enabled ? 'pending' : 'local-only';
      const starter = materializeStarterSnippets();
      for (const snippet of starter) {
        await snippets.save({ ...snippet, syncState });
      }
      await refreshSnippetContextMenus();
      return { created: starter.length };
    },
    'snippets.markUsed': async ({ id }) => {
      const snippet = await snippets.get(id);
      if (!snippet) return;
      await snippets.save({
        ...snippet,
        useCount: snippet.useCount + 1,
        lastUsedAt: new Date().toISOString(),
        syncState: (await settings.get()).airtable.enabled ? 'pending' : 'local-only',
      });
      await refreshSnippetContextMenus();
    },
    'snippets.insertActive': async ({ id }) => {
      const snippet = await snippets.get(id);
      if (!snippet) return { inserted: false, message: 'Snippet not found.' };
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (!tab?.id || !tab.url) return { inserted: false, message: 'Open a normal website page first.' };
      const allow = canAutofillUrl(tab.url, await settings.get());
      if (!allow.ok) return { inserted: false, message: allow.reason ?? 'This page is not allowed for autofill.' };
      const inserted = await insertInFocusedField(tab.id, snippet.value);
      if (!inserted) return { inserted: false, message: 'Focus a text field first, then try again.' };
      await snippets.save({
        ...snippet,
        useCount: snippet.useCount + 1,
        lastUsedAt: new Date().toISOString(),
        syncState: (await settings.get()).airtable.enabled ? 'pending' : 'local-only',
      });
      await refreshSnippetContextMenus();
      return { inserted: true, message: 'Inserted.' };
    },
    'snippets.popupState': async ({ url }) => {
      const cfg = await settings.get();
      const allow = canAutofillUrl(url, cfg);
      const allSnippets = sortSnippets(await snippets.list());
      const custom = cfg.autofill.customCategories ?? [];
      const allCategories = [
        ...SNIPPET_CATEGORIES,
        ...custom,
        ...allSnippets.map((s) => s.category),
      ].filter((c): c is string => !!c.trim());
      const dedupedCategories = Array.from(new Set(allCategories));
      const visibleCategories = cfg.autofill.popupCategories.length > 0
        ? cfg.autofill.popupCategories.filter((c) => dedupedCategories.includes(c))
        : dedupedCategories;
      const allowedCategories = new Set(cfg.autofill.popupCategories);
      const allowedSnippetIds = new Set(cfg.autofill.popupSnippetIds);
      const byCategory = allSnippets.filter((s) => (cfg.autofill.popupCategories.length === 0 || allowedCategories.has(s.category)));
      const byIds = byCategory.filter((s) => (cfg.autofill.popupSnippetIds.length === 0 || allowedSnippetIds.has(s.id)));
      const list = (byIds.length > 0 || allSnippets.length === 0 ? byIds : byCategory.length > 0 ? byCategory : allSnippets)
        .map((s) => ({
        id: s.id,
        label: s.label,
        icon: s.icon,
        value: s.value,
        category: s.category,
        sensitive: s.sensitive,
        }));
      return {
        allowed: allow.ok,
        reason: allow.reason ?? '',
        popupEnabled: cfg.autofill.enabled,
        categories: ['All', ...visibleCategories],
        snippets: list,
      };
    },
    'snippets.popupToggle': async ({ enabled }) => {
      const cfg = await settings.get();
      const saved = await settings.update({
        autofill: {
          ...cfg.autofill,
          enabled,
          mode: cfg.autofill.mode === 'off' ? 'icon' : cfg.autofill.mode,
        },
      });
      await markConfigDirty();
      return { enabled: saved.autofill.enabled };
    },
    'airtable.testConnection': async ({ token, baseId, applicationsTable, snippetsTable, configTable }) => {
      const savedSecrets = await secrets.get();
      const cfg = await settings.get();
      // Tests what's on screen (even before Save changes), falling back to what's saved.
      const finalToken = token?.trim() || savedSecrets.airtableToken;
      const finalBaseId = normalizeBaseId(baseId ?? cfg.airtable.baseId);
      if (!finalToken) throw new DuxError('no_api_key', 'Save your Airtable token first.');
      if (!finalBaseId) throw new DuxError('bad_request', 'Add the Base ID first.');
      const tokenProblem = credentialProblem('airtableToken', finalToken);
      if (tokenProblem) throw new DuxError('invalid_api_key', `Saved token: ${tokenProblem} Use Remove token, then paste the right one.`);
      const baseProblem = credentialProblem('airtableBaseId', finalBaseId);
      if (baseProblem) throw new DuxError('bad_request', `Base ID: ${baseProblem}`);
      return airtableTestConnection({
        token: finalToken,
        baseId: finalBaseId,
        applicationsTable: applicationsTable?.trim() || cfg.airtable.applicationsTable,
        snippetsTable: snippetsTable?.trim() || cfg.airtable.snippetsTable,
        configTable: configTable?.trim() || cfg.airtable.configTable,
      }, bumpAirtableCall);
    },
    'airtable.status': async () => {
      const cfg = await settings.get();
      const sec = await secrets.get();
      const meta = await getAirtableMeta();
      const listApps = await applications.list();
      const listSnippets = await snippets.list();
      const unsaved = listApps.filter((a) => a.syncState !== 'synced').length
        + listSnippets.filter((s) => s.syncState !== 'synced').length
        + (meta.configDirty ? 1 : 0)
        + meta.deletedApplications.length + meta.deletedSnippets.length;
      return {
        enabled: cfg.airtable.enabled,
        connected: !!(cfg.airtable.baseId && sec.airtableToken),
        unsaved,
        callsThisMonth: meta.callsThisMonth,
        month: meta.month,
        lastSyncAt: meta.lastSyncAt,
      };
    },
    'airtable.sync': async ({ mode } = {}) => runAirtableSync(mode === 'reload'),
    'panel.mode': () => ({ sidePanel: hasSidePanel }),
  };
  listen(handlers);
  void updateBadge();
  void refreshSnippetContextMenus();
  void chrome.tabs.query({ active: true, lastFocusedWindow: true }).then((tabs) => maybeInjectAutofillPopup(tabs[0])).catch(() => {});

  // Open the same app as a side panel; if the browser has no side panel API, fall back to a popup.
  if (hasSidePanel) {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } else {
    void chrome.action.setPopup({ popup: 'sidepanel.html' });
  }

  const openPanel = async (tab?: chrome.tabs.Tab) => {
    if (hasSidePanel && tab?.windowId !== undefined) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
    } else {
      await chrome.tabs.create({ url: chrome.runtime.getURL('/sidepanel.html') });
    }
  };

  chrome.commands.onCommand.addListener(async (command, tab) => {
    if (command === 'open-panel') {
      await openPanel(tab);
      return;
    }
    if (command !== 'snippet-popup') return;
    const current = tab?.id && tab.url ? tab : (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
    if (!current?.id || !current.url) return;
    const allow = canAutofillUrl(current.url, await settings.get());
    if (!allow.ok) return;
    await chrome.scripting.executeScript({ target: { tabId: current.id }, files: ['/autofillPopup.js'] });
  });

  chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (!tab?.id) return;
    const menuId = String(info.menuItemId);
    if (!menuId.startsWith(SNIPPET_MENU_PREFIX)) return;
    const snippetId = menuId.slice(SNIPPET_MENU_PREFIX.length);
    const snippet = await snippets.get(snippetId);
    if (!snippet) return;
    const pageUrl = tab.url ?? info.pageUrl ?? '';
    const allow = canAutofillUrl(pageUrl, await settings.get());
    if (!allow.ok) return;
    const inserted = await insertInFocusedField(tab.id, snippet.value, info.frameId);
    if (!inserted) return;
    await snippets.save({
      ...snippet,
      useCount: snippet.useCount + 1,
      lastUsedAt: new Date().toISOString(),
      syncState: (await settings.get()).airtable.enabled ? 'pending' : 'local-only',
    });
    await refreshSnippetContextMenus();
  });

  chrome.tabs.onActivated.addListener(async ({ tabId }) => {
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    await maybeInjectAutofillPopup(tab);
  });

  chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
    if (changeInfo.status !== 'complete' && !changeInfo.url) return;
    await maybeInjectAutofillPopup(tab.id === tabId ? tab : undefined);
  });
});




