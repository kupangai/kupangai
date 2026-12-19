import { languageStorage } from "~/lib/storage/settings";
import { resolveLocale, translate, type Locale, type Params } from "./core";
import type { MessageKey } from "./locales/en";

let cached: Locale = resolveLocale("auto", navigator.language);

function update(pref: "auto" | Locale | null) {
  cached = resolveLocale(pref ?? "auto", navigator.language);
}

languageStorage.get().then(update);
languageStorage.watch(update);

export async function getLocale(): Promise<Locale> {
  return resolveLocale(await languageStorage.get(), navigator.language);
}

export async function tr(key: MessageKey, params?: Params): Promise<string> {
  return translate(await getLocale(), key, params);
}

/** Synchronous variant for code that cannot await; uses the locale cached at startup and kept in sync by a storage watcher. */
export function trSync(key: MessageKey, params?: Params): string {
  return translate(cached, key, params);
}
