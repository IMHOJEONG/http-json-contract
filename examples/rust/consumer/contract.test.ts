import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient } from "http-json-contract";
import { documentContracts, preferenceContract } from "./contracts.ts";
import { parseDocuments } from "./documents.ts";
import { parsePreferences } from "./preferences.ts";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
const api = createJsonContractClient({ baseUrl });

test("preserves document IDs and distinguishes null from an omitted summary", async () => {
  const documents = await api.get("/documents", parseDocuments);
  for (const check of documentContracts(documents)) {
    for (const field of check.fields) {
      assert.equal(field.actual, field.expected, field.name);
    }
  }
});

async function expectOptOut(path: string) {
  const preferences = await api.get(path, parsePreferences);
  for (const field of preferenceContract(preferences).fields) {
    assert.equal(field.actual, field.expected, field.name);
  }
}

test("preserves an explicit notification opt-out", async () => {
  await expectOptOut("/preferences");
});

test("detects a field rename even though the response still parses", async () => {
  await assert.rejects(expectOptOut("/preferences?rename_field=true"), {
    code: "ERR_ASSERTION",
    message: /^emailNotifications\b/,
    expected: false,
    actual: true,
  });
});
