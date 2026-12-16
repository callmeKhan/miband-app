#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if ! xcrun --find clang >/dev/null 2>&1; then
  echo "Chạy xcode-select --install, cài xong chạy lại bash band setup." >&2
  exit 1
fi
mkdir -p build
xcrun clang -fobjc-arc -fmodules -framework Foundation -framework IOBluetooth \
  -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker "$PWD/Info.plist" \
  NativeSPP.m -o build/band-spp
echo "Đã build helper macOS cho $(uname -m)."
