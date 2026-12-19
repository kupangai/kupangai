import { describe, expect, it } from "vitest";
import { describeAction } from "./actions";
import type { ActionEntry } from "~/lib/storage/history";

const base: ActionEntry = {
  id: "1",
  type: "move",
  timestamp: 0,
  bookmarkId: "b",
  title: "Docs",
  originalParentId: "1",
};

describe("describeAction", () => {
  it("renders structured moves in the active locale", () => {
    const entry = { ...base, targetFolder: "Dev" };
    expect(describeAction("en", entry)).toBe('Moved "Docs" → Dev');
    expect(describeAction("fr", entry)).toBe("« Docs » déplacé vers Dev");
  });
  it("distinguishes auto-organized moves", () => {
    expect(describeAction("en", { ...base, targetFolder: "Dev", auto: true })).toContain("Auto-organized");
  });
  it("falls back to the stored description for older entries", () => {
    expect(describeAction("fr", { ...base, description: 'Moved "Docs" → Dev' })).toBe('Moved "Docs" → Dev');
  });
  it("renders deletes", () => {
    expect(describeAction("fr", { ...base, type: "delete" })).toBe("« Docs » supprimé");
  });
});
