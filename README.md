# Glasstide

**The web in clear water.**

A light desktop browser with one slim strip, a ChatGPT assistant and a threat monitor that speaks up. Pages are drawn by Chromium. Everything the browser decides is written in [Blood](https://github.com/anomalyco/blood).

Download it for Windows from [Releases](https://github.com/OpenReleaseGit/ai-browser/releases/latest). Early build: see [Not tested](#not-tested).

## What it does

- One strip holds everything. The tab you are on opens up and is the address as well, so there is no second row
- Drag tabs to reorder them, rest on one to see its picture, or press Ctrl+Shift+A to see them all
- Ctrl+L opens a command bar that finds addresses, searches, open tabs, history and actions in one box
- Offers to read terms of service, privacy policies and sign-up pages for you. It marks the worrying parts on the page and explains them in plain words. Nothing is sent to OpenAI until you say yes
- Updates itself. It checks every hour, downloads in the background, and installs on quit only when the file matches its published SHA-256. There is a Check now button in Settings, Updates
- Tabs, sealed (private) tabs, history, bookmarks, downloads, session restore, find, zoom and shortcuts
- Background tabs that pause after a minute and sleep after 30, except for Gmail, Meet and similar sites
- An animated assistant that runs on your own ChatGPT Plus or Pro plan: press Continue with ChatGPT and sign in on OpenAI's page. An OpenAI API key works too. It can read tabs, downloads, history and settings, and click and type in pages. It asks before risky steps
- Shopping: a list with the best price and stock for each thing. On a product page, press the bag in the strip and point at the stock level, and the browser tells you when it is back, nearly gone or cheaper. It reads watched pages one at a time in the background, every 30 minutes by default and only while it is open
- Find cheapest: the assistant compares stores, then the browser opens each page itself to check the price and stock. Look-alike stores are left out
- About 50 settings, and a page that says what each installed extension is able to do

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
| `tools/` | Build scripts for Linux and Windows, and the installer |

See [docs/building.md](docs/building.md) to build it.

## Not tested

- Signing in to Gmail, Docs, Meet and other Google sites, and working in them
- Continue with ChatGPT with a real account, and the assistant against the real OpenAI service. Both have only talked to a stand-in. Using a plan in other apps is an OpenAI preview, so it may change
- Extensions. Tabs use CEF's Alloy style, which supports only part of what Chrome extensions need, so expect some not to work
- Shopping on real stores. It was tried on stand-in pages. Some stores refuse automatic visits, and the list says so when that happens
- Long sessions, many tabs, several screens

The SHA-256 is published next to the installer, so it catches a damaged or swapped download but not someone who takes over this GitHub account. That needs a code-signing certificate, which the files do not have yet.

Gmail, Google Drive and the other product icons are trademarks of Google LLC and are used only as links to those products. Glasstide is not made or endorsed by Google or OpenAI.

The typeface is Instrument Sans, under the [SIL Open Font License](ui/font/OFL.txt).

Made by [OpenRelease](https://github.com/OpenReleaseGit).
