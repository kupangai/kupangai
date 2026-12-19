import { describe, expect, it } from "vitest";
import { formatDate, resolveLocale, translate } from "./core";

describe("resolveLocale", () => {
  it("honours an explicit preference", () => {
    expect(resolveLocale("fr", "en-US")).toBe("fr");
  });
  it("matches the browser language by prefix", () => {
    expect(resolveLocale("auto", "fr-CA")).toBe("fr");
    expect(resolveLocale("auto", "FR")).toBe("fr");
  });
  it("falls back to English for unsupported languages", () => {
    expect(resolveLocale("auto", "de-DE")).toBe("en");
  });
});

describe("translate", () => {
  it("returns the localized string", () => {
    expect(translate("fr", "language.label")).toBe("Langue");
    expect(translate("en", "language.label")).toBe("Language");
  });
  it("leaves unknown placeholders untouched", () => {
    expect(translate("en", "language.label", { other: 1 })).toBe("Language");
  });
});

describe("formatDate", () => {
  it("formats with the locale", () => {
    const ts = Date.UTC(2026, 0, 15, 12);
    expect(formatDate("en", ts)).toContain("2026");
    expect(formatDate("fr", ts)).toContain("janv");
  });
});
