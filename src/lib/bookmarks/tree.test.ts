import { describe, it, expect } from "vitest";
import { flattenBookmarks, extractFolders, getFolderPaths, withoutTrash } from "./tree";

// The shape Vivaldi returns: Trash is a fourth root folder with a localized title
const vivaldiTree = [
  {
    id: "0",
    title: "",
    children: [
      { id: "1", title: "Signets", trash: false, children: [{ id: "10", title: "Kept", url: "https://kept.example" }] },
      {
        id: "4",
        title: "Corbeille",
        trash: true,
        children: [
          { id: "11", title: "Deleted", url: "https://deleted.example" },
          { id: "12", title: "Deleted folder", children: [{ id: "13", title: "Inside", url: "https://inside.example" }] },
        ],
      },
    ],
  },
] as unknown as Browser.bookmarks.BookmarkTreeNode[];

describe("withoutTrash", () => {
  it("drops the Trash with everything in it", () => {
    const tree = withoutTrash(vivaldiTree);
    expect(flattenBookmarks(tree).map((b) => b.id)).toEqual(["10"]);
    expect(getFolderPaths(extractFolders(tree))).toEqual(["Signets"]);
  });
});
