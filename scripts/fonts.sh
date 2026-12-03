#!/usr/bin/env sh
# Copies the self-hosted Tajawal font files (OFL, from @fontsource/tajawal) into the
# storefront static folder. Font binaries are not committed to git.
set -eu
src="$(dirname "$0")/../admin/node_modules/@fontsource/tajawal/files"
dst="$(dirname "$0")/../crates/sumah-server/static/fonts"
mkdir -p "$dst"
for w in 400 500 700; do
  for s in arabic latin; do cp "$src/tajawal-$s-$w-normal.woff2" "$dst/"; done
done
echo "fonts copied to $dst"
