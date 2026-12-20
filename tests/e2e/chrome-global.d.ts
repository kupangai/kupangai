// Callbacks passed to page.evaluate() run inside the extension page, where the
// `chrome.*` APIs exist. Node-side type-checking doesn't know about them, so
// declare the global loosely for every E2E file.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const chrome: any;
