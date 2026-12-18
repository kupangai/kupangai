import { describe, it, expect } from "vitest";
import { normalizeUrl, findDuplicates } from "./duplicates";
import type { FlatBookmark } from "./tree";

function bookmark(overrides: Partial<FlatBookmark> & { id: string; url: string }): FlatBookmark {
  return {
    title: "Test",
    parentId: "1",
    parentPath: "Bookmarks",
    ...overrides,
  };
}

describe("normalizeUrl", () => {
  it("strips protocol", () => {
    expect(normalizeUrl("https://example.com/page")).toBe("example.com/page");
    expect(normalizeUrl("http://example.com/page")).toBe("example.com/page");
  });

  it("strips www prefix", () => {
    expect(normalizeUrl("https://www.example.com/page")).toBe("example.com/page");
  });

  it("removes trailing slashes", () => {
    expect(normalizeUrl("https://example.com/")).toBe("example.com/");
    expect(normalizeUrl("https://example.com/page/")).toBe("example.com/page");
  });

  it("sorts query parameters", () => {
    expect(normalizeUrl("https://example.com?b=2&a=1")).toBe("example.com/?a=1&b=2");
  });

  it("strips tracking parameters", () => {
    expect(normalizeUrl("https://example.com/page?utm_source=twitter&utm_medium=social&id=42")).toBe("example.com/page?id=42");
    expect(normalizeUrl("https://example.com/page?fbclid=abc123")).toBe("example.com/page");
    expect(normalizeUrl("https://example.com/page?gclid=xyz&ref=home&keep=yes")).toBe("example.com/page?keep=yes");
  });

  it("lowercases the hostname", () => {
    expect(normalizeUrl("https://Example.COM/Page")).toBe("example.com/Page");
  });

  it("handles invalid URLs gracefully", () => {
    expect(normalizeUrl("not-a-url")).toBe("not-a-url");
  });
});

describe("findDuplicates", () => {
  it("finds exact duplicates", () => {
    const bookmarks = [
      bookmark({ id: "1", url: "https://example.com/page" }),
      bookmark({ id: "2", url: "https://www.example.com/page" }),
    ];
    const groups = findDuplicates(bookmarks);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.type).toBe("exact");
    expect(groups[0]!.bookmarks).toHaveLength(2);
  });

  it("finds exact duplicates differing only by tracking params", () => {
    const bookmarks = [
      bookmark({ id: "1", url: "https://example.com/page" }),
      bookmark({ id: "2", url: "https://example.com/page?utm_source=twitter" }),
    ];
    const groups = findDuplicates(bookmarks);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.type).toBe("exact");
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
