import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";
import { after, test } from "node:test";
import {
  createJsonContractClient,
  parseWithSchema,
  runContractScenario,
  type JsonContractScenario,
} from "http-json-contract";
import { z } from "zod";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");

const todoId = "auth-proxy-todo-id-fixture";
const query = new URLSearchParams({ trace: "auth-proxy-query-value-fixture" });
const servicePath = `/todos/${todoId}?${query}`;
const proxyPath = `/api${servicePath}`;
const simulateRegression = process.env.SIMULATE_PROXY_REGRESSION === "1";
const rejectAuthenticated = process.env.SIMULATE_AUTHENTICATED_REJECTION === "1";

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
    if ((result.status === 401 && !simulateRegression) || (result.ok && rejectAuthenticated)) {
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

const scenarios: JsonContractScenario[] = [
  {
    name: "Rust returns an empty 401 without authentication",
    client: service,
    request: { path: servicePath, expectedStatus: 401 },
    body: "empty",
    report: { pathTemplate: "/todos/:id" },
  },
  {
    name: "proxy returns JSON 200 with authentication",
    client: web,
    request: {
      path: proxyPath,
      expectedStatus: 200,
      headers: { authorization: "Bearer auth-contract-example-token" },
    },
    body: "json",
    parse: parseWithSchema(z.object({ id: z.literal(todoId), completed: z.literal(false) })),
    report: { pathTemplate: "/api/todos/:id" },
  },
  {
    name: "proxy returns JSON 401 without authentication",
    client: web,
    request: { path: proxyPath, expectedStatus: 401 },
    body: "json",
    parse: parseWithSchema(z.object({ error: z.literal("Unauthorized") })),
    report: { pathTemplate: "/api/todos/:id" },
  },
];

for (const scenario of scenarios) {
  test(scenario.name, () => runContractScenario(scenario));
}
