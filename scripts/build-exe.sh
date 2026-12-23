#!/usr/bin/env bash
# Builds dist/ShobhaMart-5.0.0-win-x64.exe — a single Windows program that contains
# Node.js, the server and the web pages. Run on Linux or macOS with the same Node version
# as NODE_VERSION below (the embedded blob must match the runtime).
set -euo pipefail
cd "$(dirname "$0")/.."

NODE_VERSION="${NODE_VERSION:-$(node -p 'process.versions.node')}"
VERSION="$(node -p 'require("./package.json").version')"
OUT="dist/ShobhaMart-${VERSION}-win-x64.exe"
mkdir -p dist build

echo "1/4 Bundling server code"
npx --yes esbuild@0.24.2 scripts/exe-entry.js --bundle --platform=node --target=node22 \
  --format=cjs --outfile=build/bundle.cjs --log-level=warning

echo "2/4 Creating application blob"
node -e '
const fs = require("fs"); const path = require("path");
const assets = {};
for (const f of fs.readdirSync("public")) assets[`public/${f}`] = path.join("public", f);
if (fs.existsSync("assets/logo.png")) assets["assets/logo.png"] = "assets/logo.png";
fs.writeFileSync("build/sea-config.json", JSON.stringify({
  main: "build/bundle.cjs", output: "build/sea-prep.blob",
  disableExperimentalSEAWarning: true, useCodeCache: false, assets,
}, null, 2));
'
node --experimental-sea-config build/sea-config.json

echo "3/4 Fetching Windows Node.js v${NODE_VERSION}"
NODE_EXE="build/node-v${NODE_VERSION}-win-x64.exe"
if [ ! -f "$NODE_EXE" ]; then
  curl -fsSL -o "$NODE_EXE.tmp" "https://nodejs.org/dist/v${NODE_VERSION}/win-x64/node.exe"
  curl -fsSL -o build/SHASUMS256.txt "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt"
  EXPECTED="$(grep ' win-x64/node.exe$' build/SHASUMS256.txt | cut -d' ' -f1)"
  ACTUAL="$(sha256sum "$NODE_EXE.tmp" | cut -d' ' -f1)"
  [ "$EXPECTED" = "$ACTUAL" ] || { echo "Checksum mismatch for node.exe"; exit 1; }
  mv "$NODE_EXE.tmp" "$NODE_EXE"
fi
cp "$NODE_EXE" "$OUT"

echo "4/4 Injecting app into executable"
npx --yes postject@1.0.0-alpha.6 "$OUT" NODE_SEA_BLOB build/sea-prep.blob \
  --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2

echo "Built $OUT ($(du -h "$OUT" | cut -f1))"
