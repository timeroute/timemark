#!/usr/bin/env bash
# Builds the release packages for this machine into dist/.
# Usage: scripts/package.sh linux|macos|windows x86_64|arm64
set -euo pipefail
os=$1
arch=$2
cd "$(dirname "$0")/.."

version=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' nsh.json)
[ -n "$version" ] || { echo "No version in nsh.json" >&2; exit 1; }
out=out/$os-$arch
name=dist/Timemark-$version-$os-$arch
rm -rf "$out"
mkdir -p "$out" dist

case $os in
  linux)
    nsh package --target linux --format deb -o "$out"
    nsh package --target linux --format rpm -o "$out"
    cp "$out"/*.deb "$name.deb"
    cp "$out"/*.rpm "$name.rpm"
    cp "$out/Timemark.tar.gz" "$name.tar.gz"
    ;;
  macos)
    nsh package --target macos --arch "$arch" --sign - -o "$out"
    lipo "$out/Timemark.app/Contents/MacOS/Timemark" -verify_arch "$arch"
    codesign --verify --strict "$out/Timemark.app"
    mkdir "$out/dmg"
    ditto "$out/Timemark.app" "$out/dmg/Timemark.app"
    ln -s /Applications "$out/dmg/Applications"
    # hdiutil sometimes reports "Resource busy" on CI runners.
    for try in 1 2 3 4 5; do
      hdiutil create -quiet -volname Timemark -srcfolder "$out/dmg" -ov -format UDZO "$name.dmg" && break
      [ "$try" -lt 5 ] || exit 1
      sleep 5
    done
    ;;
  windows)
    nsh package --target windows -o "$out"
    if [ ! -f "$out/Timemark-setup.exe" ]; then
      # NSH may look only in Inno Setup's default place.
      [ -n "${ISCC:-}" ] || { echo "Inno Setup 6 is required" >&2; exit 1; }
      "$ISCC" /Q "$(cygpath -w "$out/Timemark.iss")"
    fi
    cp "$out/Timemark-setup.exe" "$name-setup.exe"
    cp "$out/Timemark.zip" "$name.zip"
    ;;
  *)
    echo "Unknown system: $os" >&2
    exit 1
    ;;
esac
ls -l dist
