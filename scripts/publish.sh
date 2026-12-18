#!/usr/bin/env bash
# Bump the version, build the store zip and publish it to the Chrome Web Store.
#
# Usage: scripts/publish.sh [patch|minor|major|none] [--zip-only]
#   patch (default)  1.0.2 -> 1.0.3
#   none             keep the current version (e.g. to retry a failed upload)
#   --zip-only       only build dist/shadow-talk-<version>.zip, don't upload
#                    (keeps the current version unless a bump is given)
#
# Store credentials are read from .env.publish (see .env.publish.example).
# After a successful upload the version bump is committed and tagged.
set -euo pipefail
cd "$(dirname "$0")/.."

BUMP=""
ZIP_ONLY=0
for arg in "$@"; do
  case "$arg" in
    patch|minor|major|none) BUMP="$arg" ;;
    --zip-only) ZIP_ONLY=1 ;;
    *) echo "Unknown argument: $arg" >&2; exit 1 ;;
  esac
done
if [ -z "$BUMP" ]; then
  if [ "$ZIP_ONLY" = 1 ]; then BUMP="none"; else BUMP="patch"; fi
fi

SHIPPED=(manifest.json background.js content popup styles icons welcome local)

if [ "$ZIP_ONLY" = 0 ]; then
  if [ ! -f .env.publish ]; then
    echo "Missing .env.publish — copy .env.publish.example and fill it in." >&2
    exit 1
  fi
  set -a; source .env.publish; set +a

  if [ -n "$(git status --porcelain -- "${SHIPPED[@]}")" ]; then
    echo "Commit your changes to ${SHIPPED[*]} first, so the tag matches what ships." >&2
    exit 1
  fi
fi

OLD_VERSION="$(jq -r .version manifest.json)"
IFS=. read -r MAJOR MINOR PATCH <<< "$OLD_VERSION"
case "$BUMP" in
  major) VERSION="$((MAJOR + 1)).0.0" ;;
  minor) VERSION="$MAJOR.$((MINOR + 1)).0" ;;
  patch) VERSION="$MAJOR.$MINOR.$((PATCH + 1))" ;;
  none)  VERSION="$OLD_VERSION" ;;
esac

restore_manifest() {
  if [ "$VERSION" != "$OLD_VERSION" ]; then
    sed -i -E "s/(\"version\": *\")[^\"]+/\1$OLD_VERSION/" manifest.json
    echo "Upload failed — manifest.json version restored to $OLD_VERSION." >&2
  fi
}

if [ "$VERSION" != "$OLD_VERSION" ]; then
  sed -i -E "s/(\"version\": *\")[^\"]+/\1$VERSION/" manifest.json
  echo "Version: $OLD_VERSION -> $VERSION"
fi

if ! grep -q "version: '$VERSION'" welcome/changelog.js; then
  echo "Note: welcome/changelog.js has no entry for $VERSION, so updating users won't see the What's New page."
fi

mkdir -p dist
ZIP="dist/shadow-talk-$VERSION.zip"
rm -f "$ZIP"
zip -qrX "$ZIP" "${SHIPPED[@]}" -x '*.DS_Store'
echo "Built $ZIP"

if [ "$ZIP_ONLY" = 1 ]; then
  exit 0
fi

trap restore_manifest ERR
npx --yes chrome-webstore-upload-cli@4 --source "$ZIP"
trap - ERR

if [ "$VERSION" != "$OLD_VERSION" ]; then
  git commit -q -m "Release v$VERSION" -- manifest.json
fi
git tag -f "v$VERSION" >/dev/null
echo "Published v$VERSION — it goes live after Chrome Web Store review."
