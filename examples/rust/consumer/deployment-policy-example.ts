import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient, formatContractFailure, runContractMatrix } from "http-json-contract";
import { parsePreferences, parsePreferencesV2 } from "./preferences.ts";

const baseUrl = process.env.API_BASE_URL;
const candidateUrl = process.env.CANDIDATE_API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
assert.ok(candidateUrl, "CANDIDATE_API_BASE_URL is required");
assert.notEqual(new URL(baseUrl).origin, new URL(candidateUrl).origin);

test("all required deployment combinations pass", async () => {
  const results = await runContractMatrix({
    servers: [
      { name: "Rust v1", value: createJsonContractClient({ baseUrl }) },
      { name: "Rust v2", value: createJsonContractClient({ baseUrl: candidateUrl }) },
    ],
    consumers: [
      { name: "TypeScript v1", value: parsePreferences },
      { name: "TypeScript v2", value: parsePreferencesV2 },
    ],
    async check({ server, consumer }) {
      const preferences = await server.value.get("/preferences", consumer.value);
      assert.equal(preferences.locale, "ko-KR");
      assert.equal(preferences.emailNotifications, false);
    },
  });

  const required: [server: string, consumer: string][] = [
    ["Rust v1", "TypeScript v1"],
    ["Rust v2", "TypeScript v1"],
    ["Rust v2", "TypeScript v2"],
  ];
  if (process.env.REQUIRE_SERVER_ROLLBACK === "1") {
    required.push(["Rust v1", "TypeScript v2"]);
  }

  const failures: string[] = [];
  for (const [server, consumer] of required) {
    const name = `GET /preferences (${server} × ${consumer})`;
    const result = results.find((item) => item.server === server && item.consumer === consumer);
    assert.ok(result, `Missing result for ${name}`);
    if (!result.ok) failures.push(JSON.stringify(formatContractFailure(name, result.error)));
  }
  if (failures.length > 0) throw new Error(failures.join("\n"));
});
