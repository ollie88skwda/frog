#!/usr/bin/env bash
# Builds the engine staticlib (device + sim), regenerates uniffi Swift bindings, rebuilds the xcframework.
# Usage: bash modules/frog-core/scripts/build-bridge.sh [stub|real]   (default real = crates/frog-core)
# stub = rust-stub/ (WP5b stand-in until WP1/WP3 export the FFI.md surface from crates/frog-core).
set -euo pipefail
export PATH="$HOME/.cargo/bin:$PATH"
MODE="${1:-real}"
MOD="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="$(cd "$MOD/../../../.." && pwd)"
if [ "$MODE" = stub ]; then MANIFEST="$MOD/rust-stub/Cargo.toml"; else MANIFEST="$ROOT/crates/frog-core/Cargo.toml"; fi
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$ROOT/target}"
IOS="$MOD/ios"
for t in aarch64-apple-ios-sim aarch64-apple-ios; do cargo build --release --lib --manifest-path "$MANIFEST" --target $t; done
GEN="$(mktemp -d)"
cargo run -q --manifest-path "$ROOT/Cargo.toml" -p uniffi-bindgen -- generate --library "$CARGO_TARGET_DIR/aarch64-apple-ios-sim/release/libfrog_core.a" --language swift --out-dir "$GEN"
cp "$GEN/frog_core.swift" "$IOS/frog_core.swift"
mkdir -p "$IOS/include" "$GEN/hdr"
cp "$GEN/frog_coreFFI.h" "$IOS/include/"
{ echo 'module frog_coreFFI {'; echo '    header "frog_coreFFI.h"'; echo '    export *'; echo '}'; } > "$IOS/include/module.modulemap"
cp "$GEN/frog_coreFFI.h" "$GEN/hdr/"
rm -rf "$IOS/FrogCoreRust.xcframework"
xcodebuild -create-xcframework \
  -library "$CARGO_TARGET_DIR/aarch64-apple-ios-sim/release/libfrog_core.a" -headers "$GEN/hdr" \
  -library "$CARGO_TARGET_DIR/aarch64-apple-ios/release/libfrog_core.a" -headers "$GEN/hdr" \
  -output "$IOS/FrogCoreRust.xcframework"
echo "ok ($MODE): $IOS/FrogCoreRust.xcframework"
