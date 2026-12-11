/** Cleaning for captured page text (spec section 7, step 4). Pure functions, no DOM. */

// Short lines that are navigation or cookie-banner noise rather than job content.
const NOISE_LINES: RegExp[] = [
  /^(accept|reject|decline|allow|deny)( all)?( cookies)?( and continue)?$/i,
  /^(cookie|cookies|privacy)( policy| settings| preferences| notice)?$/i,
  /^(manage|customi[sz]e) (cookie|cookies|preferences|settings)$/i,
  /^we use cookies\b.{0,140}$/i,
  /^skip to (main )?content$/i,
  /^(…|\.\.\.)?\s*(see |show )?(more|less)$/i,
  /^(menu|home|search|sign in|log in|login|sign up|join now|share|save|apply|report this job)$/i,
];

const isNoise = (line: string) => NOISE_LINES.some((r) => r.test(line));

export function collapseWhitespace(s: string): string {
  return s.replace(/[\t\f\v\u00a0\u200b]+/g, ' ').replace(/ {2,}/g, ' ').trim();
}

export interface CleanResult {
  text: string;
  truncated: boolean;
}

/** Collapses whitespace, drops noise lines, removes duplicate lines, and trims to `maxChars` on a line boundary. */
export function cleanText(raw: string, maxChars: number): CleanResult {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const piece of raw.split(/\r?\n/)) {
    const line = collapseWhitespace(piece);
    if (!line || isNoise(line)) continue;
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(line);
  }
  const text = lines.join('\n');
  if (text.length <= maxChars) return { text, truncated: false };
  const cut = text.slice(0, maxChars);
  const lastBreak = cut.lastIndexOf('\n');
  return { text: (lastBreak > maxChars * 0.8 ? cut.slice(0, lastBreak) : cut).trimEnd(), truncated: true };
}

