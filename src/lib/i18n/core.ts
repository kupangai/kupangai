import { en, type Message, type MessageKey } from "./locales/en";
import { fr } from "./locales/fr";

export type Locale = "en" | "fr";
export type LanguagePref = "auto" | Locale;

const catalogs: Record<Locale, Record<MessageKey, Message>> = { en, fr };

export const LOCALES = Object.keys(catalogs) as Locale[];

export const LOCALE_ENGLISH_NAMES: Record<Locale, string> = {
  en: "English",
  fr: "French",
};

export type Params = Record<string, string | number>;

export function resolveLocale(pref: LanguagePref, browserLanguage: string): Locale {
  if (pref !== "auto") return pref;
  const prefix = browserLanguage.toLowerCase().split("-")[0] as Locale;
  return LOCALES.includes(prefix) ? prefix : "en";
}

export function translate(locale: Locale, key: MessageKey, params: Params = {}): string {
  const message = catalogs[locale][key] ?? en[key] ?? key;
  let text: string;
  if (typeof message === "string") {
    text = message;
  } else {
    const form = new Intl.PluralRules(locale).select(Number(params.count ?? 0));
    text = form === "one" ? message.one : message.other;
  }
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

export function formatDate(locale: Locale, ts: number): string {
  return new Intl.DateTimeFormat(locale, { year: "numeric", month: "short", day: "numeric" }).format(ts);
}
