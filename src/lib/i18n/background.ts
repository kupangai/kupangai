import { languageStorage } from "~/lib/storage/settings";
import { resolveLocale, translate, type Locale, type Params } from "./core";
import type { MessageKey } from "./locales/en";

export async function getLocale(): Promise<Locale> {
  return resolveLocale(await languageStorage.get(), navigator.language);
}

export async function tr(key: MessageKey, params?: Params): Promise<string> {
  return translate(await getLocale(), key, params);
}
