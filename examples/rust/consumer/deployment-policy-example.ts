import assert from "node:assert/strict";
import { appendFile, writeFile } from "node:fs/promises";
import { test } from "node:test";
import {
  createContractReport,
  createJsonContractClient,
  runContractFlow,
  runContractMatrix,
  runContractScenario,
} from "http-json-contract";
import { deploymentConsumers, rustVersions, serverFirstPairs, serverRollbackPairs } from "./deployment-policy.ts";
import { formatDeploymentSummary } from "./deployment-summary.ts";

const baseUrl = process.env.API_BASE_URL;
const candidateUrl = process.env.CANDIDATE_API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
assert.ok(candidateUrl, "CANDIDATE_API_BASE_URL is required");
assert.notEqual(new URL(baseUrl).origin, new URL(candidateUrl).origin);

test("all required deployment combinations pass", async () => {
  const results = await runContractMatrix({
    servers: [
      { name: rustVersions[0], value: createJsonContractClient({ baseUrl }) },
      { name: rustVersions[1], value: createJsonContractClient({ baseUrl: candidateUrl }) },
    ],
    consumers: deploymentConsumers,
    async check({ server, consumer }) {
      await runContractFlow([
        {
          name: "Read preferences",
          run: () => runContractScenario({
            name: `${server.name} × ${consumer.name}`,
            client: server.value,
            request: { path: "/preferences", expectedStatus: 200 },
            body: "json",
            parse: consumer.value,
            assertResponse(preferences) {
              assert.equal(preferences.locale, "ko-KR");
              assert.equal(preferences.emailNotifications, false);
            },
          }),
        },
        {
          name: "Check document metadata",
          run: () => runContractScenario({
            name: "Document metadata",
            client: server.value,
            request: { method: "HEAD", path: "/documents", expectedStatus: 200 },
            body: "empty",
            expectedResponseHeaders: { etag: '"docs-v1"' },
          }),
        },
      ]);
    },
  });

  const requireRollback = process.env.REQUIRE_SERVER_ROLLBACK === "1";
  const required = requireRollback ? serverRollbackPairs : serverFirstPairs;
  const report = createContractReport(results, required, { requireNonEmptyPolicy: true });
  if (process.env.CONTRACT_SUMMARY_FILE) {
    await appendFile(process.env.CONTRACT_SUMMARY_FILE, formatDeploymentSummary(report, requireRollback), "utf8");
  }
  if (process.env.CONTRACT_REPORT_FILE) {
    await writeFile(process.env.CONTRACT_REPORT_FILE, JSON.stringify(report, null, 2) + "\n");
  }
  assert.equal(report.ok, true, JSON.stringify(report));
});
