import { describe, it, expect } from "vitest";
import { originPattern } from "./permissions";

describe("originPattern", () => {
  it.each([
    ["https://api.openai.com/v1", "https://api.openai.com/*"],
    ["http://localhost:11434/v1", "http://localhost/*"],
    ["not a url", null],
    ["ftp://example.com", null],
  ])("turns %s into %s", (url, pattern) => {
    expect(originPattern(url)).toBe(pattern);
  });
});
