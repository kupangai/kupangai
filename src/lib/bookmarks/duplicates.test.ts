import { describe, it, expect } from "vitest";
import { findDuplicates, planDeletions, pruneGroups } from "./duplicates";
import type { FlatBookmark } from "./tree";

function bookmark(overrides: Partial<FlatBookmark> & { id: string; url: string }): FlatBookmark {
  return {
    title: "Test",
    parentId: "1",
    parentPath: "Bookmarks",
    ...overrides,
  };
}

describe("findDuplicates", () => {
  const types = (...urls: string[]) =>
    findDuplicates(urls.map((url, i) => bookmark({ id: String(i), title: `T${i}`, url }))).map((g) => g.type);

  it("finds exact duplicates", () => {
    expect(types("https://example.com/page", "https://example.com/page")).toEqual(["exact"]);
  });

  it.each([
    ["protocol", "http://example.com/page"],
    ["www", "https://www.example.com/page"],
    ["trailing slash", "https://example.com/page/"],
    ["query", "https://example.com/page?ref=home"],
    ["fragment", "https://example.com/page#section"],
  ])("treats URLs differing by %s as near, not exact", (_, url) => {
    expect(types("https://example.com/page", url)).toEqual(["near"]);
  });

  it("does not call different hash routes exact", () => {
    expect(types("https://example.com/#/inbox", "https://example.com/#/settings")).toEqual(["near"]);
  });

  it("does not group different bookmarklets or ports", () => {
    expect(types("javascript:alert(1)", "javascript:alert(2)")).toEqual([]);
    expect(types("http://localhost:3000/", "http://localhost:8080/")).toEqual([]);
  });

  it("finds near duplicates with different query params", () => {
    const bookmarks = [
      bookmark({ id: "1", url: "https://example.com/page?version=1" }),
      bookmark({ id: "2", url: "https://example.com/page?version=2" }),
    ];
    const groups = findDuplicates(bookmarks);
    const nearGroups = groups.filter((g) => g.type === "near");
    expect(nearGroups).toHaveLength(1);
    expect(nearGroups[0]!.bookmarks).toHaveLength(2);
  });

  it("finds title duplicates with different URLs", () => {
    const bookmarks = [
      bookmark({ id: "1", title: "My Article", url: "https://site-a.com/article" }),
      bookmark({ id: "2", title: "My Article", url: "https://site-b.com/article" }),
    ];
    const groups = findDuplicates(bookmarks);
    const titleGroups = groups.filter((g) => g.type === "title");
    expect(titleGroups).toHaveLength(1);
  });

  it("does not flag title matches with same URL as title duplicates", () => {
    const bookmarks = [
      bookmark({ id: "1", title: "Same Title", url: "https://example.com/page" }),
      bookmark({ id: "2", title: "Same Title", url: "https://example.com/page" }),
    ];
    const groups = findDuplicates(bookmarks);
    const titleGroups = groups.filter((g) => g.type === "title");
    expect(titleGroups).toHaveLength(0);
  });

  it("returns empty for unique bookmarks", () => {
    const bookmarks = [
      bookmark({ id: "1", title: "Example", url: "https://example.com" }),
      bookmark({ id: "2", title: "Other", url: "https://other.com" }),
    ];
    const groups = findDuplicates(bookmarks);
    expect(groups).toHaveLength(0);
  });
});

describe("deleting duplicates", () => {
  const groups = findDuplicates([
    bookmark({ id: "old", url: "https://example.com/a", dateAdded: 1 }),
    bookmark({ id: "mid", url: "https://example.com/a", dateAdded: 2 }),
    bookmark({ id: "new", url: "https://example.com/a?x=1", dateAdded: 3 }),
  ]);

  it("keeps the newest of each group of the chosen type", () => {
    expect(planDeletions(groups.filter((g) => g.type === "exact"))).toEqual(["old"]);
  });

  it("never empties a group when groups overlap", () => {
    expect(planDeletions(groups).sort()).toEqual(["mid", "old"]);
  });

  it("drops groups that no longer qualify", () => {
    expect(pruneGroups(groups, new Set(["new"])).map((g) => g.type)).toEqual(["exact"]);
    expect(pruneGroups(groups, new Set(["old"])).map((g) => g.type)).toEqual(["near"]);
  });
});
