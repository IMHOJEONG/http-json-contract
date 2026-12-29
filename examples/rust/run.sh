#!/usr/bin/env bash
set -euo pipefail

example_dir="$(cd "$(dirname "$0")" && pwd)"
package_dir="$(cd "$example_dir/../.." && pwd)"
scratch="$(mktemp -d)"
scratch="$(cd "$scratch" && pwd -P)"
baseline_pid=""
candidate_pid=""

cleanup() {
  for pid in "$baseline_pid" "$candidate_pid"; do
    if [[ -n "$pid" ]]; then
      kill "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
    fi
  done
  rm -rf -- "$scratch"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

mkdir "$scratch/consumer"
printf '{"private":true,"type":"module"}\n' > "$scratch/consumer/package.json"
package="http-json-contract"
case "${CONTRACT_REGISTRY:-}" in
  ""|npm) registry="https://registry.npmjs.org" ;;
  github)
    package="@imhojeong/http-json-contract"
    registry="https://npm.pkg.github.com"
    ;;
  *) printf 'CONTRACT_REGISTRY must be npm or github\n' >&2; exit 1 ;;
esac

for source in "$example_dir"/consumer/*.ts; do
  sed "s|from \"http-json-contract\";|from \"$package\";|" "$source" \
    > "$scratch/consumer/${source##*/}"
done

manifest="$package_dir/package.json"
consumer_dependencies=(
  "legacy-hjc@npm:http-json-contract@0.1.7"
  "previous-hjc@npm:http-json-contract@0.1.9"
  "$(node -p '"zod@" + require(process.argv[1]).devDependencies.zod' "$manifest")"
  "$(node -p '"valibot@" + require(process.argv[1]).devDependencies.valibot' "$manifest")"
)
if [[ -n "${TYPESCRIPT_LEGACY_VERSION:-}" ]]; then
  consumer_dependencies+=("typescript-legacy@npm:typescript@$TYPESCRIPT_LEGACY_VERSION")
fi
if [[ -z "${CONTRACT_REGISTRY:-}" && -z "${CONTRACT_ARCHIVE:-}" ]]; then
  pnpm --dir "$package_dir" pack --out "$scratch/http-json-contract.tgz"
  pnpm --dir "$scratch/consumer" add --prefer-offline --ignore-scripts \
    "$scratch/http-json-contract.tgz" "${consumer_dependencies[@]}"
  if [[ -n "${TYPESCRIPT_COMPAT_VERSION:-}" ]]; then
    pnpm --dir "$scratch/consumer" add --save-dev --save-exact --ignore-scripts \
      "typescript@$TYPESCRIPT_COMPAT_VERSION"
  fi
else
  version="$(node -p 'require(process.argv[1]).version' "$manifest")"
  config="$scratch/user.npmrc"
  expected_registry="$registry"
  release_dependencies=("${CONTRACT_ARCHIVE:-$package@$version}" "${consumer_dependencies[@]}")
  if [[ -n "${TYPESCRIPT_COMPAT_VERSION:-}" ]]; then
    release_dependencies+=("typescript@$TYPESCRIPT_COMPAT_VERSION")
  fi
  : > "$config"
  if [[ -n "${CONTRACT_ARCHIVE:-}" ]]; then
    expected_registry=""
  elif [[ "$registry" == "https://npm.pkg.github.com" ]]; then
    printf '%s\n' '@imhojeong:registry=https://npm.pkg.github.com' \
      '//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}' > "$config"
  fi
  if [[ -n "$expected_registry" ]]; then
    node "$package_dir/scripts/wait-for-published-version.mjs" "$package" "$version" "$registry" "$config"
  fi
  npm --prefix "$scratch/consumer" install --userconfig "$config" \
    --registry=https://registry.npmjs.org --save-exact --ignore-scripts --no-audit --no-fund \
    "${release_dependencies[@]}"
  unset NODE_AUTH_TOKEN
  node --input-type=commonjs -e '
    const assert = require("node:assert/strict");
    const [lock, name, version, registry] = process.argv.slice(1);
    const installed = require(lock).packages["node_modules/" + name];
    assert.ok(installed, "Missing lockfile entry for " + name);
    assert.equal(installed.version, version);
    if (registry) assert.equal(new URL(installed.resolved).origin, registry);
    console.log("Verified installation of " + name + "@" + version);
  ' "$scratch/consumer/package-lock.json" "$package" "$version" "$expected_registry"
fi

printf 'Checking the installed declarations without DOM types on %s\n' "$(node --version)"
typecheck_args=(
  --ignoreConfig --noEmit --strict --skipLibCheck false --allowImportingTsExtensions
  --module NodeNext --target ES2022 --lib ES2022
  --typeRoots "$package_dir/node_modules/@types" --types node
  "$scratch/consumer/"*.ts
)

check_installed_types() {
  local version
  version="$(node "$1" --version)"
  node "$1" "${typecheck_args[@]}"
  printf 'Installed declarations passed with TypeScript %s\n' "${version#Version }"
}

check_installed_types "$package_dir/node_modules/typescript/bin/tsc"
if [[ -n "${TYPESCRIPT_COMPAT_VERSION:-}" ]]; then
  check_installed_types "$scratch/consumer/node_modules/typescript/bin/tsc"
fi
if [[ -n "${TYPESCRIPT_LEGACY_VERSION:-}" ]]; then
  # Use the compiler's Fetch declarations independently of newer Node and schema validator types.
  legacy_tsc="$scratch/consumer/node_modules/typescript-legacy/bin/tsc"
  node "$legacy_tsc" --noEmit --strict --skipLibCheck false --module NodeNext --target ES2022 \
    --lib ES2022,DOM --typeRoots "$scratch/no-ambient-types" "$scratch/consumer/upgrade-types.ts"
  printf 'Upgrade fixture passed with TypeScript %s (ES2022, DOM)\n' "$TYPESCRIPT_LEGACY_VERSION"
fi

cargo build --locked --manifest-path "$example_dir/Cargo.toml" --target-dir "$example_dir/target"

server="$example_dir/target/debug/json-contract-example"
if [[ "$OSTYPE" == msys* ]]; then
  server+=".exe"
fi
BIND_ADDR=127.0.0.1:0 PREFERENCES_VERSION=v1 "$server" > "$scratch/baseline.url" 2> "$scratch/baseline.err" &
baseline_pid=$!
BIND_ADDR=127.0.0.1:0 PREFERENCES_VERSION=v2 "$server" > "$scratch/candidate.url" 2> "$scratch/candidate.err" &
candidate_pid=$!

wait_for_server() {
  local name="$1" pid="$2" version="$3" i reason
  for ((i = 0; i < 100; i++)); do
    if [[ -s "$scratch/$name.url" ]] || ! kill -0 "$pid" 2>/dev/null; then
      break
    fi
    sleep 0.1
  done

  if [[ ! -s "$scratch/$name.url" ]]; then
    printf '%s did not report a listening URL.\n' "$version" >&2
    cat "$scratch/$name.err" >&2
    if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
      if kill -0 "$pid" 2>/dev/null; then
        reason="The server did not report a listening URL within 10 seconds."
      else
        reason="The server exited before reporting a listening URL."
      fi
      printf '\n### Rust server startup failed\n\n- **Server** %s\n- **Stage** Start and wait for the local server\n- **Reason** %s\n\nDeployment contract checks were not run. See the step log for startup details.\n\n' \
        "$version" "$reason" >> "$GITHUB_STEP_SUMMARY"
    fi
    return 1
  fi
}

wait_for_server baseline "$baseline_pid" "Rust v1"
wait_for_server candidate "$candidate_pid" "Rust v2"

export API_BASE_URL="$(< "$scratch/baseline.url")"
export CANDIDATE_API_BASE_URL="$(< "$scratch/candidate.url")"
printf 'Rust v1: %s\nRust v2: %s\n' "$API_BASE_URL" "$CANDIDATE_API_BASE_URL"

deployment_status=0
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  CONTRACT_SUMMARY_FILE="$GITHUB_STEP_SUMMARY" node --test \
    "$scratch/consumer/deployment-policy-example.ts" || deployment_status=$?
fi

if ! node --expose-gc --test "$scratch/consumer/"*.test.ts; then
  cat "$scratch/baseline.err" "$scratch/candidate.err" >&2
  exit 1
fi
exit "$deployment_status"
