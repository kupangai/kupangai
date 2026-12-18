import { describe, it, expect } from "vitest";
import {
  buildCategorizationPrompt,
  buildSingleBookmarkPrompt,
  buildNotesPrompt,
  buildTagsPrompt,
} from "./index";

describe("buildCategorizationPrompt", () => {
  it("includes existing folders in system message", () => {
    const messages = buildCategorizationPrompt(
      ["Dev/JS", "News"],
      [{ id: "1", title: "Test", url: "https://example.com" }],
      true,
    );
    expect(messages[0]!.role).toBe("system");
    expect(messages[0]!.content).toContain("Dev/JS");
    expect(messages[0]!.content).toContain("News");
  });

  it("includes bookmarks in user message", () => {
    const messages = buildCategorizationPrompt(
      [],
      [{ id: "abc", title: "My Page", url: "https://example.com" }],
      true,
    );
    expect(messages[1]!.role).toBe("user");
    expect(messages[1]!.content).toContain("[abc]");
    expect(messages[1]!.content).toContain("My Page");
    expect(messages[1]!.content).toContain("https://example.com");
  });

  it("restricts to existing folders when allowNewFolders is false", () => {
    const messages = buildCategorizationPrompt(["Folder"], [{ id: "1", title: "T", url: "u" }], false);
    expect(messages[0]!.content).toContain("MUST only use the existing folders");
  });

  it("allows new folders when allowNewFolders is true", () => {
    const messages = buildCategorizationPrompt(["Folder"], [{ id: "1", title: "T", url: "u" }], true);
    expect(messages[0]!.content).toContain("suggest new folder names");
  });

  it("requires raw JSON response", () => {
    const messages = buildCategorizationPrompt([], [{ id: "1", title: "T", url: "u" }], true);
    expect(messages[0]!.content).toContain("ONLY with valid JSON");
  });
});

describe("buildSingleBookmarkPrompt", () => {
  it("includes folder list and bookmark info", () => {
    const messages = buildSingleBookmarkPrompt(["Dev", "News"], "My Page", "https://example.com");
    expect(messages[0]!.content).toContain("Dev");
    expect(messages[0]!.content).toContain("News");
    expect(messages[1]!.content).toContain("My Page");
    expect(messages[1]!.content).toContain("https://example.com");
  });

  it("requires plain text response", () => {
    const messages = buildSingleBookmarkPrompt([], "T", "u");
    expect(messages[0]!.content).toContain("plain text");
  });
});

describe("buildNotesPrompt", () => {
  it("includes bookmark IDs in user message", () => {
    const messages = buildNotesPrompt([
      { id: "x1", title: "Page", url: "https://example.com" },
    ]);
    expect(messages[1]!.content).toContain("[x1]");
  });

  it("requires JSON response", () => {
    expect(buildNotesPrompt([{ id: "1", title: "T", url: "u" }])[0]!.content).toContain("ONLY with valid JSON");
  });
});

describe("buildTagsPrompt", () => {
  it("includes existing tags when provided", () => {
    const messages = buildTagsPrompt(
      [{ id: "1", title: "T", url: "u" }],
      ["javascript", "news"],
    );
    expect(messages[0]!.content).toContain("javascript");
    expect(messages[0]!.content).toContain("news");
    expect(messages[0]!.content).toContain("EXISTING TAGS");
  });

  it("omits existing tags section when empty", () => {
    const messages = buildTagsPrompt([{ id: "1", title: "T", url: "u" }], []);
    expect(messages[0]!.content).not.toContain("EXISTING TAGS");
  });

  it("enforces tag limit in prompt", () => {
    const messages = buildTagsPrompt([{ id: "1", title: "T", url: "u" }], []);
    expect(messages[0]!.content).toContain("under 50");
  });
});
