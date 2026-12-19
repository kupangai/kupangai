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
  const legacy = entry.description?.match(/^(Auto-organized|Moved) "([\s\S]*)" → ([\s\S]*)$/);
  if (legacy) {
    const key = legacy[1] === "Auto-organized" ? "history.autoOrganized" : "history.moved";
    return translate(locale, key, { title: legacy[2]!, folder: legacy[3]! });
  }
  return entry.description ?? entry.title;
}
