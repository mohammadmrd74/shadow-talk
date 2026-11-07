#!/usr/bin/env bash
# Open Chrome with Shadow Talk loaded from this folder. The extension reloads
# automatically when you save a file. Close the browser (or Ctrl+C) to stop.
#
# Usage: scripts/dev.sh [youtube-url]
#
# Uses a separate, persistent Chrome profile so your main profile is untouched
# and the microphone permission is remembered between runs.
set -euo pipefail
cd "$(dirname "$0")/.."

START_URL="${1:-https://www.youtube.com}"
PROFILE_DIR="${SHADOW_TALK_PROFILE:-$HOME/.cache/shadow-talk-dev-profile}"
CHROME_BIN="${CHROME_BIN:-$(command -v google-chrome || command -v chromium || true)}"

if [ -z "$CHROME_BIN" ]; then
  echo "Chrome not found. Set CHROME_BIN=/path/to/chrome" >&2
  exit 1
fi

mkdir -p "$PROFILE_DIR"

# A Chrome already running on this profile makes the new one exit at once,
# which crashes web-ext with ECONNRESET. Close any leftover dev window first.
if pkill -f -- "--user-data-dir=$PROFILE_DIR( |$)"; then
  echo "Closing the previous dev Chrome window..."
  sleep 2
fi

exec npx --yes web-ext@10 run \
  --target chromium \
  --source-dir . \
  --chromium-binary "$CHROME_BIN" \
  --chromium-profile "$PROFILE_DIR" \
  --keep-profile-changes \
  --start-url "$START_URL"
