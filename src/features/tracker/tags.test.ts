import { describe, expect, it } from 'vitest';
import { WriteDraftSchema } from '../capture/draft';
import { buildTagSystemPrompt, buildTagUserPrompt, parseSuggestedTags } from './tags';

describe('tracker tags helper', () => {
  it('builds a strict-json tag system prompt', () => {
    const p = buildTagSystemPrompt();
    expect(p).toContain('strict JSON');
    expect(p).toContain('3 to 5 tags');
  });

  it('builds a prompt with job and cover-letter context', () => {
    const d = WriteDraftSchema.parse({ jobForm: { company: 'Acme', roleTitle: 'Frontend Engineer', description: 'React + TypeScript role' } });
    const p = buildTagUserPrompt(d, 'Letter body');
    expect(p).toContain('company: Acme');
    expect(p).toContain('Frontend Engineer');
    expect(p).toContain('<cover_letter>');
  });

  it('parses, normalizes and deduplicates suggested tags', () => {
    const tags = parseSuggestedTags('{"tags":["React", "react", " TypeScript ", "#remote", "frontend engineering"]}');
    expect(tags).toEqual(['react', 'typescript', 'remote', 'frontend engineering']);
  });
});

