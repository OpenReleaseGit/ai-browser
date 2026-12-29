# Building

Kinglet needs Blood 0.0.26, clang with C++20, and CEF 152.0.6 (Chromium 152.0.7977.83).

## Linux

`tools/build-linux.sh` reads three variables:

| Variable | Points to |
| --- | --- |
| `CEF_SRC` | The CEF folder that contains `include/` |
| `CEF_BIN` | The folder with `libcef.so`, the `.pak` files and `locales/` |
| `WRAPPER` | `libcef_wrapper.a`, built from CEF's `libcef_dll/` sources |

The easiest source for all three is a CEF binary distribution. Build the wrapper with `-DNDEBUG` and `-DCEF_API_VERSION=15200`, to match the host.

    CEF_SRC=... CEF_BIN=... WRAPPER=... tools/build-linux.sh
    build/linux/kinglet

Speech uses `espeak-ng`. To test the core alone, run `blood test` in `core/`.

## Windows

Not done yet. The plan is to build `host/host.cc` and `host/platform_win.cc` into `kinglet.dll`, build `core/` into `kinglet_core.dll`, and ship CEF's `bootstrap.exe` as `kinglet.exe`. It loads `kinglet.dll` and calls `RunWinMain`, which keeps Chromium's sandbox on.
