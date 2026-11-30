#!/bin/sh
set -eu
repo=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
output=${1:-"$repo/lightning-commerce.zip"}
case "$output" in /*) ;; *) output="$(pwd)/$output" ;; esac
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
plugin="$stage/lightning-commerce"
mkdir -p "$plugin/storefront"
cp "$repo/commerce/lightning-commerce.php" "$plugin/"
cd "$repo"
cp -R index.html bolt.css bolt-shop.js collection.js assets info "$plugin/storefront/"
mkdir -p "$plugin/storefront/products"
cp products/01.png products/06.png "$plugin/storefront/products/"
cd "$stage"
zip -qr "$stage/lightning-commerce.zip" lightning-commerce
cp "$stage/lightning-commerce.zip" "$output"
printf 'Plugin bundle: %s\n' "$output"
