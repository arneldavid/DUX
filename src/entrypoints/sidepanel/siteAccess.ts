/** Per-site access, asked for only when the user clicks "Allow" (spec section 4: optional host permissions). */
export const originPattern = (url: string): string | null => {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? `${u.origin}/*` : null;
  } catch {
    return null;
  }
};

/** Must be called straight from a click handler, or the browser refuses to show its prompt. */
export async function requestSiteAccess(url: string): Promise<boolean> {
  const pattern = originPattern(url);
  return pattern ? chrome.permissions.request({ origins: [pattern] }) : false;
}
