#!/bin/sh
# Stage ./app/ inside an anything-3d film folder, the way the app's anything-renderer lays it out.
# Usage: bash .agents/skills/create-video/scripts/prepare_anything3d_app.sh <filmDir> [3|2]
#   3 (default, what the app uses for new films): free drawing. Only captions.js, hero.js and the kit people models.
#   2: the real-look kit: real.js, sets.js, parts.js, action.js, labels.js, textures, library models.
set -eu

FILM_DIR="${1:-}"
KIT="${2:-3}"
[ -n "$FILM_DIR" ] || { echo "usage: bash $0 <filmDir> [3|2]" >&2; exit 2; }
case "$KIT" in 2|3) ;; *) echo "kit must be 2 or 3, not $KIT" >&2; exit 2 ;; esac

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
REPO_ROOT=$(cd "$SCRIPT_DIR/../../../.." && pwd)
OPEN="$REPO_ROOT/engine-kit/anything-3d"
WORLD="$REPO_ROOT/engine-kit/cartoon-world"

[ -f "$OPEN/starter/captions.js" ] || { echo "missing $OPEN/starter/captions.js" >&2; exit 1; }
[ -f "$WORLD/catalog.json" ] || { echo "missing $WORLD/catalog.json" >&2; exit 1; }

APP_DIR="$FILM_DIR/app"
rm -rf "$APP_DIR"
mkdir -p "$APP_DIR/models"
cp "$OPEN/starter/captions.js" "$APP_DIR/captions.js"

if [ "$KIT" = 3 ]; then
  cp "$OPEN/starter-free/hero.js" "$APP_DIR/hero.js"
  for who in hero worker farmer grandmother shopkeeper child; do
    cp "$WORLD/models/person-$who.glb" "$APP_DIR/models/person-$who.glb"
  done
  echo "Staged anything-3d free drawing (kit 3) in $APP_DIR"
  exit 0
fi

for f in real.js sets.js parts.js action.js labels.js; do cp "$OPEN/kit/$f" "$APP_DIR/$f"; done
mkdir -p "$APP_DIR/kit"
cp -R "$OPEN/kit/assets" "$APP_DIR/kit/assets"
cp -R "$WORLD/models/." "$APP_DIR/models/"
cp "$WORLD/catalog.json" "$APP_DIR/catalog.json"
echo "Staged anything-3d real-look kit (kit 2) in $APP_DIR"
