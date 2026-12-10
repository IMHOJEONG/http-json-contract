import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";
import { after, test } from "node:test";
import { createJsonContractClient, formatContractFailure, parseWithSchema } from "http-json-contract";
import { z } from "zod";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");

const todoId = "auth-proxy-todo-id-fixture";
const query = new URLSearchParams({ trace: "auth-proxy-query-value-fixture" });
const servicePath = `/todos/${todoId}?${query}`;
const proxyPath = `/api${servicePath}`;
const simulateRegression = process.env.SIMULATE_PROXY_REGRESSION === "1";

function sendJson(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

const proxy = createServer(async (request, response) => {
  try {
    const incoming = new URL(request.url ?? "/", baseUrl);
    if (request.method !== "GET" || !incoming.pathname.startsWith("/api/todos/")) {
      response.writeHead(404).end();
      return;
    }

    const upstream = new URL(baseUrl);
    upstream.pathname = incoming.pathname.slice("/api".length);
    upstream.search = incoming.search;
    const authorization = request.headers.authorization;
    const result = await fetch(upstream, {
      headers: authorization === undefined ? undefined : { authorization },
      redirect: "manual",
      signal: AbortSignal.timeout(5_000),
    });
    if (result.status === 401 && !simulateRegression) {
      sendJson(response, 401, { error: "Unauthorized" });
      return;
    }

    // The regression attempts to parse the empty 401 body before handling its status.
    sendJson(response, result.status, await result.json());
  } catch {
    sendJson(response, 500, { error: "Internal server error" });
  }
});

proxy.listen(0, "127.0.0.1");
await once(proxy, "listening");
after(() => new Promise<void>((resolve, reject) => {
  proxy.close((error) => error ? reject(error) : resolve());
}));
const address = proxy.address();
assert.ok(address && typeof address !== "string");

const service = createJsonContractClient({ baseUrl });
const web = createJsonContractClient({ baseUrl: `http://127.0.0.1:${address.port}` });

function contractTest(name: string, pathTemplate: string, check: () => Promise<unknown>) {
  test(name, async () => {
    try {
      await check();
    } catch (error) {
      throw new Error(JSON.stringify(formatContractFailure(name, error, { pathTemplate })));
    }
  });
}

contractTest("Rust returns an empty 401 without authentication", "/todos/:id", () =>
  service.requestWithoutBody({ path: servicePath, expectedStatus: 401 }),
);

contractTest("proxy returns JSON 200 with authentication", "/api/todos/:id", () =>
  web.request({
    path: proxyPath,
    headers: { authorization: "Bearer auth-contract-example-token" },
  }, parseWithSchema(z.object({ id: z.literal(todoId), completed: z.literal(false) }))),
);

contractTest("proxy returns JSON 401 without authentication", "/api/todos/:id", () =>
  web.request({ path: proxyPath, expectedStatus: 401 },
    parseWithSchema(z.object({ error: z.literal("Unauthorized") }))),
);
