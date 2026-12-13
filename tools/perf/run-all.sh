#!/usr/bin/env bash
# WP13 independent test run. Usage: tools/perf/run-all.sh [--udid UDID] [--no-backend]
# Runs sim (local Convex + TEST_JWKS), e2e (Maestro, pending when ids missing), perf. Writes /tmp/wp13-report/*.json.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; OUT="${WP13_OUT:-/tmp/wp13-report}"; mkdir -p "$OUT"
UDID=""; NOBE=0
while [ $# -gt 0 ]; do case "$1" in --udid) UDID="$2"; shift 2;; --no-backend) NOBE=1; shift;; *) shift;; esac; done
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-/tmp/fm-frog-wp13-tests-target}"
SIM="$ROOT/crates/frog-core/tests/sim"; rc=0
if [ "$NOBE" = 0 ]; then "$SIM/backend.sh" up || { echo "backend failed"; exit 2; }; fi
eval "$("$SIM/backend.sh" env)"
( cd "$ROOT" && bun apps/mobile/e2e/lib/audit-test.ts >/dev/null ) || { echo "audit self-test FAILED"; rc=1; }
( cd "$ROOT" && bun crates/frog-core/tests/sim/run.ts --json "$OUT/sim.json" ) || rc=1
( cd "$ROOT" && bun apps/mobile/e2e/run.ts ${UDID:+--udid "$UDID"} --json "$OUT/e2e.json" ) || rc=1
( cd "$ROOT" && bun tools/perf/run.ts ${UDID:+--udid "$UDID"} --out "$OUT/perf.json" ) || rc=1
echo "reports: $OUT/{sim,e2e,perf}.json (exit $rc: nonzero = at least one FAIL; pending is not failure)"
[ "${WP13_KEEP_BACKEND:-0}" = 1 ] || true
exit $rc
