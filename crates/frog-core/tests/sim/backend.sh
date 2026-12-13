#!/usr/bin/env bash
# Throwaway LOCAL Convex backend running this checkout's convex/ with TEST_JWKS.
# Usage: backend.sh up|down|env      Never targets cloud or prod (127.0.0.1 only).
# State: $SIM_DIR (default /tmp/frog-sim-be). Port: $SIM_PORT (default 3910, site 3911).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SIM_DIR="${SIM_DIR:-/tmp/frog-sim-be}"; PORT="${SIM_PORT:-3910}"; SITE=$((PORT+1))
BIN="${CONVEX_BACKEND_BIN:-$(ls -d "$HOME"/.cache/convex/binaries/*/convex-local-backend | tail -1)}"
NAME=frog-sim; SECRET="$(printf '%064d' 13)"
KEY_PATH="${FROG_TEST_KEY:-$SIM_DIR/key.json}"
export FROG_TEST_KEY="$KEY_PATH"
cmd="${1:-up}"
adminkey() { "$BIN" keygen admin-key --instance-name "$NAME" --instance-secret "$SECRET"; }
case "$cmd" in
  up)
    mkdir -p "$SIM_DIR/storage"
    if ! curl -fs "http://127.0.0.1:$PORT/version" >/dev/null 2>&1; then
      ( cd "$SIM_DIR" && perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' "$BIN" "$SIM_DIR/db.sqlite3" --interface 127.0.0.1 --port "$PORT" --site-proxy-port "$SITE" \
          --instance-name "$NAME" --instance-secret "$SECRET" --local-storage "$SIM_DIR/storage" --disable-beacon \
          >"$SIM_DIR/be.log" 2>&1 </dev/null & echo $! >"$SIM_DIR/pid" )
      for _ in $(seq 1 50); do curl -fs "http://127.0.0.1:$PORT/version" >/dev/null 2>&1 && break; sleep 0.3; done
    fi
    export CONVEX_URL="http://127.0.0.1:$PORT" CONVEX_ADMIN_KEY="$(adminkey)"
    export CONVEX_SELF_HOSTED_URL="$CONVEX_URL" CONVEX_SELF_HOSTED_ADMIN_KEY="$CONVEX_ADMIN_KEY"
    # sets TEST_JWKS (local-only guard inside), pushes convex/ functions, seeds global rows
    ( cd "$ROOT" && bun scripts/convex-test-env.ts ) >"$SIM_DIR/prepare.log" 2>&1 || { tail -20 "$SIM_DIR/prepare.log"; exit 1; }
    echo "backend up: $CONVEX_URL (key $KEY_PATH)"
    ;;
  env)
    echo "export CONVEX_URL='http://127.0.0.1:$PORT' CONVEX_ADMIN_KEY='$(adminkey)' FROG_TEST_KEY='$KEY_PATH'"
    ;;
  down)
    [ -f "$SIM_DIR/pid" ] && kill "$(cat "$SIM_DIR/pid")" 2>/dev/null || true
    rm -f "$SIM_DIR/pid"; echo "backend down (data kept in $SIM_DIR; rm -rf to reset)"
    ;;
esac
