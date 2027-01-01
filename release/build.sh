#!/bin/bash
# build.sh <version>: the setup for Windows, made on Linux, into release/out/<version>. Signing and GitHub: release-launcher.ps1, on the owner's computer.
# Before: write the version's points at the top of CHANGELOG.md. The owner picks the number, and it has to be higher than the last one.
set -euo pipefail
cd "$(dirname "$0")/.."; V=$1; T=x86_64-pc-windows-gnu; D=${CARGO_TARGET_DIR:-$PWD/src-tauri/target}
[[ $V =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "The version has to be three numbers"; exit 1; }
grep -m1 '^## ' CHANGELOG.md | grep -q "^## $V - 20[0-9-]*$" || { echo "CHANGELOG.md has to start with version $V"; exit 1; }
sed -i "0,/^version = .*/s//version = \"$V\"/" src-tauri/Cargo.toml
sed -i "s/\"version\": \"[^\"]*\"/\"version\": \"$V\"/" src-tauri/tauri.conf.json
(cd src-tauri && "${TAURI:-tauri}" build --target $T)
O=release/out/$V; rm -rf "$O"; mkdir -p "$O"
cp "$D/$T/release/bundle/nsis/Competent Launcher_${V}_x64-setup.exe" "$O/Competent-Launcher-$V-setup.exe"
# the program as it is in the setup, where the script on the owner's computer can look into it
cp "$D/$T/release/competent-launcher.exe" "$O/program.exe"
cp CHANGELOG.md README.md "$O/"
ls -la "$O"
