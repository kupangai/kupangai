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

describe("prompt language", () => {
  const bm = [{ id: "1", title: "T", url: "u" }];

  it("tells categorization to follow the existing folders, else the UI language", () => {
    const content = buildCategorizationPrompt(["Développement"], bm, true, { language: "French" })[0]!.content;
    expect(content).toContain("same language as the EXISTING FOLDERS");
    expect(content).toContain("write them in French");
  });

  it("uses the localized fallback folder name", () => {
    const content = buildCategorizationPrompt([], bm, false, { unsortedFolder: "Non classés" })[0]!.content;
    expect(content).toContain('use "Non classés"');
  });

  it("keeps the English defaults", () => {
    const content = buildCategorizationPrompt([], bm, true)[0]!.content;
    expect(content).toContain("write them in English");
    expect(content).not.toContain("folder names in English");
  });

  it("applies the language to single-bookmark prompts", () => {
    expect(buildSingleBookmarkPrompt(["A"], "T", "u", "French")[0]!.content).toContain("French");
  });

  it("asks for notes in the language of the user's folders when known", () => {
    const content = buildNotesPrompt(bm, { language: "French", folderSample: ["Recettes"] })[0]!.content;
    expect(content).toContain('"Recettes"');
    expect(content).toContain("If that is unclear, use French");
    expect(buildNotesPrompt(bm, { language: "French" })[0]!.content).toContain("in French");
  });

  it("asks for new tags in the language of existing tags", () => {
    expect(buildTagsPrompt(bm, ["recette"], { language: "French" })[0]!.content).toContain("same language as the existing tags");
    expect(buildTagsPrompt(bm, [], { language: "French" })[0]!.content).toContain("the tags in French");
  });

  it("keeps the JSON-only contract", () => {
    expect(buildNotesPrompt(bm, { language: "French" })[0]!.content).toContain("ONLY with valid JSON");
  });
});
