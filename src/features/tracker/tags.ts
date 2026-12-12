import type { WriteDraft } from '../capture/draft';

const MAX_TAGS = 5;

export function buildTagSystemPrompt(): string {
  return [
    'You are DUX. Generate concise tracker tags for one job application.',
    'Return strict JSON only: {"tags":["tag1","tag2",...]}',
    `Return 3 to ${MAX_TAGS} tags.`,
    'Use short lower-case tags (1-3 words each).',
    'Use only facts from the provided job and cover-letter context.',
    'No prose, no markdown, no explanation.',
  ].join('\n');
}

export function buildTagUserPrompt(draft: WriteDraft, letterText: string): string {
  return [
    '<job>',
    `company: ${draft.jobForm.company || '(unknown)'}`,
    `role: ${draft.jobForm.roleTitle || '(unknown)'}`,
    `location: ${draft.jobForm.location || '(unknown)'}`,
    `description:\n${(draft.jobForm.description ?? draft.job?.mainText ?? '').trim() || '(none)'}`,
    '</job>',
    '<cover_letter>',
    letterText.trim() || '(none)',
    '</cover_letter>',
    'Generate tags now.',
  ].join('\n');
}

function cleanTag(tag: string): string {
  return tag
    .trim()
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/["'`]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 40);
}

function parseJsonObject(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // Models sometimes wrap JSON with extra text; pull the first {...} block.
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      return JSON.parse(m[0]);
    } catch {
      return null;
    }
  }
}

export function parseSuggestedTags(text: string, max = MAX_TAGS): string[] {
  const parsed = parseJsonObject(text);
  if (!parsed || typeof parsed !== 'object' || !('tags' in parsed)) return [];
  const raw = (parsed as { tags?: unknown }).tags;
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.map((t) => cleanTag(String(t))).filter(Boolean))).slice(0, max);
}

