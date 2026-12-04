#!/usr/bin/env sh
# Copies the self-hosted storefront fonts (all OFL, from @fontsource) into the storefront
# static folder. Font binaries are not committed to git.
#   FONTS_SRC  node_modules/@fontsource folder (default: admin/node_modules/@fontsource)
#   FONTS_DST  output folder (default: crates/sumah-server/static/fonts)
set -eu
root="$(dirname "$0")/.."
src="${FONTS_SRC:-$root/admin/node_modules/@fontsource}"
dst="${FONTS_DST:-$root/crates/sumah-server/static/fonts}"
mkdir -p "$dst"
# family:weights — keep in sync with the @font-face rules in static/store.css
for spec in tajawal:400,500,700 cairo:400,700 ibm-plex-sans-arabic:400,700 almarai:400,700 \
  noto-kufi-arabic:400,700 readex-pro:400,700 el-messiri:400,700 amiri:400,700 changa:400,700 reem-kufi:400,700; do
  family="${spec%%:*}"
  for w in $(echo "${spec#*:}" | tr ',' ' '); do
    for s in arabic latin; do
      f="$src/$family/files/$family-$s-$w-normal.woff2"
      if [ -f "$f" ]; then cp "$f" "$dst/"; fi
    done
  done
done
echo "fonts copied to $dst"
