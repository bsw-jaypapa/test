#!/bin/sh
# 사용법: build.sh <그림 폴더> <아이콘.png> <목소리 폴더>   (그림과 소리는 저장소에 올리지 않음)
set -e
cd "$(dirname "$0")"; mkdir -p build/img
cp "$1"/*.webp build/img/; cp "$2" build/icon.png
rm -rf build/voice; mkdir build/voice; for f in "$3"/*.js; do cp "$f" "build/voice/$(basename "$f" .js).bin"; done
V=$(cat build/voice/*.bin | md5sum | cut -c1-8)
sed 's#</title>#</title>\n<link rel="icon" href="/icon.png"><link rel="apple-touch-icon" href="/icon.png"><link rel="manifest" href="/manifest.json"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="이름 도감">#' ../index.html | sed "s/VOX='0'/VOX='$V'/" > build/index.html
( for f in build/img/*.webp; do n=$(basename "$f" .webp); echo "import p$n from './img/$n.webp';"; done
  printf 'export const pics={'; for f in build/img/*.webp; do n=$(basename "$f" .webp); printf '%s:p%s,' "$n" "$n"; done; echo '};'
  for f in build/voice/*.bin; do n=$(basename "$f" .bin); echo "import v_$n from './voice/$n.bin';"; done
  printf 'export const voices={'; for f in build/voice/*.bin; do n=$(basename "$f" .bin); printf '%s:v_%s,' "$n" "$n"; done; echo '};' ) > build/pics.js
