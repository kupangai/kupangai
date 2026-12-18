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
  | { type: "delete-bookmarks"; ids: string[] }
  | { type: "undo" }
  | { type: "get-history" }
  | { type: "clean-empty-folders" }
  | { type: "search-bookmarks"; query: string }
  | { type: "generate-notes"; bookmarkIds: string[] }
  | { type: "get-notes"; bookmarkIds: string[] }
  | { type: "set-note"; bookmarkId: string; note: string }
  | { type: "export-health"; format: "json" | "csv" }
  | { type: "export-duplicates"; format: "json" | "csv" }
  | { type: "list-models"; config: ProviderConfig }
  | { type: "generate-tags"; bookmarkIds: string[] }
  | { type: "validate-license"; key: string }
  | { type: "get-license-status" }
  | { type: "clear-license" };

export type MessageResponse =
  | { ok: boolean; message: string }
  | { ok: boolean; data: unknown }
  | { ok: false; error: string };

export async function sendMessage(request: MessageRequest): Promise<MessageResponse> {
  return browser.runtime.sendMessage(request);
}
