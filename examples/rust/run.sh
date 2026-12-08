#!/usr/bin/env bash
set -euo pipefail

example_dir="$(cd "$(dirname "$0")" && pwd)"
package_dir="$(cd "$example_dir/../.." && pwd)"
scratch="$(mktemp -d)"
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
cp "$example_dir"/consumer/*.ts "$scratch/consumer/"
pnpm --dir "$package_dir" pack --out "$scratch/http-json-contract.tgz"
pnpm --dir "$scratch/consumer" add --offline --ignore-scripts "$scratch/http-json-contract.tgz"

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
  pnpm --dir "$scratch/consumer" add --save-dev --save-exact --ignore-scripts \
    "typescript@$TYPESCRIPT_COMPAT_VERSION"
  check_installed_types "$scratch/consumer/node_modules/typescript/bin/tsc"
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
  local name="$1" pid="$2" i
  for ((i = 0; i < 100; i++)); do
    if [[ -s "$scratch/$name.url" ]] || ! kill -0 "$pid" 2>/dev/null; then
      break
    fi
    sleep 0.1
  done

  if [[ ! -s "$scratch/$name.url" ]]; then
    printf 'Rust %s server did not report a listening URL.\n' "$name" >&2
    cat "$scratch/$name.err" >&2
    return 1
  fi
}

wait_for_server baseline "$baseline_pid"
wait_for_server candidate "$candidate_pid"

export API_BASE_URL="$(< "$scratch/baseline.url")"
export CANDIDATE_API_BASE_URL="$(< "$scratch/candidate.url")"
printf 'Rust v1: %s\nRust v2: %s\n' "$API_BASE_URL" "$CANDIDATE_API_BASE_URL"
if ! node --expose-gc --test "$scratch/consumer/"*.test.ts; then
  cat "$scratch/baseline.err" "$scratch/candidate.err" >&2
  exit 1
fi
