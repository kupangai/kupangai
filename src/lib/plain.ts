/**
 * Convert a value to plain, structured-cloneable data.
 *
 * Svelte 5 `$state` objects are Proxies. Firefox runs `structuredClone` on
 * values passed to `storage.local.set` and `runtime.sendMessage` and throws
 * "Proxy object could not be cloned"; Chrome serializes as JSON and does not.
 * Pass anything that may come from component state through this first.
 */
export function toPlain<T>(value: T): T {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}
