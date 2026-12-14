#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$ROOT/tools/.ct_validate"
clang -O1 -fobjc-arc -framework Foundation -framework CoreText "$ROOT/tools/ct_validate.m" -o "$BIN"
if [ $# -eq 0 ]; then
  echo "usage: tools/run-ct-validate.sh <font.ttf> [...]"
  exit 2
fi
for f in "$@"; do
  echo "=== $f"
  "$BIN" "$f"
done
