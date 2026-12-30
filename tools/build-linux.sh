#!/bin/sh
# Builds Glasstide for Linux. CEF_SRC: CEF headers and wrapper sources. CEF_BIN: libcef.so and its
# resources. WRAPPER: libcef_wrapper.a built from CEF_SRC. See docs/building.md.
set -eu
cd "$(dirname "$0")/.."
: "${CEF_SRC:?}" "${CEF_BIN:?}" "${WRAPPER:?}"
OUT=${OUT:-build/linux}
mkdir -p "$OUT/obj"
OUT=$(cd "$OUT" && pwd)
F="-std=c++20 -O2 -fno-exceptions -fno-rtti -Wall -DNDEBUG -DWRAPPING_CEF_SHARED -DCEF_API_VERSION=15200 -I$CEF_SRC"
clang++ $F -c host/host.cc -o "$OUT/obj/host.o" &
clang++ $F -c host/platform_linux.cc -o "$OUT/obj/platform.o" &
clang++ $F -c host/vault_linux.cc -o "$OUT/obj/vault.o" &
(cd core && blood build glasstide --emit cdylib -o "$OUT/libglasstide_core.so") &
wait %1; wait %2; wait %3; wait %4
for f in "$CEF_BIN"/*.so "$CEF_BIN"/*.so.1 "$CEF_BIN"/*.pak "$CEF_BIN"/*.dat "$CEF_BIN"/*.bin "$CEF_BIN"/vk_swiftshader_icd.json "$CEF_BIN"/chrome-sandbox "$CEF_BIN"/locales; do
  case "$f" in *jcef*) ;; *) ln -sfn "$f" "$OUT/" ;; esac
done
ln -sfn "$PWD/ui" "$OUT/ui"
clang++ "$OUT/obj/host.o" "$OUT/obj/platform.o" "$OUT/obj/vault.o" "$WRAPPER" -L"$OUT" -lcef -lX11 -ldl -lpthread -s -Wl,-rpath,'$ORIGIN' -o "$OUT/glasstide"
echo "built $OUT/glasstide"
