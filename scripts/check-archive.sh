#!/usr/bin/env bash
# Fails when a change touches archive/web, the retired website (archive/web/README.md).
# Usage: scripts/check-archive.sh <base-ref-or-sha>
# Override, only when Oliver asked for the website by name: ARCHIVE_WEB_OK=1
# (in CI: the PR label archive-web-ok).
set -euo pipefail
base="${1:?check-archive: no base commit given; usage: scripts/check-archive.sh <base>}"

# The base already has the archive: any change under it counts, deletes included.
# The base predates it: the retirement itself is moving files in, so allow that once.
if ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  echo "check-archive: base '$base' is not in this checkout; fetch full history and retry" >&2
  exit 2
fi
if ! git cat-file -e "$base:archive/web" 2>/dev/null; then
  echo "check-archive: base has no archive/web yet, nothing to protect"
  exit 0
fi
touched="$(git diff --name-only --no-renames "$base...HEAD" -- archive/web)"
[ -z "$touched" ] && { echo "check-archive: archive/web untouched"; exit 0; }
if [ "${ARCHIVE_WEB_OK:-}" = "1" ]; then
  echo "check-archive: archive/web changed, allowed by override"
  exit 0
fi
{
  echo "check-archive FAILED: this change touches the retired website in archive/web:"
  echo "$touched" | head -20
  echo "Frog is an iPhone app only; make the change in apps/mobile and revert these."
  echo "Only if Oliver asked for the website by name: label the PR archive-web-ok (locally ARCHIVE_WEB_OK=1)."
} >&2
exit 1
