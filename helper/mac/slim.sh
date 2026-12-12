#!/bin/bash
# Installs the render helper from a small folder of its own, so its code stays put while you work in the repo.
# Optional: `npm run helper:install` runs it from the repo itself. Run this again to update the folder.
# Needs `npm ci` here and .env (npm run compose:up). macOS only, no sudo.
# Usage: helper/mac/slim.sh [folder]      (default: ../yt-helper, next to the repo)
#        BUILD_ONLY=1 helper/mac/slim.sh [folder]      builds the folder, leaves the service alone
set -euo pipefail
SRC=$(cd "$(dirname "$0")/../.." && pwd -P)
DEST=${1:-$SRC/../yt-helper}
mkdir -p "$(dirname "$DEST")"
DEST=$(cd "$(dirname "$DEST")" && pwd -P)/$(basename "$DEST")
PLIST="$HOME/Library/LaunchAgents/com.aistudio.render.plist"
LOG="$HOME/Library/Logs/aistudio-render.log"
fail() { echo "✗ $*" >&2; exit 1; }
[ "$(uname)" = Darwin ] || fail "this script is for macOS"
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || fail "Node 22 is needed"
command -v ffmpeg >/dev/null || fail "ffmpeg 7+ is needed (brew install ffmpeg)"
[ "$(ffmpeg -version | sed -n '1s/^ffmpeg version n\{0,1\}\([0-9]*\).*/\1/p')" -ge 7 ] || fail "ffmpeg 7+ is needed"
grep -q '^RENDER_HELPER_TOKEN=' "$SRC/.env" 2>/dev/null || fail "no RENDER_HELPER_TOKEN in $SRC/.env: run npm run compose:up first"
[ -x "$SRC/node_modules/.bin/esbuild" ] || fail "run npm ci in $SRC first"
# It replaces the folder, so only ever one that this script made.
if [ -e "$DEST" ]; then
  grep -q '"name": "yt-helper"' "$DEST/package.json" 2>/dev/null || fail "$DEST exists and was not made by this script"
fi

NEW="$DEST.new"
WORK=$(mktemp -d)
rm -rf "$NEW" && mkdir -p "$NEW"
trap 'rm -rf "$WORK" "$NEW"' EXIT

echo "→ copying the helper"
cd "$SRC"
# The source files it really loads, found from its two entry points.
node_modules/.bin/esbuild helper/render/main.ts helper/blender/selftest.ts --bundle --platform=node --format=esm \
  --packages=external --outdir="$WORK/out" --metafile="$WORK/meta.json" --log-level=error
node -e 'console.log(Object.keys(JSON.parse(require("fs").readFileSync(process.argv[1])).inputs).join("\n"))' "$WORK/meta.json" |
  rsync -a --files-from=- . "$NEW/"
# And what it reads at run time.
rsync -aR --exclude node_modules tsconfig.json helper/blender helper/mac helper/render \
  engine-kit/mango engine-kit/blender engine-kit/cartoon-world "$NEW/"
node -e 'const v=n=>require(process.cwd()+"/node_modules/"+n+"/package.json").version;
console.log(JSON.stringify({name:"yt-helper",private:true,type:require("./package.json").type,dependencies:{tsx:v("tsx"),zod:v("zod")}},null,2))' > "$NEW/package.json"

echo "→ libraries and headless Chrome"
(cd "$NEW" && npm install --no-audit --no-fund && npm ci --prefix engine-kit/mango --no-audit --no-fund)
node "$NEW/engine-kit/mango/node_modules/playwright-core/cli.js" install chromium-headless-shell
ln -s "$SRC/.env" "$NEW/.env"

rm -rf "$DEST" && mv "$NEW" "$DEST"
[ -z "${BUILD_ONLY:-}" ] || { echo "built $DEST"; exit 0; }

echo "→ service"
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
sed -e "s|@NODE@|$(command -v node)|g" -e "s|@REPO@|$DEST|g" -e "s|@PATH@|$(dirname "$(command -v ffmpeg)"):$(dirname "$(command -v node)"):/usr/bin:/bin|g" -e "s|@LOG@|$LOG|g" "$DEST/helper/mac/com.aistudio.render.plist" > "$PLIST"
launchctl bootout "gui/$(id -u)/com.aistudio.render" 2>/dev/null || true
# bootout returns before launchd has let the old service go: try again for a while.
tries=0
until launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null; do
  tries=$((tries + 1))
  [ "$tries" -lt 30 ] || fail "the helper did not start. Run this again; if it still fails, restart the Mac."
  sleep 1
done
echo "render helper installed in $DEST. Remove it with: npm run helper:uninstall"
