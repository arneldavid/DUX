import { useState } from 'react';
import { Eye, EyeOff, KeyRound, Plus, Trash2 } from 'lucide-react';
import { send } from '../../../messaging/client';
import type { SecretsStatus } from '../../../messaging/types';
import { toDuxError } from '../../../shared/errors';
import { listModelOptions, modelRef, resolveModel } from '../../../shared/models';
import {
  MAX_MODELS_PER_PROVIDER, PROVIDERS, PROVIDER_INFO, PROVIDER_SECRET_KEY, hostPermissionPattern, normalizeBaseUrl,
  type ProviderId, type ReasoningEffort,
} from '../../../shared/providers';
import type { ModelConfig, Settings } from '../../../storage/schema';
import { Button, Card, IconButton, Input, Tag, useToast } from '../../../ui/components';

interface Props {
  settings: Settings;
  /** Local edit; saved with the Settings "Save changes" button. */
  onChange: (s: Settings) => void;
  secrets: SecretsStatus | null;
  onSecrets: (s: SecretsStatus) => void;
}

const fieldClass = 'h-10 w-full rounded-xl bg-field px-3 text-sm';
const blankModel = (): ModelConfig => ({ id: '', label: '', maxTokens: null, temperature: null, effort: null, inputPrice: null, outputPrice: null });

/** Number field where empty means "not set" (null). */
function NumField({ id, label, value, onChange, min, max, step, placeholder }: {
  id: string; label: string; value: number | null; onChange: (v: number | null) => void;
  min?: number; max?: number; step?: number; placeholder?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted">{label}</label>
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={value ?? ''}
        placeholder={placeholder ?? 'Default'}
        onChange={(e) => {
          const raw = e.target.value;
          const n = Number(raw);
          onChange(raw === '' || !Number.isFinite(n) ? null : n);
        }}
        className={fieldClass}
      />
    </div>
  );
}

function ModelEditor({ provider, model, index, onChange, onRemove, suggestions }: {
  provider: ProviderId; model: ModelConfig; index: number;
  onChange: (m: ModelConfig) => void; onRemove: () => void; suggestions: string[];
}) {
  const info = PROVIDER_INFO[provider];
  const base = `m-${provider}-${index}`;
  const listId = `${base}-suggest`;
  return (
    <div className="rounded-xl border border-[var(--card-border)] p-2">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label htmlFor={`${base}-id`} className="mb-1 block text-xs font-medium text-muted">Model ID</label>
          <input
            id={`${base}-id`}
            list={suggestions.length ? listId : undefined}
            value={model.id}
            onChange={(e) => onChange({ ...model, id: e.target.value })}
            placeholder={info.modelPlaceholder}
            spellCheck={false}
            autoComplete="off"
            className={`${fieldClass} font-mono`}
          />
          {suggestions.length > 0 && (
            <datalist id={listId}>{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
          )}
        </div>
        <IconButton label="Remove model" onClick={onRemove} className="mb-0.5"><Trash2 size={16} strokeWidth={1.75} /></IconButton>
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer text-xs text-muted">Name and parameters (optional)</summary>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <div className="col-span-2">
            <label htmlFor={`${base}-label`} className="mb-1 block text-xs font-medium text-muted">Display name</label>
            <input id={`${base}-label`} value={model.label} maxLength={60} onChange={(e) => onChange({ ...model, label: e.target.value })} placeholder="Shown in the model dropdown" className={fieldClass} />
          </div>
          <NumField
            id={`${base}-max`} label="Max output tokens" value={model.maxTokens} min={16} max={200000} step={100}
            placeholder={`Default ${info.defaultMaxTokens}`} onChange={(v) => onChange({ ...model, maxTokens: v === null ? null : Math.round(v) })}
          />
          <NumField
            id={`${base}-temp`} label={`Temperature (0–${info.temperatureMax})`} value={model.temperature} min={0} max={info.temperatureMax} step={0.1}
            placeholder="Model default" onChange={(v) => onChange({ ...model, temperature: v === null ? null : Math.min(info.temperatureMax, Math.max(0, v)) })}
          />
          {info.efforts.length > 0 && (
            <div className="col-span-2">
              <label htmlFor={`${base}-effort`} className="mb-1 block text-xs font-medium text-muted">{provider === 'anthropic' ? 'Effort' : 'Reasoning effort'}</label>
              <select
                id={`${base}-effort`}
                value={model.effort ?? ''}
                onChange={(e) => onChange({ ...model, effort: (e.target.value || null) as ReasoningEffort | null })}
                className={fieldClass}
              >
                <option value="">Model default (don't send)</option>
                {info.efforts.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </div>
          )}
          {!info.local && (
            <>
              <NumField id={`${base}-in`} label="Input $ / 1M tokens" value={model.inputPrice} min={0} step={0.01} placeholder="0" onChange={(v) => onChange({ ...model, inputPrice: v })} />
              <NumField id={`${base}-out`} label="Output $ / 1M tokens" value={model.outputPrice} min={0} step={0.01} placeholder="0" onChange={(v) => onChange({ ...model, outputPrice: v })} />
            </>
          )}
          <p className="col-span-2 text-xs text-muted">
            Leave a field empty to use the model's own default. Not every model supports every setting; if a request is rejected, clear the setting.
            {provider === 'openrouter' ? ' OpenRouter reports the real cost, so prices are only a fallback.' : ''}
          </p>
        </div>
      </details>
    </div>
  );
}

function ProviderSection({ provider, settings, onChange, secrets, onSecrets }: Props & { provider: ProviderId }) {
  const toast = useToast();
  const info = PROVIDER_INFO[provider];
  const secretKey = PROVIDER_SECRET_KEY[provider];
  const hasKey = !!secrets?.[secretKey];
  const models = settings.ai[provider].models;
  const [key, setKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);

  const setModels = (next: ModelConfig[]) => onChange({ ...settings, ai: { ...settings.ai, [provider]: { ...settings.ai[provider], models: next } } });

  const ready = info.local ? models.length > 0 : hasKey;
  const tag = info.local
    ? { tone: (models.length ? 'success' : 'grey') as 'success' | 'grey', text: models.length ? `${models.length} model${models.length > 1 ? 's' : ''}` : 'Not set up' }
    : { tone: (hasKey ? 'success' : 'grey') as 'success' | 'grey', text: hasKey ? `Key saved · ${models.length} model${models.length === 1 ? '' : 's'}` : 'No key' };

  async function saveKey() {
    setBusy(true);
    setStatus(null);
    try {
      await send('secrets.set', { [secretKey]: key.trim() });
      onSecrets(await send('secrets.status'));
      setKey('');
      setStatus({ ok: true, text: 'Key saved. Press Test to check it.' });
    } catch (e) {
      setStatus({ ok: false, text: toDuxError(e).message });
    } finally {
      setBusy(false);
    }
  }

  async function removeKey() {
    await send('secrets.set', { [secretKey]: '' });
    onSecrets(await send('secrets.status'));
    setStatus(null);
    toast(`${info.keyLabel} removed.`);
  }

  async function test() {
    setStatus(null);
    let baseUrl: string | undefined;
    if (provider === 'lmstudio') {
      baseUrl = normalizeBaseUrl(settings.ai.lmstudio.baseUrl);
      const pattern = hostPermissionPattern(baseUrl);
      if (!pattern) {
        setStatus({ ok: false, text: 'That server address is not valid. Example: http://localhost:1234' });
        return;
      }
      // The browser only shows its permission prompt when this runs straight from the click.
      const granted = await chrome.permissions.request({ origins: [pattern] });
      if (!granted) {
        setStatus({ ok: false, text: 'Access was not granted. DUX can only reach LM Studio if you allow it.' });
        return;
      }
    }
    setBusy(true);
    try {
      const { models: found } = await send('ai.testProvider', { provider, baseUrl });
      setSuggestions(found.slice(0, 200));
      const hint = found.length
        ? ` Found ${found.length} model${found.length === 1 ? '' : 's'}; they're suggested when you type a model ID.`
        : '';
      setStatus({ ok: true, text: `${provider === 'lmstudio' ? 'LM Studio is reachable.' : 'Key works.'}${hint}` });
    } catch (e) {
      setStatus({ ok: false, text: toDuxError(e).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="rounded-xl border border-[var(--card-border)] bg-neutral px-3 py-2">
      <summary className="flex cursor-pointer items-center justify-between gap-2 text-sm font-medium">
        <span>{info.label}</span>
        <Tag tone={ready ? tag.tone : 'grey'}>{tag.text}</Tag>
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        <p className="text-xs text-muted">{info.keyHelp}</p>

        {provider === 'lmstudio' && (
          <Input
            label="Server address"
            value={settings.ai.lmstudio.baseUrl}
            onChange={(e) => onChange({ ...settings, ai: { ...settings.ai, lmstudio: { ...settings.ai.lmstudio, baseUrl: e.target.value } } })}
            placeholder="http://localhost:1234/v1"
            spellCheck={false}
          />
        )}

        <div>
          <div className="mb-1 flex items-center gap-2">
            <span className="text-xs font-medium text-muted">{info.keyLabel}</span>
            {(info.requiresKey || hasKey) && <Tag tone={hasKey ? 'success' : 'accent'}>{hasKey ? 'Saved' : 'Not set'}</Tag>}
          </div>
          <div className="flex items-end gap-2">
            <Input
              className="flex-1"
              label={`Paste ${info.keyLabel.replace(' (optional)', '')}`}
              id={`key-${provider}`}
              type={showKey ? 'text' : 'password'}
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={hasKey ? '•••••••• (saved)' : info.keyPlaceholder}
              icon={<KeyRound size={18} strokeWidth={1.75} />}
              autoComplete="off"
              spellCheck={false}
            />
            <IconButton label={showKey ? 'Hide key' : 'Show key'} onClick={() => setShowKey((v) => !v)} className="mb-0.5">
              {showKey ? <EyeOff size={18} strokeWidth={1.75} /> : <Eye size={18} strokeWidth={1.75} />}
            </IconButton>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button className="h-8 px-3 text-xs" onClick={() => void saveKey()} disabled={busy || !key.trim()}>Save key</Button>
            <Button className="h-8 px-3 text-xs" variant="ghost" onClick={() => void test()} disabled={busy || (info.requiresKey && !hasKey)}>
              {busy ? 'Testing…' : provider === 'lmstudio' ? 'Test connection' : 'Test key'}
            </Button>
            {hasKey && <Button className="h-8 px-3 text-xs" variant="ghost" onClick={() => void removeKey()}>Remove key</Button>}
          </div>
          {status && <p role="status" className={`mt-2 text-xs ${status.ok ? 'text-success' : 'text-danger'}`}>{status.text}</p>}
        </div>

        <div>
          <p className="mb-1 text-xs font-medium text-muted">Models (up to {MAX_MODELS_PER_PROVIDER})</p>
          <p className="mb-2 text-xs text-muted">
            {provider === 'lmstudio'
              ? 'Use the model identifier shown in LM Studio (My Models or the Developer tab).'
              : 'Copy the exact model ID from the provider\'s models page. These appear in the Write tab\'s model dropdown.'}
          </p>
          <div className="flex flex-col gap-2">
            {models.map((m, i) => (
              <ModelEditor
                key={i}
                provider={provider}
                model={m}
                index={i}
                suggestions={suggestions}
                onChange={(next) => {
                  const nextModels = models.map((x, j) => (j === i ? next : x));
                  // Keep the default pointing at this model when its ID is edited.
                  const wasDefault = settings.defaultModel === modelRef(provider, m.id.trim());
                  onChange({
                    ...settings,
                    defaultModel: wasDefault ? modelRef(provider, next.id.trim()) : settings.defaultModel,
                    ai: { ...settings.ai, [provider]: { ...settings.ai[provider], models: nextModels } },
                  });
                }}
                onRemove={() => setModels(models.filter((_, j) => j !== i))}
              />
            ))}
          </div>
          <Button
            className="mt-2 h-8 px-3 text-xs"
            variant="secondary"
            icon={<Plus size={14} />}
            onClick={() => setModels([...models, blankModel()])}
            disabled={models.length >= MAX_MODELS_PER_PROVIDER}
          >
            Add model
          </Button>
        </div>
      </div>
    </details>
  );
}

/** Settings → AI providers: keys, the LM Studio address, and up to 3 user-entered models per provider. */
export function AiProvidersCard(props: Props) {
  const { settings, onChange } = props;
  const options = listModelOptions(settings.ai).filter((o) => o.config.id.trim());
  const current = resolveModel(settings.ai, settings.defaultModel, settings.defaultModel);
  return (
    <Card title="AI providers">
      <p className="mb-3 text-xs text-muted">
        Add a key (or start LM Studio) and the models you want to use. Keys stay in this browser only. Press Save changes below after editing models.
      </p>
      <div className="mb-3">
        <label htmlFor="default-model" className="mb-1 block text-xs font-medium text-muted">Default model</label>
        <select
          id="default-model"
          value={current?.ref ?? ''}
          onChange={(e) => onChange({ ...settings, defaultModel: e.target.value })}
          className={fieldClass}
          disabled={!options.length}
        >
          {!options.length && <option value="">Add a model below first</option>}
          {PROVIDERS.map((p) => {
            const list = options.filter((o) => o.provider === p);
            return list.length ? (
              <optgroup key={p} label={PROVIDER_INFO[p].label}>
                {list.map((o) => <option key={o.ref} value={modelRef(p, o.config.id.trim())}>{o.name}</option>)}
              </optgroup>
            ) : null;
          })}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        {PROVIDERS.map((p) => <ProviderSection key={p} provider={p} {...props} />)}
      </div>
    </Card>
  );
}
