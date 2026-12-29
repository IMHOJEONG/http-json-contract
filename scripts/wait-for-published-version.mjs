import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const [name, version, registry, npmrc, wait = "120000", interval = "5000"] = process.argv.slice(2);
const waitMs = Number(wait);
const intervalMs = Number(interval);
const spec = `${name}@${version}`;

async function waitForVersion() {
  if (![waitMs, intervalMs].every((ms) => Number.isSafeInteger(ms) && ms > 0)) {
    throw new Error("Lookup timings must be positive integers in milliseconds");
  }

  const deadline = performance.now() + waitMs;
  let waiting = false;
  for (let remaining = waitMs; remaining > 0; remaining = deadline - performance.now()) {
    const requestMs = Math.ceil(Math.min(remaining, 10_000));
    // Use the caller's Bash to resolve npm on both Unix and Git Bash for Windows.
    const result = spawnSync("bash", [
      "-c", 'exec npm "$@"', "npm",
      // A cached 200 can list only the previous version. Override an inherited
      // prefer-offline for this lookup without changing npm install or user config.
      "view", spec, "version", "--json", "--prefer-offline=false", "--prefer-online",
      "--fetch-retries=0", "--no-update-notifier",
      "--fetch-timeout=" + requestMs, "--registry=" + registry, "--userconfig=" + npmrc,
    ], { encoding: "utf8", timeout: requestMs });
    if (result.error?.code === "ETIMEDOUT" && waiting && performance.now() >= deadline) {
      break;
    }

    let reply;
    try {
      reply = JSON.parse(result.stdout);
    } catch {
      throw new Error("Version lookup failed for " + spec + " (" + (result.error?.code ?? "invalid npm response") + ")");
    }
    if (result.status === 0) {
      if (reply !== version && !(Array.isArray(reply) && reply.length === 1 && reply[0] === version)) {
        throw new Error("npm did not return the exact requested version of " + spec);
      }
      console.log("Found published " + spec);
      return;
    }

    const code = reply?.error?.code;
    if (code !== "E404") {
      const label = typeof code === "string" && /^E[A-Z0-9_]+$/.test(code) ? code : "npm lookup error";
      throw new Error("Version lookup failed for " + spec + " (" + label + ")");
    }
    if (!waiting) console.log("Waiting for " + spec + " to appear in the registry (E404)");
    waiting = true;
    remaining = deadline - performance.now();
    if (remaining > 0) await delay(Math.min(intervalMs, remaining));
  }
  throw new Error("Timed out waiting for " + spec + " after " + waitMs + " ms (E404)");
}

try {
  await waitForVersion();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
