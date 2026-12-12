#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
OUT_DIR="$REPO_ROOT/apps/desktop/public/wasm"
WASM_TARGET="wasm32-unknown-unknown"
WASM_NAME="vanguard_browser_wasm"
TARGET_WASM="$REPO_ROOT/target/$WASM_TARGET/release/$WASM_NAME.wasm"

cd "$REPO_ROOT"

for cmd in rustc cargo rustup wasm-bindgen; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "ERROR: Required tool '$cmd' is not installed or not in PATH." >&2
    exit 1
  fi
done

if ! rustup target list --installed | grep -qx "$WASM_TARGET"; then
  echo "ERROR: Rust target '$WASM_TARGET' is not installed. Run: rustup target add $WASM_TARGET" >&2
  exit 1
fi

echo "[vanguard-browser-wasm] Rust toolchain: $(rustc --version)"
echo "[vanguard-browser-wasm] Building Bevy WebGL2 engine for $WASM_TARGET..."

cargo build -p vanguard-browser-wasm --release --target "$WASM_TARGET"

if [[ ! -f "$TARGET_WASM" ]]; then
  echo "ERROR: Expected compiled WASM binary not found at $TARGET_WASM" >&2
  exit 1
fi

if [[ -f "$REPO_ROOT/Cargo.lock" ]]; then
  LOCK_VER=$(grep -A2 'name = "wasm-bindgen"' "$REPO_ROOT/Cargo.lock" | grep 'version =' | head -n1 | cut -d '"' -f2 || true)
  CLI_VER=$(wasm-bindgen --version | awk '{print $2}')
  if [[ -n "$LOCK_VER" && "$CLI_VER" != "$LOCK_VER" ]]; then
    echo "ERROR: wasm-bindgen-cli ($CLI_VER) does not match Cargo.lock wasm-bindgen ($LOCK_VER)." >&2
    echo "Install matching CLI: cargo install wasm-bindgen-cli --version $LOCK_VER --locked" >&2
    exit 1
  fi
  echo "[vanguard-browser-wasm] Verified wasm-bindgen version: $CLI_VER"
fi

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"

wasm-bindgen \
  --target web \
  --out-dir "$OUT_DIR" \
  --out-name "$WASM_NAME" \
  "$TARGET_WASM"

for required_file in \
  "$OUT_DIR/${WASM_NAME}.js" \
  "$OUT_DIR/${WASM_NAME}_bg.wasm" \
  "$OUT_DIR/${WASM_NAME}.d.ts"; do
  if [[ ! -s "$required_file" ]]; then
    echo "ERROR: Missing or empty wasm-bindgen output file: $required_file" >&2
    exit 1
  fi
done

# Validate WASM binary magic bytes (\0asm) and ensure JS is not HTML
WASM_MAGIC=$(od -An -tx1 -N4 "$OUT_DIR/${WASM_NAME}_bg.wasm" | tr -d ' \n')
if [[ "$WASM_MAGIC" != "0061736d" ]]; then
  echo "ERROR: Generated WASM file has invalid magic header '$WASM_MAGIC' (expected 0061736d)." >&2
  exit 1
fi

if head -c 32 "$OUT_DIR/${WASM_NAME}.js" | grep -qiE '^<!doctype|^<html'; then
  echo "ERROR: Generated JS loader unexpectedly starts with HTML." >&2
  exit 1
fi

echo "[vanguard-browser-wasm] Verified output directory: $OUT_DIR"
ls -lh "$OUT_DIR"
