#!/bin/sh
# Build Iggy Research do Mac App Store: .app (Apple Silicon, App Sandbox, StoreKit) → podpisany .pkg → wysyłka.
# Tylko arm64: swift-rs buduje bibliotekę Swift dla architektury komputera; Intel ma wersję DMG.
# Wymaga: certyfikatu „Apple Distribution” i „3rd Party Mac Developer Installer” (Mac Installer Distribution)
# w pęku kluczy oraz profilu Mac App Store w src-tauri/appstore/IggyResearch_MacAppStore.provisionprofile.
# Wysyłka: APPLE_API_KEY_ID i APPLE_API_ISSUER (klucz App Store Connect API w ~/.appstoreconnect/private_keys/).
set -eu
cd "$(dirname "$0")"
rustup target add aarch64-apple-darwin >/dev/null
# Numer buildu (CFBundleVersion) musi rosnąć przy każdej wysyłce tej samej wersji; domyślnie data i godzina.
BUILD_NUMBER="${BUILD_NUMBER:-$(date +%y%m%d%H%M)}"
npm run tauri build -- --config src-tauri/tauri.appstore.conf.json \
  --config "{\"bundle\":{\"macOS\":{\"bundleVersion\":\"$BUILD_NUMBER\"}}}" --features appstore \
  --target aarch64-apple-darwin --bundles app
APP="src-tauri/target/aarch64-apple-darwin/release/bundle/macos/Iggy Research.app"
PKG="src-tauri/target/aarch64-apple-darwin/release/bundle/IggyResearch.pkg"
xcrun productbuild --sign "3rd Party Mac Developer Installer: Rafal Gawlik (NL59T5SW5H)" \
  --component "$APP" /Applications "$PKG"
echo "Pakiet: $PKG"
if [ -n "${APPLE_API_KEY_ID:-}" ]; then
  xcrun altool --upload-app --type macos --file "$PKG" --apiKey "$APPLE_API_KEY_ID" --apiIssuer "$APPLE_API_ISSUER"
else
  echo "Wyślij go aplikacją Transporter albo ustaw APPLE_API_KEY_ID i APPLE_API_ISSUER."
fi
