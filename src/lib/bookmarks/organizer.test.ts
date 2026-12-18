import { describe, it, expect } from "vitest";
import { parseAIResponse, batchBookmarks } from "./organizer";
import type { FlatBookmark } from "./tree";

function bookmark(overrides: Partial<FlatBookmark> & { id: string }): FlatBookmark {
  return {
    title: "Test",
    url: "https://example.com",
    parentId: "1",
    parentPath: "Bookmarks",
    ...overrides,
  };
}

describe("parseAIResponse", () => {
  it("parses a valid JSON response", () => {
    const bookmarks = [
      bookmark({ id: "a1", title: "React Docs", url: "https://react.dev" }),
      bookmark({ id: "b2", title: "Node.js", url: "https://nodejs.org" }),
    ];
    const raw = '{"a1": "Development/Frontend", "b2": "Development/Backend"}';
    const result = parseAIResponse(raw, bookmarks, ["Development/Frontend"]);

    expect(result).toHaveLength(2);
    expect(result[0]!.bookmark.id).toBe("a1");
    expect(result[0]!.targetFolder).toBe("Development/Frontend");
    expect(result[0]!.isNewFolder).toBe(false);
    expect(result[1]!.targetFolder).toBe("Development/Backend");
    expect(result[1]!.isNewFolder).toBe(true);
  });

  it("extracts JSON from surrounding text", () => {
    const bookmarks = [bookmark({ id: "x1" })];
    const raw = 'Here is the result:\n{"x1": "News"}\nDone!';
    const result = parseAIResponse(raw, bookmarks, []);

    expect(result).toHaveLength(1);
    expect(result[0]!.targetFolder).toBe("News");
  });

  it("throws on response without JSON", () => {
    expect(() => parseAIResponse("No JSON here", [], [])).toThrow(
      "AI response did not contain valid JSON",
    );
  });

  it("ignores IDs not in the bookmark list", () => {
    const bookmarks = [bookmark({ id: "a1" })];
    const raw = '{"a1": "Folder", "unknown": "Other"}';
    const result = parseAIResponse(raw, bookmarks, []);

    expect(result).toHaveLength(1);
    expect(result[0]!.bookmark.id).toBe("a1");
  });
});

describe("batchBookmarks", () => {
  it("splits items into batches of the given size", () => {
    const items = [1, 2, 3, 4, 5];
    const batches = batchBookmarks(items, 2);

    expect(batches).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("returns a single batch if items fit", () => {
    const items = [1, 2, 3];
    const batches = batchBookmarks(items, 10);

    expect(batches).toEqual([[1, 2, 3]]);
  });

  it("handles empty input", () => {
    expect(batchBookmarks([], 5)).toEqual([]);
  });
});
