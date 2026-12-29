import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Keys never include the source path, contract name or field label in clear text.
const digest = (...parts) => createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const lifetime = 24 * 60 * 60 * 1000;

export function comparisonStore({ stateDir, file, name }) {
  const path = stateDir && join(stateDir, digest(file, name) + ".json");
  const previous = new Map();
  if (path) {
    try {
      const saved = JSON.parse(readFileSync(path, "utf8"));
      if (saved.version === 1 && Array.isArray(saved.values)) {
        for (const entry of saved.values.slice(0, 32)) {
          if (typeof entry?.key === "string" && typeof entry.value === "boolean" &&
              Number.isSafeInteger(entry.time)) previous.set(entry.key, entry);
        }
      }
    } catch (error) {
      if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    }
  }

  return report => {
    const observation = report.observation;
    delete report.observation;
    const multiple = observation !== null && typeof observation === "object";
    const now = Date.now();
    const active = new Map();
    let updated = false;
    function compare(label, current) {
      const key = digest(multiple, label);
      const saved = previous.get(key);
      if (saved && (!path || (now >= saved.time && now - saved.time < lifetime))) active.set(key, saved);
      if (report.ok && typeof current === "boolean") {
        // Keep the existing JSON v1 meaning of lastPass on a successful iteration.
        if (!saved || saved.value !== current || now - saved.time >= lifetime / 2 || saved.time > now) {
          active.set(key, { key, value: current, time: now });
          updated = true;
        }
      }
      return { lastPass: active.get(key)?.value ?? null, current };
    }
    if (multiple) {
      report.comparisons = Object.fromEntries(Object.entries(observation).map(([key, value]) => [key, compare(key, value)]));
    } else report.comparison = compare("", observation ?? "unavailable");
    if (!updated) return;
    if (path) {
      mkdirSync(stateDir, { recursive: true, mode: 0o700 });
      const temp = path + "." + randomUUID();
      try {
        writeFileSync(temp, JSON.stringify({ version: 1, values: [...active.values()] }), { flag: "wx", mode: 0o600 });
        renameSync(temp, path);
      } finally { rmSync(temp, { force: true }); }
    }
    previous.clear();
    for (const [key, entry] of active) previous.set(key, entry);
  };
}
