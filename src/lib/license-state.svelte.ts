import { storage } from "wxt/utils/storage";
import { isPremiumActive, LICENSE_KEY } from "~/lib/license";

let active = $state(false);

function refresh() {
  isPremiumActive().then((v) => (active = v));
}

refresh();
storage.watch(LICENSE_KEY, refresh);

export function isPro(): boolean {
  return active;
}
