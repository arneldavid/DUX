import { describe, expect, it } from 'vitest';
import { cleanText } from './clean';

describe('cleanText', () => {
  it('collapses whitespace, removes noise lines and duplicates', () => {
    const raw = '  Hello    world \n\nAccept all cookies\nHello world\nShare\nReal   line\n';
    expect(cleanText(raw, 1000)).toEqual({ text: 'Hello world\nReal line', truncated: false });
  });
  it('trims to the maximum on a line boundary and says so', () => {
    const raw = Array.from({ length: 50 }, (_, i) => `line number ${i} with some words`).join('\n');
    const r = cleanText(raw, 200);
    expect(r.truncated).toBe(true);
    expect(r.text.length).toBeLessThanOrEqual(200);
    expect(r.text.endsWith('words')).toBe(true);
  });
});
