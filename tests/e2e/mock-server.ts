import http from "node:http";
import type { AddressInfo } from "node:net";

export interface MockServer {
  /** Base URL to use as the provider's baseUrl, e.g. http://127.0.0.1:1234/v1 */
  baseUrl: string;
  /** Origin for fake bookmarked sites, e.g. http://127.0.0.1:1234 */
  origin: string;
  /** Prompts the "AI" received, for assertions */
  requests: { messages: { role: string; content: string }[] }[];
  /**
   * How chat completions behave. Change it mid-test to simulate a provider that
   * fails and then recovers. "http500" returns an API error; "garbage" returns
   * a 200 whose content is not JSON.
   */
  mode: "ok" | "http500" | "garbage";
  close(): Promise<void>;
}

/**
 * A local stand-in for both an OpenAI-compatible provider and the websites
 * that get health-checked, so E2E runs need no network or API key.
 *
 *  - POST /v1/chat/completions: categorizes by URL host. github.com goes to
 *    "Development", everything else to "Reading".
 *  - GET /v1/models: a single fake model.
 *  - /site/ok -> 200, /site/missing -> 404, /site/redirect -> 301
 */
export async function startMockServer(): Promise<MockServer> {
  const requests: MockServer["requests"] = [];
  const state = { mode: "ok" as MockServer["mode"] };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");

    if (req.method === "GET" && url.pathname === "/v1/models") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ data: [{ id: "mock-model" }] }));
      return;
    }

    if (req.method === "POST" && url.pathname === "/v1/chat/completions") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const parsed = JSON.parse(body);
        requests.push({ messages: parsed.messages });
        if (state.mode === "http500") {
          res.statusCode = 500;
          res.end("mock provider exploded");
          return;
        }
        if (state.mode === "garbage") {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ choices: [{ message: { content: "Sorry, I cannot help with that." } }] }));
          return;
        }
        const user = parsed.messages[parsed.messages.length - 1].content as string;
        // Prompt lines look like:   - [123] "Title" → https://host/path
        const mapping: Record<string, string> = {};
        for (const m of user.matchAll(/\[(\w+)\] "[^"]*" → (\S+)/g)) {
          mapping[m[1]!] = m[2]!.includes("github.com") ? "Development" : "Reading";
        }
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(mapping) } }] }));
      });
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

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${port}`;

  return {
    baseUrl: `${origin}/v1`,
    origin,
    requests,
    get mode() {
      return state.mode;
    },
    set mode(m) {
      state.mode = m;
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
