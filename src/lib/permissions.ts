/**
 * Host access is optional and requested when a feature first needs it.
 *
 * The `request*` functions must be called straight from a click handler, before
 * any `await`: browsers only show the prompt in response to a user action.
 * They resolve to true without prompting when access is already granted.
 */
const ALL_SITES = "<all_urls>";

/** Match pattern for one server, e.g. `http://localhost/*` (patterns have no port) */
export function originPattern(url: string): string | null {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "http:" || protocol === "https:" ? `${protocol}//${hostname}/*` : null;
  } catch {
    return null;
  }
}

function request(origin: string): Promise<boolean> {
  return browser.permissions.request({ origins: [origin] }).catch(() => false);
}

export function requestAllSites(): Promise<boolean> {
  return request(ALL_SITES);
}

export function hasAllSites(): Promise<boolean> {
  return browser.permissions.contains({ origins: [ALL_SITES] });
}

export function requestOrigin(url: string): Promise<boolean> {
  const pattern = originPattern(url);
  return pattern ? request(pattern) : Promise.resolve(false);
}

export async function hasOrigin(url: string): Promise<boolean> {
  const pattern = originPattern(url);
  return pattern ? browser.permissions.contains({ origins: [pattern] }) : false;
}
