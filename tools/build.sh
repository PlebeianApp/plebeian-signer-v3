#!/usr/bin/env bash
# Builds dist/chrome (Chrome, Brave, Edge) and dist/firefox, plus downloadable zips.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist && mkdir -p dist
VERSION=$(python3 -c "import json;print(json.load(open('tools/manifest.base.json'))['version'])")
for target in chrome firefox; do
  out="dist/$target"
  mkdir -p "$out"
  cp -r src/* "$out/"
  python3 - "$target" "$out" <<'PY'
import json, sys
target, out = sys.argv[1], sys.argv[2]
m = json.load(open('tools/manifest.base.json'))
if target == 'chrome':
    m['background'] = {'service_worker': 'background.js', 'type': 'module'}
    m['minimum_chrome_version'] = '116'
else:
    m['background'] = {'scripts': ['background.js'], 'type': 'module'}
    m['browser_specific_settings'] = {'gecko': {'id': 'plebeian-signer@plebeian.market', 'strict_min_version': '140.0', 'data_collection_permissions': {'required': ['none']}}, 'gecko_android': {'strict_min_version': '142.0'}}
json.dump(m, open(f'{out}/manifest.json', 'w'), indent=2)
PY
done
(cd dist/chrome && python3 -c "import shutil;shutil.make_archive('../plebeian-signer-${VERSION}-chrome-brave','zip','.')")
(cd dist/firefox && python3 -c "import shutil;shutil.make_archive('../plebeian-signer-${VERSION}-firefox','zip','.')")
cp "dist/plebeian-signer-${VERSION}-firefox.zip" "dist/plebeian-signer-${VERSION}-firefox.xpi"
ls -la dist
