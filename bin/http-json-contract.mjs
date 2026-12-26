#!/usr/bin/env node
import { parseArgs } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { Worker } from "node:worker_threads";
import { resolve } from "node:path";

const usage = "http-json-contract <run|watch|list> [--file contract.mjs] [--name NAME] [--format text|json] [--interval MS]";

function options() {
  const { values, positionals, tokens } = parseArgs({
    allowPositionals: true,
    tokens: true,
    options: {
      file: { type: "string", default: "contract.mjs" },
      name: { type: "string" },
      format: { type: "string", default: "text" },
      interval: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  const seen = new Set();
  for (const token of tokens) {
    if (token.kind !== "option") continue;
    if (seen.has(token.name)) throw new Error();
    seen.add(token.name);
  }
  if (values.help) return { help: true };
  const [command] = positionals;
  const interval = Number(values.interval ?? 1000);
  if (positionals.length !== 1 || !["run", "watch", "list"].includes(command) ||
      !["text", "json"].includes(values.format) || !values.file.trim() ||
      (values.name !== undefined && (!values.name.trim() || command === "list")) ||
      (values.interval !== undefined && command !== "watch") ||
      !Number.isInteger(interval) || interval < 100 || interval > 2147483647) {
    throw new Error();
  }
  return { command, interval, name: values.name, file: resolve(values.file), format: values.format };
}

// Reload the entire import graph, including changed parsers. Keep fixture logs out of CLI output.
async function execute(settings) {
  const worker = new Worker(new URL("./execute.mjs", import.meta.url), {
    workerData: settings, stdout: true, stderr: true,
  });
  worker.stdout.resume();
  worker.stderr.resume();
  try {
    return await new Promise((resolve, reject) => {
      let started = false;
      function interrupted() {
        if (started) resolve({ version: 1, ok: false, error: "EXECUTION_INCOMPLETE" });
        else reject(new Error());
      }
      worker.on("message", (message) => {
        if (message?.type === "executing") started = true;
        else resolve(message);
      });
      worker.once("error", interrupted);
      worker.once("exit", interrupted);
    });
  } finally {
    await worker.terminate();
  }
}

function print(report, format) {
  if (format === "json") return console.log(JSON.stringify(report));
  if (report.error) return console.error(report.error);
  if (report.names) return report.names.forEach(name => console.log(name));
  for (const { name, status, failure } of report.results) {
    console.log(`${status} · ${name}${failure ? " · " + failure.code : ""}`);
    if (!failure) continue;
    if (failure.code === "UNEXPECTED_STATUS") {
      console.log(`  expected HTTP ${failure.expectedStatus}, received ${failure.status}`);
    }
    if (failure.phase === "assertion") {
      const checks = [...(failure.assertionFailures ?? [])];
      if (failure.code !== "RESPONSE_ASSERTION_FAILED" || !checks.length) checks.push(failure);
      for (const { assertionName, diagnostic } of checks) {
        const fields = [assertionName, diagnostic?.path, diagnostic?.code];
        if (diagnostic) fields.push(`expected ${diagnostic.expected}, received ${diagnostic.actual}`);
        if (fields.some(Boolean)) console.log("  " + fields.filter(Boolean).join(" · "));
      }
    }
  }
}

async function main() {
  let settings;
  try {
    settings = options();
  } catch {
    if (process.argv.some((arg, i, args) => arg === "--format=json" || (arg === "--format" && args[i + 1] === "json"))) {
      print({ version: 1, ok: false, error: "INVALID_ARGUMENTS" }, "json");
    } else console.error(usage);
    process.exitCode = 2;
    return;
  }
  if (settings.help) return console.log(usage);
  let previous;
  for (;;) {
    const report = await execute(settings).catch(() => ({ version: 1, ok: false, error: "CONFIG_LOAD_FAILED" }));
    const current = JSON.stringify(report);
    if (current !== previous) print(report, settings.format);
    // An editor may save a temporarily incomplete file while a valid watch is running.
    const configurationError = report.error && !["EXECUTION_INCOMPLETE", "UNHANDLED_REJECTION"].includes(report.error);
    const retryEdit = previous !== undefined && report.error === "CONFIG_LOAD_FAILED";
    previous = current;
    if (settings.command !== "watch" || (configurationError && !retryEdit)) {
      process.exitCode = configurationError ? 2 : report.ok ? 0 : 1;
      return;
    }
    await delay(settings.interval);
  }
}

await main();
