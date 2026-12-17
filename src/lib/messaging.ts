import type { ProviderConfig } from "./ai/types";

export type MessageRequest =
  | { type: "test-connection"; config: ProviderConfig }
  | { type: "ai-chat"; messages: { role: "system" | "user" | "assistant"; content: string }[] }
  | { type: "get-bookmark-tree" }
  | { type: "check-url"; url: string }
  | { type: "organize-bookmarks"; mode: "all" | "uncategorized" }
  | { type: "apply-suggestions"; suggestions: { bookmarkId: string; targetFolder: string }[] }
  | { type: "check-health" }
  | { type: "check-wayback"; url: string }
  | { type: "find-duplicates" }
  | { type: "delete-bookmarks"; ids: string[] };

export type MessageResponse =
  | { ok: boolean; message: string }
  | { ok: boolean; data: unknown }
  | { ok: false; error: string };

export async function sendMessage(request: MessageRequest): Promise<MessageResponse> {
  return browser.runtime.sendMessage(request);
}
