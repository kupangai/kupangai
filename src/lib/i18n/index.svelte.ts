import { languageStorage } from "~/lib/storage/settings";
import {
  formatDate as formatDateCore,
  resolveLocale,
  translate,
  type LanguagePref,
  type Locale,
  type Params,
} from "./core";
import type { MessageKey } from "./locales/en";

let pref = $state<LanguagePref>("auto");
let locale = $derived(resolveLocale(pref, navigator.language));

languageStorage.get().then((v) => (pref = v));
languageStorage.watch((v) => (pref = v ?? "auto"));

export function t(key: MessageKey, params?: Params): string {
  return translate(locale, key, params);
}

export function currentLocale(): Locale {
  return locale;
}

export function formatDate(ts?: number): string {
  return ts ? formatDateCore(locale, ts) : "";
}

export function getLanguagePref(): LanguagePref {
  return pref;
}

export async function setLanguage(next: LanguagePref): Promise<void> {
  pref = next;
  await languageStorage.set(next);
}
