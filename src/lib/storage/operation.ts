import { storage } from "wxt/utils/storage";

// --- Shared types ---

export interface SimpleProgress {
  current: number;
  total: number;
}

export interface BatchProgress {
  processedBatches: number;
  totalBatches: number;
  processedItems: number;
  totalItems: number;
}

type OperationStatus = "idle" | "running" | "done" | "error";

// --- Organize ---

export interface OrganizeSuggestion {
  bookmarkId: string;
  bookmarkTitle: string;
  bookmarkUrl: string;
  currentFolder: string;
  targetFolder: string;
  isNewFolder: boolean;
}

export interface OrganizeOperation {
  status: "idle" | "analyzing" | "preview" | "applying" | "done" | "error";
  progress: BatchProgress | null;
  applyProgress: SimpleProgress | null;
  suggestions: OrganizeSuggestion[];
  result: { moved: number; errors: string[] } | null;
  error: string | null;
  startedAt: number | null;
}

const ORGANIZE_KEY = "local:organize-operation";
const ORGANIZE_IDLE: OrganizeOperation = {
  status: "idle",
  progress: null,
  applyProgress: null,
  suggestions: [],
  result: null,
  error: null,
  startedAt: null,
};

export const organizeOp = {
  async get(): Promise<OrganizeOperation> {
    return (await storage.getItem<OrganizeOperation>(ORGANIZE_KEY)) ?? ORGANIZE_IDLE;
  },
  async set(op: OrganizeOperation): Promise<void> {
    await storage.setItem(ORGANIZE_KEY, op);
  },
  async reset(): Promise<void> {
    await storage.setItem(ORGANIZE_KEY, ORGANIZE_IDLE);
  },
  watch(cb: (op: OrganizeOperation) => void): () => void {
    return storage.watch<OrganizeOperation>(ORGANIZE_KEY, (v) => cb(v ?? ORGANIZE_IDLE));
  },
};

// --- Health Check ---

export interface HealthItem {
  bookmarkId: string;
  bookmarkTitle: string;
  bookmarkUrl: string;
  parentPath: string;
  status: string;
  httpStatus?: number;
  error?: string;
  waybackUrl?: string | null;
}

export interface HealthOperation {
  status: OperationStatus | "deleting" | "replacing";
  progress: SimpleProgress | null;
  deleteProgress: SimpleProgress | null;
  replaceProgress: SimpleProgress | null;
  results: HealthItem[];
  error: string | null;
  startedAt: number | null;
  /** When the last scan finished; kept across later state changes. */
  completedAt?: number | null;
}

const HEALTH_KEY = "local:health-operation";
const HEALTH_IDLE: HealthOperation = {
  status: "idle",
  progress: null,
  deleteProgress: null,
  replaceProgress: null,
  results: [],
  error: null,
  startedAt: null,
};

export const healthOp = {
  async get(): Promise<HealthOperation> {
    return (await storage.getItem<HealthOperation>(HEALTH_KEY)) ?? HEALTH_IDLE;
  },
  async set(op: HealthOperation): Promise<void> {
    // Preserve the last completion time unless the caller sets it explicitly
    const completedAt =
      op.completedAt !== undefined
        ? op.completedAt
        : ((await storage.getItem<HealthOperation>(HEALTH_KEY))?.completedAt ?? null);
    await storage.setItem(HEALTH_KEY, { ...op, completedAt });
  },
  async reset(): Promise<void> {
    await storage.setItem(HEALTH_KEY, HEALTH_IDLE);
  },
  watch(cb: (op: HealthOperation) => void): () => void {
    return storage.watch<HealthOperation>(HEALTH_KEY, (v) => cb(v ?? HEALTH_IDLE));
  },
};

// --- Notes Generation ---

export interface NotesOperation {
  status: OperationStatus;
  progress: BatchProgress | null;
  generatedCount: number;
  error: string | null;
  startedAt: number | null;
}

const NOTES_KEY = "local:notes-operation";
const NOTES_IDLE: NotesOperation = {
  status: "idle",
  progress: null,
  generatedCount: 0,
  error: null,
  startedAt: null,
};

export const notesOp = {
  async get(): Promise<NotesOperation> {
    return (await storage.getItem<NotesOperation>(NOTES_KEY)) ?? NOTES_IDLE;
  },
  async set(op: NotesOperation): Promise<void> {
    await storage.setItem(NOTES_KEY, op);
  },
  async reset(): Promise<void> {
    await storage.setItem(NOTES_KEY, NOTES_IDLE);
  },
  watch(cb: (op: NotesOperation) => void): () => void {
    return storage.watch<NotesOperation>(NOTES_KEY, (v) => cb(v ?? NOTES_IDLE));
  },
};

// --- Tags Generation ---

export interface TagsOperation {
  status: OperationStatus;
  progress: BatchProgress | null;
  generatedCount: number;
  error: string | null;
  startedAt: number | null;
}

const TAGS_KEY = "local:tags-operation";
const TAGS_IDLE: TagsOperation = {
  status: "idle",
  progress: null,
  generatedCount: 0,
  error: null,
  startedAt: null,
};

export const tagsOp = {
  async get(): Promise<TagsOperation> {
    return (await storage.getItem<TagsOperation>(TAGS_KEY)) ?? TAGS_IDLE;
  },
  async set(op: TagsOperation): Promise<void> {
    await storage.setItem(TAGS_KEY, op);
  },
  async reset(): Promise<void> {
    await storage.setItem(TAGS_KEY, TAGS_IDLE);
  },
  watch(cb: (op: TagsOperation) => void): () => void {
    return storage.watch<TagsOperation>(TAGS_KEY, (v) => cb(v ?? TAGS_IDLE));
  },
};

// --- Duplicates ---

export interface DuplicateItem {
  id: string;
  title: string;
  url: string;
  parentPath: string;
  dateAdded?: number;
}

export interface DuplicateGroupData {
  normalizedUrl: string;
  type: "exact" | "near" | "title";
  bookmarks: DuplicateItem[];
}

export interface DuplicateFolderItem {
  id: string;
  title: string;
  parentPath: string;
  childCount: number;
  dateAdded?: number;
}

export interface DuplicateFolderGroupData {
  name: string;
  parentPath: string;
  folders: DuplicateFolderItem[];
}

export interface DuplicatesOperation {
  status: OperationStatus | "deleting";
  groups: DuplicateGroupData[];
  folderGroups: DuplicateFolderGroupData[];
  deleteProgress: SimpleProgress | null;
  error: string | null;
  startedAt: number | null;
  completedAt?: number | null;
}

const DUPLICATES_KEY = "local:duplicates-operation";
const DUPLICATES_IDLE: DuplicatesOperation = {
  status: "idle",
  groups: [],
  folderGroups: [],
  deleteProgress: null,
  error: null,
  startedAt: null,
};

export const duplicatesOp = {
  async get(): Promise<DuplicatesOperation> {
    return (await storage.getItem<DuplicatesOperation>(DUPLICATES_KEY)) ?? DUPLICATES_IDLE;
  },
  async set(op: DuplicatesOperation): Promise<void> {
    // Preserve the last completion time unless the caller sets it explicitly
    const completedAt =
      op.completedAt !== undefined
        ? op.completedAt
        : ((await storage.getItem<DuplicatesOperation>(DUPLICATES_KEY))?.completedAt ?? null);
    await storage.setItem(DUPLICATES_KEY, { ...op, completedAt });
  },
  async reset(): Promise<void> {
    await storage.setItem(DUPLICATES_KEY, DUPLICATES_IDLE);
  },
  watch(cb: (op: DuplicatesOperation) => void): () => void {
    return storage.watch<DuplicatesOperation>(DUPLICATES_KEY, (v) => cb(v ?? DUPLICATES_IDLE));
  },
};

// --- Clean Folders ---

export interface CleanFoldersOperation {
  status: "idle" | "running" | "done" | "error";
  progress: SimpleProgress | null;
  removedCount: number;
  error: string | null;
}

const CLEAN_FOLDERS_KEY = "local:clean-folders-operation";
const CLEAN_FOLDERS_IDLE: CleanFoldersOperation = {
  status: "idle",
  progress: null,
  removedCount: 0,
  error: null,
};

export const cleanFoldersOp = {
  async get(): Promise<CleanFoldersOperation> {
    return (await storage.getItem<CleanFoldersOperation>(CLEAN_FOLDERS_KEY)) ?? CLEAN_FOLDERS_IDLE;
  },
  async set(op: CleanFoldersOperation): Promise<void> {
    await storage.setItem(CLEAN_FOLDERS_KEY, op);
  },
  async reset(): Promise<void> {
    await storage.setItem(CLEAN_FOLDERS_KEY, CLEAN_FOLDERS_IDLE);
  },
  watch(cb: (op: CleanFoldersOperation) => void): () => void {
    return storage.watch<CleanFoldersOperation>(CLEAN_FOLDERS_KEY, (v) => cb(v ?? CLEAN_FOLDERS_IDLE));
  },
};

// --- Merge duplicate folders ---

export interface MergeFoldersOperation {
  status: "idle" | "running" | "done" | "error";
  progress: SimpleProgress | null;
  mergedCount: number;
  error: string | null;
}

const MERGE_FOLDERS_KEY = "local:merge-folders-operation";
const MERGE_FOLDERS_IDLE: MergeFoldersOperation = {
  status: "idle",
  progress: null,
  mergedCount: 0,
  error: null,
};

export const mergeFoldersOp = {
  async get(): Promise<MergeFoldersOperation> {
    return (await storage.getItem<MergeFoldersOperation>(MERGE_FOLDERS_KEY)) ?? MERGE_FOLDERS_IDLE;
  },
  async set(op: MergeFoldersOperation): Promise<void> {
    await storage.setItem(MERGE_FOLDERS_KEY, op);
  },
  async reset(): Promise<void> {
    await storage.setItem(MERGE_FOLDERS_KEY, MERGE_FOLDERS_IDLE);
  },
  watch(cb: (op: MergeFoldersOperation) => void): () => void {
    return storage.watch<MergeFoldersOperation>(MERGE_FOLDERS_KEY, (v) => cb(v ?? MERGE_FOLDERS_IDLE));
  },
};

// --- Auto-organize retry queue ---

export interface AutoOrganizeRetryItem {
  bookmarkId: string;
  title: string;
  url: string;
  attempts: number;
  lastAttempt: number;
}

const RETRY_QUEUE_KEY = "local:autoOrganizeRetryQueue";
const MAX_ATTEMPTS = 5;
const MAX_QUEUE_SIZE = 100;

export const autoOrganizeRetryQueue = {
  async get(): Promise<AutoOrganizeRetryItem[]> {
    return (await storage.getItem<AutoOrganizeRetryItem[]>(RETRY_QUEUE_KEY)) ?? [];
  },
  async set(queue: AutoOrganizeRetryItem[]): Promise<void> {
    await storage.setItem(RETRY_QUEUE_KEY, queue);
  },
  async push(item: Omit<AutoOrganizeRetryItem, "attempts" | "lastAttempt">): Promise<void> {
    const queue = await this.get();
    const existing = queue.find((q) => q.bookmarkId === item.bookmarkId);
    if (existing) {
      existing.attempts++;
      existing.lastAttempt = Date.now();
    } else if (queue.length < MAX_QUEUE_SIZE) {
      queue.push({ ...item, attempts: 1, lastAttempt: Date.now() });
    }
    await this.set(queue);
  },
  async remove(bookmarkId: string): Promise<void> {
    const queue = await this.get();
    await this.set(queue.filter((q) => q.bookmarkId !== bookmarkId));
  },
  async getRetryable(): Promise<AutoOrganizeRetryItem[]> {
    const queue = await this.get();
    return queue.filter((q) => q.attempts < MAX_ATTEMPTS);
  },
  async prune(): Promise<void> {
    const queue = await this.get();
    await this.set(queue.filter((q) => q.attempts < MAX_ATTEMPTS));
  },
  async clear(): Promise<void> {
    await storage.setItem(RETRY_QUEUE_KEY, []);
  },
  watch(cb: (queue: AutoOrganizeRetryItem[]) => void): () => void {
    return storage.watch<AutoOrganizeRetryItem[]>(RETRY_QUEUE_KEY, (v) => cb(v ?? []));
  },
};
