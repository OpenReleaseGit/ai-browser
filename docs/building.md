# Building

Lume needs Blood 0.0.26, clang with C++20, and CEF 152.0.6 (Chromium 152.0.7977.83).

## Linux

`tools/build-linux.sh` reads three variables:

| Variable | Points to |
| --- | --- |
| `CEF_SRC` | The CEF folder that contains `include/` |
| `CEF_BIN` | The folder with `libcef.so`, the `.pak` files and `locales/` |
| `WRAPPER` | `libcef_wrapper.a`, built from CEF's `libcef_dll/` sources |

The easiest source for all three is a CEF binary distribution. Build the wrapper with `-DNDEBUG` and `-DCEF_API_VERSION=15200`, to match the host.

    CEF_SRC=... CEF_BIN=... WRAPPER=... tools/build-linux.sh
    build/linux/glasstide

Speech uses `espeak-ng`. To test the core alone, run `blood test` in `core/`.

## Windows

GitHub builds it on every push: see `.github/workflows/windows.yml`. The result appears under Releases.

To build it yourself, open a Visual Studio 2022 x64 developer prompt with lld-link, cmake, ninja and Blood on `PATH`, unpack the 64-bit Windows CEF distribution, and run:

    pwsh tools/build-windows.ps1 -Cef path\to\cef -Tor path\to\tor-expert-bundle

`-Tor` is the unpacked [Tor Expert Bundle](https://www.torproject.org/download/tor/). It ends up in a `tor` folder beside `lume.exe`. Without it, masked tabs need a proxy or a VPN. On Linux, put `tor`, `geoip` and `geoip6` in `tor/` beside the program.

CEF's `bootstrap.exe` ships as `lume.exe`. It loads `lume.dll` and calls `RunWinMain`, which keeps Chromium's sandbox on. `tools/setup.iss` makes the installer with Inno Setup 6.
