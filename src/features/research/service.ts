import { fetchWithRetry } from '../../services/http';
import type { ClaudeService } from '../../services/claude';
import { DuxError } from '../../shared/errors';
import { estimateCost } from '../letters/types';
import type { CompanyResearchResult } from './types';

const LINKEDIN_HOST = /(^|\.)linkedin\.com$/i;

const stripHtml = (html: string): string =>
  html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/<!--[^]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function normalizeCompanyOrigin(raw: string): string {
  const input = raw.trim();
  if (!input) return '';
  const withScheme = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  const u = new URL(withScheme);
  if (!/^https?:$/.test(u.protocol)) return '';
  return u.origin;
}

export function sameCompanySite(urlA: string, urlB: string): boolean {
  try {
    const a = new URL(urlA).hostname.toLowerCase().split('.');
    const b = new URL(urlB).hostname.toLowerCase().split('.');
    return a.slice(-2).join('.') === b.slice(-2).join('.');
  } catch {
    return false;
  }
}

export async function summarizeCompanyText(
  claude: ClaudeService,
  apiKey: string,
  input: { company: string; roleTitle: string; model: string; pageUrl: string; pageText: string },
): Promise<CompanyResearchResult> {
  const text = input.pageText.trim();
  if (text.length < 200) throw new DuxError('bad_request', 'This page has too little text to summarize. Open a richer About or Careers page and try again.');

  const response = await claude.send(apiKey, {
    model: input.model,
    max_tokens: 650,
    system: [
      'You summarize company pages for job applications.',
      'Use only facts from the page text.',
      'Return a practical summary (about 140-260 words) with these headings:',
      '- What the company does',
      '- Products/services',
      '- Values/culture signals',
      '- Recent signals or news',
      '- Points relevant to this role',
      'Each heading should have 1-3 concrete bullet points taken from the page text.',
      'If the page is thin, explicitly say that information is limited and list any concrete facts still available.',
      'Return plain text only.',
    ].join('\n'),
    messages: [{
      role: 'user',
      content: `<company>${input.company || 'Unknown company'}</company>\n<role>${input.roleTitle || 'Unknown role'}</role>\n<page url="${input.pageUrl}">\n${text.slice(0, 12_000)}\n</page>`,
    }],
  });

  const summary = response.content.filter((c) => c.type === 'text' && c.text).map((c) => c.text).join('\n').trim();
  return {
    summary: summary || `Summary was empty. You can edit this manually from the current page:\n${text.slice(0, 500)}…`,
    sources: [input.pageUrl],
    usage: {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      estimatedCostUsd: estimateCost(input.model, response.usage.input_tokens, response.usage.output_tokens),
    },
  };
}

function sameRegistrableHost(hostA: string, hostB: string): boolean {
  const a = hostA.toLowerCase().split('.');
  const b = hostB.toLowerCase().split('.');
  return a.slice(-2).join('.') === b.slice(-2).join('.');
}

export function researchUrls(origin: string, maxUses = 3): string[] {
  const base = new URL(origin);
  const urls = [origin, `${origin}/about`, `${origin}/careers`, `${origin}/company`];
  const out: string[] = [];
  for (const raw of urls) {
    try {
      const u = new URL(raw);
      if (!sameRegistrableHost(u.hostname, base.hostname)) continue;
      if (!out.includes(u.toString())) out.push(u.toString());
      if (out.length >= Math.max(1, Math.min(3, maxUses))) break;
    } catch {
      // ignore
    }
  }
  return out;
}

async function fetchPageText(url: string): Promise<string> {
  const res = await fetchWithRetry(url, { method: 'GET', headers: { accept: 'text/html,application/xhtml+xml' } }, { timeoutMs: 15_000, maxRetries: 1 });
  if (!res.ok) return '';
  const html = await res.text();
  return stripHtml(html).slice(0, 12_000);
}

export async function researchCompany(
  claude: ClaudeService,
  apiKey: string,
  input: { website: string; company: string; roleTitle: string; model: string; maxUses?: number },
): Promise<CompanyResearchResult> {
  const origin = normalizeCompanyOrigin(input.website);
  if (!origin) throw new DuxError('bad_request', 'Enter a company website first.');
  const host = new URL(origin).hostname;
  if (LINKEDIN_HOST.test(host)) throw new DuxError('bad_request', 'Use the company website, not a LinkedIn URL.');

  const urls = researchUrls(origin, input.maxUses ?? 3);
  const pages: { url: string; text: string }[] = [];
  for (const url of urls) {
    const text = await fetchPageText(url);
    if (text.length >= 200) pages.push({ url, text });
  }
  if (!pages.length) {
    throw new DuxError(
      'offline',
      "Couldn't read the company website. Check the site URL, allow access when prompted, or paste a short company summary manually.",
    );
  }

  const context = pages.map((p, i) => `<page_${i + 1} url="${p.url}">\n${p.text}\n</page_${i + 1}>`).join('\n\n');

  const response = await claude.send(apiKey, {
    model: input.model,
    max_tokens: 650,
    system: [
      'You summarize company websites for job applications.',
      'Use only facts from the provided page text.',
      'Return a concise summary with these headings:',
      '- What the company does',
      '- Products/services',
      '- Values/culture signals',
      '- Recent signals or news',
      '- Points relevant to this role',
      'If unknown, write "Unknown" for that line.',
      'Return plain text only.',
    ].join('\n'),
    messages: [{
      role: 'user',
      content: `<company>${input.company || 'Unknown company'}</company>\n<role>${input.roleTitle || 'Unknown role'}</role>\n${context}`,
    }],
  });

  const summary = response.content.filter((c) => c.type === 'text' && c.text).map((c) => c.text).join('\n').trim();
  const fallback = pages
    .map((p) => `- ${new URL(p.url).pathname === '/' ? p.url : p.url}: ${p.text.slice(0, 220)}…`)
    .join('\n');
  return {
    summary: summary || `Research completed, but the AI returned an empty summary. You can edit this manually:\n${fallback}`,
    sources: pages.map((p) => p.url),
    usage: {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      estimatedCostUsd: estimateCost(input.model, response.usage.input_tokens, response.usage.output_tokens),
    },
  };
}
