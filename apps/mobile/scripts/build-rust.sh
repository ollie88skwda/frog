#!/usr/bin/env bash
# Builds crates/frog-core for iOS device + simulator (arm64), regenerates the
# uniffi Swift bindings and the xcframework the FrogCore Expo module vendors.
# Usage: bash apps/mobile/scripts/build-rust.sh   (needs rustup targets aarch64-apple-ios{,-sim})
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
CRATE="$ROOT/crates/frog-core"
MOD="$ROOT/apps/mobile/modules/frog-core/ios"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$ROOT/target}"
cd "$ROOT"
cargo build --release -p frog-core --lib --target aarch64-apple-ios-sim
cargo build --release -p frog-core --lib --target aarch64-apple-ios
GEN="$(mktemp -d)"
cargo run -q -p uniffi-bindgen -- generate --library "$CARGO_TARGET_DIR/aarch64-apple-ios-sim/release/libfrog_core.a" --language swift --out-dir "$GEN"
cp "$GEN/frog_core.swift" "$MOD/frog_core.swift"
mkdir -p "$MOD/include" "$GEN/hdr"
cp "$GEN/frog_coreFFI.h" "$MOD/include/"
{ echo 'module frog_coreFFI {'; echo '    header "frog_coreFFI.h"'; echo '    export *'; echo '}'; } > "$MOD/include/module.modulemap"
cp "$GEN/frog_coreFFI.h" "$GEN/hdr/"   # header only: the modulemap lives in include/ (two would clash)
rm -rf "$MOD/FrogCoreRust.xcframework"
xcodebuild -create-xcframework \
  -library "$CARGO_TARGET_DIR/aarch64-apple-ios-sim/release/libfrog_core.a" -headers "$GEN/hdr" \
  -library "$CARGO_TARGET_DIR/aarch64-apple-ios/release/libfrog_core.a" -headers "$GEN/hdr" \
  -output "$MOD/FrogCoreRust.xcframework"
echo "ok: $MOD/FrogCoreRust.xcframework"
