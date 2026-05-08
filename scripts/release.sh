#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "usage: $0 vX.Y.Z" >&2
  exit 1
fi

version="$1"
zip_name="c1offer-extension-${version}.zip"

rm -f "$zip_name"
zip -r "$zip_name" manifest.json content.js inject.js styles.css README.md

if ! git rev-parse "refs/tags/${version}" >/dev/null 2>&1; then
  git tag "$version"
fi

git push origin "$version"
gh release create "$version" "$zip_name" --title "$version" --notes "Release ${version} of the Capital One Offers Shopping Trips Helper extension."
