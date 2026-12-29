import { describe, expect, it } from "vitest";
import { matchesText, selectedAmong, toggleSelected } from "./selection";

describe("matchesText", () => {
  it("matches everything on an empty query", () => {
    expect(matchesText("  ", "anything")).toBe(true);
  });

  it("requires every word, across fields, ignoring case and accents", () => {
    expect(matchesText("resume GITHUB", "Mon Résumé", "https://github.com/x")).toBe(true);
    expect(matchesText("resume gitlab", "Mon Résumé", "https://github.com/x")).toBe(false);
  });

  it("ignores missing fields", () => {
    expect(matchesText("a", undefined, "a")).toBe(true);
  });
});

describe("selection", () => {
  it("toggles an ID without touching the original set", () => {
    const selected = new Set(["1"]);
    expect([...toggleSelected(selected, "2")]).toEqual(["1", "2"]);
    expect([...toggleSelected(selected, "1")]).toEqual([]);
    expect([...selected]).toEqual(["1"]);
  });

  it("only keeps selected IDs that are listed, once each", () => {
    expect(selectedAmong(new Set(["1", "2", "3"]), ["3", "1", "1", "4"])).toEqual(["3", "1"]);
  });
});
