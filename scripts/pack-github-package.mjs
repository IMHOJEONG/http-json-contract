import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const output = process.argv[2];
const expectedVersion = process.env.EXPECTED_VERSION;
if (!output || !expectedVersion) {
  throw new Error("Expected a staging directory and EXPECTED_VERSION");
}

const root = fileURLToPath(new URL("..", import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
if (manifest.version !== expectedVersion) {
  throw new Error("The requested version does not match package.json");
}

mkdirSync(output);
cpSync(join(root, "bin"), join(output, "bin"), { recursive: true });
cpSync(join(root, "dist"), join(output, "dist"), { recursive: true });
cpSync(join(root, "README.md"), join(output, "README.md"));
cpSync(join(root, "LICENSE"), join(output, "LICENSE"));
writeFileSync(
  join(output, "package.json"),
  JSON.stringify(
    {
      ...manifest,
      name: "@imhojeong/http-json-contract",
      publishConfig: { registry: "https://npm.pkg.github.com" },
    },
    null,
    2,
  ) + "\n",
);
