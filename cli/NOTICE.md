# TurnBand CLI 0.1.0

This CLI is distributed under GNU AGPL v3 or later. See LICENSE and THIRD-PARTY.txt. Complete CLI sources, build scripts, and lockfile are included. The independent Vela app in ../app has no dependency on the CLI.

Derived from [ptrinh/miband-hack](https://github.com/ptrinh/miband-hack/tree/431395268bf170df50952807087a76b58645d9d1), AGPL-3.0-or-later, which credits [Gadgetbridge](https://codeberg.org/Freeyourgadget/Gadgetbridge) for protocol work. Copyright remains with the respective contributors.

Changes made 2026-12-16 include the following.

- src/core, src/protocol, src/rpk, src/transport/types.ts and test/fake-band.ts are upstream modules with local adaptations for the companion name, resource limits, disconnect handling, and test fixtures.
- native/NativeSPP.m and Info.plist derive from tools/native-probe. Added paired Band listing and target selection and changed usage text. The helper communicates over stdin/stdout.
- src/session.ts adapts the RPK exchange from src/device.ts. The new CLI uses one supplied pairing key, a single session negotiation, a local signature check, explicit confirmation, and storage and post-install checks. The demo command sends five app messages and counts replies from TurnBand. No Xiaomi cloud login or web server is needed.
- CLI build instructions are in ../README.md. JavaScript bundles include third-party libraries named in THIRD-PARTY.txt.
