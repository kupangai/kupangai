import type { DuplicateType } from "~/lib/bookmarks/duplicates";
import type { ProviderConfig } from "./ai/types";
import { toPlain } from "./plain";

export type MessageRequest =
  | { type: "test-connection"; config: ProviderConfig }
  | { type: "ai-chat"; messages: { role: "system" | "user" | "assistant"; content: string }[] }
  | { type: "get-bookmark-tree" }
  | { type: "get-dashboard-stats" }
  | { type: "check-url"; url: string }
  | { type: "organize-bookmarks"; mode: "all" | "uncategorized" }
  | { type: "apply-suggestions"; suggestions: { bookmarkId: string; targetFolder: string }[] }
  | { type: "check-health" }
  | { type: "check-wayback"; url: string }
  | { type: "find-duplicates" }
  | { type: "delete-bookmarks"; ids: string[] }
  | { type: "move-bookmarks"; ids: string[]; targetFolderId: string; targetFolderPath: string }
  | { type: "get-history" }
  | { type: "clean-empty-folders" }
  | { type: "search-bookmarks"; query: string }
  | { type: "generate-notes"; bookmarkIds: string[] }
  | { type: "get-notes"; bookmarkIds: string[] }
  | { type: "set-note"; bookmarkId: string; note: string }
  | { type: "export-health"; format: "json" | "csv" }
  | { type: "export-duplicates"; format: "json" | "csv"; groupType?: DuplicateType }
  | { type: "list-models"; config: ProviderConfig }
  | { type: "generate-tags"; bookmarkIds: string[] }
  | { type: "validate-license"; key: string }
  | { type: "get-license-status" }
  | { type: "clear-license" }
  | { type: "get-organize-status" }
  | { type: "reset-organize" }
  | { type: "run-health-check" }
  | { type: "get-health-status" }
  | { type: "reset-health" }
  | { type: "run-generate-notes"; regenerate?: boolean; bookmarkIds?: string[] }
  | { type: "get-notes-status" }
  | { type: "reset-notes" }
  | { type: "run-generate-tags"; regenerate?: boolean }
  | { type: "get-tags-status" }
  | { type: "reset-tags" }
  | { type: "run-duplicates-scan" }
  | { type: "get-duplicates-status" }
  | { type: "reset-duplicates" }
  | { type: "delete-all-duplicates"; groupType?: DuplicateType }
  | { type: "run-clean-folders" }
  | { type: "get-clean-folders-status" }
  | { type: "reset-clean-folders" }
  | { type: "run-apply-suggestions"; suggestions: { bookmarkId: string; targetFolder: string }[] }
  | { type: "delete-all-unhealthy"; statuses: string[] }
  | { type: "replace-with-archive"; bookmarkId: string; waybackUrl: string }
  | { type: "replace-all-with-archive"; ids?: string[] }
  | { type: "merge-folder-group"; keepId: string; duplicateIds: string[] }
  | { type: "run-merge-folders" }
  | { type: "get-merge-folders-status" }
  | { type: "reset-merge-folders" }
  | { type: "get-auto-organize-retry-queue" }
  | { type: "clear-auto-organize-retry-queue" }
  | { type: "retry-auto-organize-now" }
  | { type: "abort-operation"; operation: "organize" | "apply" | "health" | "health-delete" | "health-replace" | "notes" | "tags" | "duplicates" | "duplicates-delete" | "clean-folders" | "merge-folders" };

export type MessageResponse =
  | { ok: boolean; message: string }
  | { ok: boolean; data: unknown }
  | { ok: false; error: string };

export async function sendMessage(request: MessageRequest): Promise<MessageResponse> {
  return browser.runtime.sendMessage(toPlain(request));
}
