#!/usr/bin/env bash
# Assemble the static site for GitHub Pages: scripts/build_site.sh OUT_DIR
set -euo pipefail
cd "$(dirname "$0")/.."
out=${1:?usage: build_site.sh OUT_DIR}
[ ! -e "$out" ] || { echo "$out already exists" >&2; exit 1; }

version=$(find index.html css js -type f | LC_ALL=C sort | xargs sha1sum | sha1sum | cut -c1-12)

# Pages lets browsers cache files for 10 minutes, so css/js live in a folder per version:
# a reload after a deploy can never mix old and new files.
mkdir -p "$out/$version"
cp -r css js "$out/$version/"
cp -r data "$out/"
sed -e "s#href=\"css/#href=\"$version/css/#" -e "s#src=\"js/#src=\"$version/js/#" index.html > "$out/index.html"
grep -q "\"$version/css/app.css\"" "$out/index.html"
grep -q "\"$version/js/main.js\"" "$out/index.html"

# proxy: false tells the app there is no /api/espn here (see js/host.js)
echo "{\"version\": \"$version\", \"proxy\": false}" > "$out/version.json"
echo "built $out (version $version)"
