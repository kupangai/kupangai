import type { ActionEntry } from "~/lib/storage/history";
import { translate, type Locale } from "./core";

export function describeAction(locale: Locale, entry: ActionEntry): string {
  const params = { title: entry.title, folder: entry.targetFolder ?? "" };
  switch (entry.type) {
    case "move":
      if (entry.targetFolder) {
        return translate(locale, entry.auto ? "history.autoOrganized" : "history.moved", params);
      }
      break;
    case "delete":
      return translate(locale, "history.deleted", params);
    case "delete-folder":
      return translate(locale, "history.deletedFolder", params);
  }
  return entry.description ?? entry.title;
}
