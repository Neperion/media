#!/bin/sh
# Builds the whole site into a folder:
#
#     sh site/build.sh [OUT] [BASE]
#
# from this repository's root, with these beside this
# repository: ui (its media dependency pointed here, as CI does) and
# noxlang (the Nox website) with nox in it as `core` (or NOX=its folder).
set -e
out=${1:-_site}
base=${2:-https://neperion.github.io/media}
nox=${NOX:-../noxlang/core}
PATH=$PWD/$nox/bin:$PATH
nox run site/gen/site.nox -O safe -- --out "$out" --base "$base"
mkdir -p "$out/run"
cp js/media.js js/media-sound.js js/media-pretend.js "$nox/lib/js/nox.js" "$out/run/"
for f in testers/*.nox site/demos/pictures.nox site/demos/sounds.nox site/demos/letters.nox; do
    name=$(basename "$f" .nox)
    nox build --target wasm32-freestanding -O fast "$f" -o "$out/run/$name.wasm"
done
