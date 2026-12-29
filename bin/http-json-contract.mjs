#!/usr/bin/env node
import { parseArgs } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { Worker } from "node:worker_threads";
import { coverageText, failedNames, githubSummary, replay } from "./report.mjs";
import { comparisonStore } from "./comparison.mjs";
import { resolve } from "node:path";

const usage = "http-json-contract <run|watch|list> [--file contract.mjs] [--name NAME] [--format text|json] [--interval MS] [--timeout MS] [--shell posix|powershell]\n" +
  "  run [--validate|--preflight] [--read-only] [--details] [--fail-fast] [--only-failed REPORT.json] [--summary github]\n" +
  "  watch --name NAME [--compare-last-pass [--state-dir DIR]] [--details]";

function options() {
  const { values, positionals, tokens } = parseArgs({
    allowPositionals: true,
    tokens: true,
    options: {
      file: { type: "string", default: "contract.mjs" },
      name: { type: "string" },
      format: { type: "string", default: "text" },
      interval: { type: "string" },
      timeout: { type: "string" },
      shell: { type: "string", default: process.platform === "win32" ? "powershell" : "posix" },
      summary: { type: "string" },
      "read-only": { type: "boolean" },
      "state-dir": { type: "string" },
      preflight: { type: "boolean" },
      details: { type: "boolean" },
      validate: { type: "boolean" },
      "only-failed": { type: "string" },
      "compare-last-pass": { type: "boolean" },
      "fail-fast": { type: "boolean" },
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
  const timeout = values.timeout === undefined ? undefined : Number(values.timeout);
  const compare = values["compare-last-pass"];
  const readOnly = values["read-only"];
  const stateDir = values["state-dir"];
  const only = values["only-failed"];
  const failFast = values["fail-fast"];
  if ((timeout !== undefined && (!Number.isInteger(timeout) || timeout < 1 || timeout > 2147483647)) ||
      !["posix", "powershell"].includes(values.shell) ||
      (stateDir !== undefined && (!compare || !stateDir.trim())) ||
      (values.details && (command === "list" || values.validate)) ||
      (values.preflight && values.validate) ||
      (compare && (command !== "watch" || !values.name)) ||
      (only !== undefined && (!only.trim() || values.name !== undefined)) ||
      (values.summary !== undefined && (values.summary !== "github" || !process.env.GITHUB_STEP_SUMMARY)) ||
      (command !== "run" && (values.validate || readOnly || values.preflight || only || failFast || values.summary)) ||
      (values.validate && (failFast || values.summary)) ||
      positionals.length !== 1 || !["run", "watch", "list"].includes(command) ||
      !["text", "json"].includes(values.format) || !values.file.trim() ||
      (values.name !== undefined && (!values.name.trim() || command === "list")) ||
      (values.interval !== undefined && command !== "watch") ||
      !Number.isInteger(interval) || interval < 100 || interval > 2147483647) {
    throw new Error();
  }
  return { command, readOnly, stateDir, preflight: values.preflight, details: values.details, interval, timeout, compare, failFast, validate: values.validate, source: values.file,
    shell: values.shell, summary: values.summary, failed: only ? failedNames(only) : undefined,
    name: values.name, file: resolve(values.file), format: values.format };
}

// Reload the entire import graph, including changed parsers. Keep fixture logs out of CLI output.
async function execute(settings) {
  const worker = new Worker(new URL("./execute.mjs", import.meta.url), {
    workerData: settings, stdout: true, stderr: true,
  });
  worker.stdout.resume();
  worker.stderr.resume();
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      if (settings.timeout) {
        timer = setTimeout(() => resolve({ version: 1, ok: false, error: "EXECUTION_TIMEOUT" }), settings.timeout);
      }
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
    clearTimeout(timer);
    await worker.terminate();
  }
}

function print(report, format, settings) {
  if (format === "json") return console.log(JSON.stringify(report));
  if (report.error) return console.error(report.error);
  if (report.names) return report.names.forEach(name => console.log(name));
  if (report.coverage) console.log(coverageText(report.coverage));
  for (const [key, { lastPass, current }] of Object.entries(report.comparisons ?? {})) {
    console.log("  " + key + " · last pass " + (lastPass ?? "none") + ", current " + current);
  }
  if (report.comparison) {
    const { lastPass, current } = report.comparison;
    console.log("  last pass " + (lastPass ?? "none") + ", current " + current);
  }
  for (const { name, status, failure, issues, truncated } of report.results) {
    console.log(`${status} · ${name}${failure ? " · " + failure.code : ""}`);
    if (!failure) continue;
    if (status === "failed") {
      const command = replay(settings, name);
      if (command) console.log("  " + command);
    }
    for (const issue of issues ?? []) {
      const detail = issue.duplicateOf !== undefined ? "first index " + issue.duplicateOf :
        issue.expected !== undefined ? `expected ${issue.expected}, received ${issue.actual}` : "";
      console.log("  " + [issue.path, issue.code, detail].filter(Boolean).join(" · "));
    }
    if (truncated) console.log("  Diagnostic limit reached. Some checks or issues were omitted.");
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
  let previous, compare;
  try {
    if (settings.compare) compare = comparisonStore(settings);
  } catch {
    print({ version: 1, ok: false, error: "STATE_READ_FAILED" }, settings.format);
    process.exitCode = 2;
    return;
  }
  for (;;) {
    const report = await execute(settings).catch(() => ({ version: 1, ok: false, error: "CONFIG_LOAD_FAILED" }));
    if (settings.summary) {
      try { githubSummary(report, settings); }
      catch {
        print({ version: 1, ok: false, error: "SUMMARY_WRITE_FAILED" }, settings.format);
        process.exitCode = 2;
        return;
      }
    }
    if (compare && report.results) {
      try { compare(report); }
      catch {
        print({ version: 1, ok: false, error: "STATE_WRITE_FAILED" }, settings.format);
        process.exitCode = 2;
        return;
      }
    }
    const current = JSON.stringify(report);
    if (current !== previous) print(report, settings.format, settings);
    // An editor may save a temporarily incomplete file while a valid watch is running.
    const configurationError = report.error && !["EXECUTION_TIMEOUT", "EXECUTION_INCOMPLETE", "UNHANDLED_REJECTION"].includes(report.error);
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
