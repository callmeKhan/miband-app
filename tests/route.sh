#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
src=iOS/TurnBand
swiftc -frontend -parse "$src"/*.swift
# Use the platform independent framing + protobuf code for this test.
sed -e '/^import CommonCrypto/d' -e '/^import CryptoKit/d' -e '/^enum MiCrypto/,$d' "$src/MiProtocol.swift" > "$tmp/Frames.swift"
swiftc "$src/Guidance.swift" "$src/Envelope.swift" "$tmp/Frames.swift" tests/main.swift -o "$tmp/check"
"$tmp/check"
