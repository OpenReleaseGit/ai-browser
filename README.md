# Kinglet

A light desktop browser with a ChatGPT assistant and a threat monitor that speaks up. Pages are drawn by Chromium. Everything the browser decides is written in [Blood](https://github.com/anomalyco/blood).

**Status: early source, not ready for daily use.** Windows is the target, but it has never been compiled there. The Linux build opens, draws the bar and the new tab page, and shuts down cleanly. The 26 tests of the Blood core passed. Nothing else has been run yet: see [Not tested](#not-tested).

## What is in the code

- Tabs, sealed (private) tabs, history, bookmarks, downloads, session restore, find, zoom and shortcuts
- Background tabs that pause after a minute and sleep after 30, except for Gmail, Meet and similar sites
- An animated assistant that uses your own OpenAI API key. It can read tabs, downloads, history and settings, and click and type in pages. It asks before risky steps
- About 45 settings, and a page that says what each installed extension is able to do

The threat monitor is on by default, and so is its voice:

- Stops look-alike sites before they load
- Stops pages that copy a harmful command for you to paste
- Warns when a password is reused, or a Google password is typed somewhere else
- Checks what a download really is and holds back disguised programs
- Blocks ads, trackers, miners and known malware addresses. Google's own apps are not filtered
- Notices pages that try to give the assistant orders, and hides keys and card numbers before anything goes to OpenAI

## Layout

| Folder | Holds |
| --- | --- |
| `core/` | The browser's decisions, in Blood |
| `host/` | A C++ layer over the Chromium Embedded Framework: windows, tabs, sound |
| `ui/` | The interface, in plain HTML, CSS and JavaScript |
| `tools/` | The Linux build script |

See [docs/building.md](docs/building.md) to build it.

## Not tested

- Any build on Windows. `host/platform_win.cc` has never been compiled, and there is no Windows build script yet
- Gmail, Docs, Meet and other Google sites
- The assistant against the real OpenAI service
- The assistant panel, menus, settings and other pages on screen
- Extensions. Tabs use CEF's Alloy style, which supports only part of what Chrome extensions need, so expect some not to work
- Processor and memory use compared with Chrome
