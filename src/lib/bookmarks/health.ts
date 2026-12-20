import { trSync } from "~/lib/i18n/background";
import type { FlatBookmark } from "./tree";

export type HealthStatus =
  | "alive"
  | "redirect"
  | "broken"
  | "timeout"
  | "error"
  | "unchecked";

export interface HealthResult {
  bookmark: FlatBookmark;
  status: HealthStatus;
  httpStatus?: number;
  error?: string;
  waybackUrl?: string;
}

/**
 * With `redirect: "manual"`, browsers hide the real status of a redirect and
 * return an opaque response (type "opaqueredirect", status 0), so that case has
 * to be recognized by type rather than by a 3xx status.
 */
function classifyResponse(response: Response): { status: HealthStatus; httpStatus?: number } {
  if (response.type === "opaqueredirect") return { status: "redirect" };
  if (response.ok) return { status: "alive", httpStatus: response.status };
  if (response.status >= 300 && response.status < 400) return { status: "redirect", httpStatus: response.status };
  if (response.status >= 400) return { status: "broken", httpStatus: response.status };
  return { status: "alive", httpStatus: response.status };
}

export async function checkUrl(
  url: string,
  timeoutMs = 10000,
): Promise<{ status: HealthStatus; httpStatus?: number; error?: string }> {
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    return { status: "alive" };
  }

  try {
    const response = await fetch(url, {
      method: "HEAD",
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "manual",
    });
    return classifyResponse(response);
  } catch {
    try {
      const response = await fetch(url, {
        method: "GET",
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "manual",
      });
      return classifyResponse(response);
    } catch (e) {
      if (e instanceof DOMException && e.name === "TimeoutError") {
        return { status: "timeout" };
      }
      return {
        status: "error",
        error: e instanceof Error ? e.message : trSync("error.network"),
      };
    }
  }
}

export async function checkBookmarks(
  bookmarks: FlatBookmark[],
  concurrency = 5,
  timeoutMs = 10000,
  onProgress?: (checked: number, total: number) => void,
  isAborted?: () => boolean,
): Promise<HealthResult[]> {
  const results: HealthResult[] = [];
  let checked = 0;

  const queue = [...bookmarks];

  async function worker() {
    while (queue.length > 0) {
      if (isAborted?.()) return;
      const bookmark = queue.shift()!;
      const result = await checkUrl(bookmark.url, timeoutMs);
      results.push({ bookmark, ...result });
      checked++;
      onProgress?.(checked, bookmarks.length);
    }
  }

  const workers = Array.from({ length: concurrency }, () => worker());
  await Promise.all(workers);

  return results;
}

export async function checkWayback(
  url: string,
): Promise<string | null> {
  try {
    const response = await fetch(
      `https://archive.org/wayback/available?url=${encodeURIComponent(url)}`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!response.ok) return null;
    const data = await response.json();
    return data.archived_snapshots?.closest?.url ?? null;
  } catch {
    return null;
  }
}
