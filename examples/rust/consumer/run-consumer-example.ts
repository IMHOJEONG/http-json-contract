import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export function runConsumerExample(file: URL, overrides: NodeJS.ProcessEnv = {}) {
  const env = { ...process.env, ...overrides };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(
    process.execPath,
    ["--test", "--test-reporter=tap", fileURLToPath(file)],
    { env, encoding: "utf8", timeout: 15_000 },
  );
  assert.ifError(run.error);
  return { status: run.status, log: run.stdout + run.stderr };
}
