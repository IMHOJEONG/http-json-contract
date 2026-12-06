#!/usr/bin/env bash
set -euo pipefail

example_dir="$(cd "$(dirname "$0")" && pwd)"
package_dir="$(cd "$example_dir/../.." && pwd)"
scratch="$(mktemp -d)"
server_pid=""

cleanup() {
  if [[ -n "$server_pid" ]]; then
    kill "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
  fi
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

cargo build --locked --manifest-path "$example_dir/Cargo.toml" --target-dir "$example_dir/target"
"$example_dir/target/debug/json-contract-example" > "$scratch/server.url" 2> "$scratch/server.err" &
server_pid=$!

for ((i = 0; i < 100; i++)); do
  if [[ -s "$scratch/server.url" ]] || ! kill -0 "$server_pid" 2>/dev/null; then
    break
  fi
  sleep 0.1
done

if [[ ! -s "$scratch/server.url" ]]; then
  printf 'Rust server did not report a listening URL.\n' >&2
  cat "$scratch/server.err" >&2
  exit 1
fi

if ! API_BASE_URL="$(< "$scratch/server.url")" node --test "$scratch/consumer/contract.test.ts"; then
  cat "$scratch/server.err" >&2
  exit 1
fi
