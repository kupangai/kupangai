import type { FlatBookmark, FolderNode } from "./tree";
import { findFolderByPath } from "./tree";

export interface OrganizeSuggestion {
  bookmark: FlatBookmark;
  targetFolder: string;
  isNewFolder: boolean;
}

export function parseAIResponse(
  raw: string,
  bookmarks: FlatBookmark[],
  existingFolderPaths: string[],
  invalidJsonMessage: (preview: string) => string = (preview) =>
    `AI response did not contain valid JSON. Response preview: ${preview}`,
): OrganizeSuggestion[] {
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    const snippet = raw.length > 200 ? raw.slice(0, 200) + "…" : raw;
    throw new Error(invalidJsonMessage(snippet));
  }

  const mapping: Record<string, string> = JSON.parse(jsonMatch[0]);
  const bookmarkMap = new Map(bookmarks.map((b) => [b.id, b]));

  const lowerPaths = new Set(existingFolderPaths.map((p) => p.toLowerCase()));
  return Object.entries(mapping)
    .filter(([id]) => bookmarkMap.has(id))
    .map(([id, folder]) => ({
      bookmark: bookmarkMap.get(id)!,
      targetFolder: folder,
      isNewFolder: !lowerPaths.has(folder.toLowerCase()),
    }));
}

export async function ensureFolderExists(
  folderPath: string,
  existingFolders: FolderNode[],
): Promise<string> {
  const existing = findFolderByPath(existingFolders, folderPath);
  if (existing) return existing.id;

  const parts = folderPath.split("/");
  let parentId = "1"; // Default to "Bookmarks Bar" (id "1" in Chrome)
  let currentPath = "";
  let parentChildren = existingFolders;

  for (const part of parts) {
    currentPath = currentPath ? `${currentPath}/${part}` : part;
    const existingFolder = findFolderByPath(existingFolders, currentPath);

    if (existingFolder) {
      parentId = existingFolder.id;
      parentChildren = existingFolder.children;
    } else {
      const created = await browser.bookmarks.create({
        parentId,
        title: part,
      });
      const newNode: FolderNode = {
        id: created.id,
        title: part,
        path: currentPath,
        children: [],
      };
      parentChildren.push(newNode);
      parentId = created.id;
      parentChildren = newNode.children;
    }
  }

  return parentId;
}

export async function applyOrganizeSuggestions(
  suggestions: OrganizeSuggestion[],
  existingFolders: FolderNode[],
): Promise<{ moved: number; errors: string[] }> {
  let moved = 0;
  const errors: string[] = [];

  for (const suggestion of suggestions) {
    try {
      const folderId = await ensureFolderExists(
        suggestion.targetFolder,
        existingFolders,
      );
      await browser.bookmarks.move(suggestion.bookmark.id, {
        parentId: folderId,
      });
      moved++;
    } catch (e) {
      errors.push(
        `Failed to move "${suggestion.bookmark.title}": ${e instanceof Error ? e.message : "unknown error"}`,
      );
    }
  }

  return { moved, errors };
}

export function batchBookmarks<T>(items: T[], batchSize: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    batches.push(items.slice(i, i + batchSize));
  }
  return batches;
}
