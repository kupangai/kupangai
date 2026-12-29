export interface FlatBookmark {
  id: string;
  title: string;
  url: string;
  parentId: string;
  parentPath: string;
  dateAdded?: number;
}

export interface FolderNode {
  id: string;
  title: string;
  path: string;
  children: FolderNode[];
}

/**
 * Vivaldi keeps deleted bookmarks in a Trash folder of the bookmark tree, which
 * it flags with a non-standard `trash` property (its title is localized).
 */
export function withoutTrash(
  nodes: Browser.bookmarks.BookmarkTreeNode[],
): Browser.bookmarks.BookmarkTreeNode[] {
  return nodes
    .filter((node) => !(node as { trash?: boolean }).trash)
    .map((node) => (node.children ? { ...node, children: withoutTrash(node.children) } : node));
}

/** The bookmark tree, without anything the user has deleted */
export async function getFullTree(): Promise<Browser.bookmarks.BookmarkTreeNode[]> {
  return withoutTrash(await browser.bookmarks.getTree());
}

/** To check IDs from `bookmarks.get`, `search` or stored results, which may point into the Trash */
export async function getLiveBookmarkIds(): Promise<Set<string>> {
  return new Set(flattenBookmarks(await getFullTree()).map((b) => b.id));
}

export function flattenBookmarks(
  nodes: Browser.bookmarks.BookmarkTreeNode[],
  parentPath = "",
): FlatBookmark[] {
  const result: FlatBookmark[] = [];

  for (const node of nodes) {
    const currentPath = parentPath
      ? `${parentPath}/${node.title}`
      : node.title;

    if (node.url) {
      result.push({
        id: node.id,
        title: node.title ?? "",
        url: node.url,
        parentId: node.parentId ?? "0",
        parentPath: parentPath || "Root",
        dateAdded: node.dateAdded,
      });
    }

    if (node.children) {
      result.push(...flattenBookmarks(node.children, currentPath));
    }
  }

  return result;
}

export function extractFolders(
  nodes: Browser.bookmarks.BookmarkTreeNode[],
  parentPath = "",
): FolderNode[] {
  const result: FolderNode[] = [];

  for (const node of nodes) {
    if (!node.url && node.children) {
      const currentPath = parentPath
        ? `${parentPath}/${node.title}`
        : node.title;

      result.push({
        id: node.id,
        title: node.title ?? "",
        path: currentPath,
        children: extractFolders(node.children, currentPath),
      });
    }
  }

  return result;
}

export function getFolderPaths(folders: FolderNode[]): string[] {
  const paths: string[] = [];
  for (const folder of folders) {
    if (folder.path) {
      paths.push(folder.path);
    }
    paths.push(...getFolderPaths(folder.children));
  }
  return paths;
}

export function findFolderByPath(
  folders: FolderNode[],
  path: string,
): FolderNode | undefined {
  const lower = path.toLowerCase();
  for (const folder of folders) {
    if (folder.path.toLowerCase() === lower) return folder;
    const found = findFolderByPath(folder.children, path);
    if (found) return found;
  }
  return undefined;
}

export function getUncategorizedBookmarks(
  bookmarks: FlatBookmark[],
  tree: Browser.bookmarks.BookmarkTreeNode[],
): FlatBookmark[] {
  const rootFolderIds = new Set(
    tree.flatMap((root) => (root.children ?? []).filter((c) => !c.url).map((c) => c.id)),
  );
  return bookmarks.filter((b) => rootFolderIds.has(b.parentId));
}
