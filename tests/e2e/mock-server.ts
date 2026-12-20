import http from "node:http";
import type { AddressInfo } from "node:net";

/** The extension's E2E build is pointed at this port (see the test:e2e script). */
export const MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? 4517);

/** The key the mock license endpoint accepts. */
export const VALID_LICENSE_KEY = "VALID-E2E-KEY";

export interface MockServer {
  /** Base URL to use as the provider's baseUrl, e.g. http://127.0.0.1:1234/v1 */
  baseUrl: string;
  /** Origin for fake bookmarked sites, e.g. http://127.0.0.1:1234 */
  origin: string;
  /** Prompts the "AI" received, for assertions */
  requests: { messages: { role: string; content: string }[] }[];
  /** License validation calls received, for assertions */
  licenseRequests: { key: string; organization_id: string }[];
  /**
   * How chat completions behave. Change it mid-test to simulate a provider that
   * fails and then recovers. "http500" returns an API error; "garbage" returns
   * a 200 whose content is not JSON; "slow" answers normally after `delayMs`.
   */
  mode: "ok" | "http500" | "garbage" | "slow";
  /** Delay used by the "slow" mode */
  delayMs: number;
  /** Which folder the "AI" files a URL under (defaults to Development / Reading) */
  folderFor: (url: string) => string;
  /** The one-line note the "AI" writes for a bookmark */
  noteFor: (title: string, url: string) => string;
  /** The tags the "AI" gives a bookmark */
  tagsFor: (title: string, url: string) => string[];
  close(): Promise<void>;
}

type Prompt = { role: string; content: string }[];

/** Build the "AI" answer for whichever prompt the extension sent. */
function answer(messages: Prompt, h: Pick<MockServer, "folderFor" | "noteFor" | "tagsFor">): string {
  const folderFor = h.folderFor;
  const system = messages[0]?.content ?? "";
  const user = messages[messages.length - 1]?.content ?? "";
  // Prompt lines look like:   - [123] "Title" → https://host/path
  const lines = [...user.matchAll(/\[(\w+)\] "([^"]*)" → (\S+)/g)];

  if (system.startsWith("You generate short descriptions")) {
    return JSON.stringify(Object.fromEntries(lines.map((m) => [m[1], h.noteFor(m[2]!, m[3]!)])));
  }
  if (system.startsWith("You generate tags")) {
    return JSON.stringify(Object.fromEntries(lines.map((m) => [m[1], h.tagsFor(m[2]!, m[3]!)])));
  }
  if (system.startsWith("You are a bookmark organizer. Given a bookmark")) {
    // Auto-organize asks about a single bookmark and expects a plain-text folder path
    return user.includes("github.com") ? "Development" : "Reading";
  }
  if (system.startsWith("You are a bookmark organizer")) {
    return JSON.stringify(
      Object.fromEntries(lines.map((m) => [m[1], folderFor(m[3]!)])),
    );
  }
  return "OK"; // e.g. the Settings "Test Connection" ping
}

/**
 * A local stand-in for the AI provider, the license server and the websites
 * that get health-checked, so E2E runs need no network or API key.
 *
 *  - POST /v1/chat/completions: answers categorization, notes, tags and
 *    single-bookmark prompts. github.com goes to "Development", the rest to "Reading".
 *  - GET /v1/models: a single fake model.
 *  - POST /v1/customer-portal/license-keys/validate: "granted" for VALID_LICENSE_KEY.
 *  - /site/ok -> 200, /site/missing -> 404, /site/redirect -> 301
 */
export async function startMockServer(port = MOCK_PORT): Promise<MockServer> {
  const requests: MockServer["requests"] = [];
  const licenseRequests: MockServer["licenseRequests"] = [];
  const state = {
    mode: "ok" as MockServer["mode"],
    delayMs: 4000,
    folderFor: ((url) => (url.includes("github.com") ? "Development" : "Reading")) as MockServer["folderFor"],
    noteFor: ((title) => `Note for ${title}`) as MockServer["noteFor"],
    tagsFor: (() => ["mock-tag"]) as MockServer["tagsFor"],
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");

    if (req.method === "GET" && url.pathname === "/v1/models") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ data: [{ id: "mock-model" }] }));
      return;
    }

    if (req.method === "POST" && url.pathname === "/v1/customer-portal/license-keys/validate") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const parsed = JSON.parse(body);
        licenseRequests.push(parsed);
        res.setHeader("Content-Type", "application/json");
        if (parsed.key === VALID_LICENSE_KEY) {
          res.end(JSON.stringify({ status: "granted" }));
        } else {
          res.statusCode = 404;
          res.end(JSON.stringify({ detail: "Not found" }));
        }
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/v1/chat/completions") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const parsed = JSON.parse(body);
        requests.push({ messages: parsed.messages });
        const reply = () => {
          if (state.mode === "http500") {
            res.statusCode = 500;
            res.end("mock provider exploded");
            return;
          }
          const content = state.mode === "garbage" ? "Sorry, I cannot help with that." : answer(parsed.messages, state);
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ choices: [{ message: { content } }] }));
        };
        if (state.mode === "slow") setTimeout(reply, state.delayMs);
        else reply();
      });
      return;
    }

    // Fake external sites (the screenshots map *.test onto this server). Looked up by host.
    const hostName = (req.headers.host ?? "").split(":")[0]!;
    if (hostName.endsWith(".test")) {
      const gone = /^(oldnews|geocities-fan|startup-that-died)\.test$/.test(hostName);
      const moved = /^(shortlink-moved)\.test$/.test(hostName);
      res.statusCode = gone ? 404 : moved ? 301 : 200;
      if (moved) res.setHeader("Location", "http://example.test/");
      res.end(gone ? "not found" : "ok");
      return;
    }

    if (url.pathname === "/site/ok") {
      res.statusCode = 200;
      res.end("ok");
    } else if (url.pathname === "/site/redirect") {
      res.statusCode = 301;
      res.setHeader("Location", "/site/ok");
      res.end();
    } else {
      res.statusCode = 404;
      res.end("not found");
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    baseUrl: `${origin}/v1`,
    origin,
    requests,
    licenseRequests,
    get mode() {
      return state.mode;
    },
    set mode(m) {
      state.mode = m;
    },
    get folderFor() {
      return state.folderFor;
    },
    set folderFor(fn) {
      state.folderFor = fn;
    },
    get noteFor() {
      return state.noteFor;
    },
    set noteFor(fn) {
      state.noteFor = fn;
    },
    get tagsFor() {
      return state.tagsFor;
    },
    set tagsFor(fn) {
      state.tagsFor = fn;
    },
    get delayMs() {
      return state.delayMs;
    },
    set delayMs(ms) {
      state.delayMs = ms;
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
