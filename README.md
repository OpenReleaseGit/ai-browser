# Lume

**The web, lighter.**

A light desktop browser with one slim strip, a ChatGPT assistant and a threat monitor that speaks up. Pages are drawn by Chromium. Everything the browser decides is written in [Blood](https://github.com/anomalyco/blood).

Download it for Windows from [Releases](https://github.com/OpenReleaseGit/ai-browser/releases/latest). Early build: see [Not tested](#not-tested).

## What it does

- One strip holds everything. The tab you are on opens up and is the address as well, so there is no second row
- Drag tabs to reorder them, rest on one to see its picture, or press Ctrl+Shift+A to see them all
- Ctrl+L opens a command bar that finds addresses, searches, open tabs, history and actions in one box
- Offers to read terms of service, privacy policies and sign-up pages for you. It marks the worrying parts on the page and explains them in plain words. Nothing is sent to OpenAI until you say yes
- Updates itself. It checks every hour, downloads in the background, and installs on quit only when the file matches its published SHA-256. There is a Check now button in Settings, Updates
- Several accounts, such as Personal and Work, each in its own window with its own website and ChatGPT sign-ins, history, bookmarks and settings. Switch with the round button in the strip or Ctrl+Shift+M
- Tabs, sealed (private) tabs, history, bookmarks, downloads, session restore, find, zoom and shortcuts
- Masked tabs (Ctrl+Shift+K) for sites that watch too closely. Each one has its own cookies, goes out through Tor, your own proxy or your VPN, and answers with a common computer, screen, graphics card, time zone, language and a place you pick. Sites on your list, Reddit to begin with, always open masked, or you can mask everything. If the hidden route is down, nothing loads
- Background tabs that pause after a minute and sleep after 30, except for Gmail, Meet and similar sites
- An animated assistant that runs on your own ChatGPT Plus or Pro plan: press Continue with ChatGPT and sign in on OpenAI's page. An OpenAI API key works too. Give it a task and it carries it out: it opens pages, clicks, types, drags, and runs tabs, downloads, bookmarks and settings. You see its steps as a checklist and can press Stop at any time
- It asks before it buys, sends or deletes, and before anything it read in your mail, files or history could go to another site. The Assistant activity page lists everything it did
- Hand off a task and it runs in its own tabs while you browse, up to four at once. Save tasks as routines, teach one by doing it once, and run it on command or on a schedule while the browser is open
- About 45 settings, and a page that says what each installed extension is able to do

The threat monitor is on by default, and so is its voice:

- Stops look-alike sites before they load
- Stops pages that copy a harmful command for you to paste
- Warns when a password is reused, or a Google password is typed somewhere else
- Checks what a download really is and holds back disguised programs
- Blocks ads, trackers, miners and known malware addresses. Google's own apps are not filtered
- Notices pages that try to give the assistant orders, and hides keys and card numbers before anything goes to OpenAI

What a mask cannot do: if you sign in, the site knows it is you. Window size, installed fonts and the way you write can still give hints. Tor Browser hides more. Video calls do not work in masked tabs, because they would show your address. Websites never see a hardware (MAC) address, only your own network does, and Windows can change it: Settings, Mask links to the switch. The assistant cannot see masked tabs, and does not open sites that must be masked.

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
- Long sessions, many tabs, several screens

The SHA-256 is published next to the installer, so it catches a damaged or swapped download but not someone who takes over this GitHub account. That needs a code-signing certificate, which the files do not have yet.

Gmail, Google Drive and the other product icons are trademarks of Google LLC and are used only as links to those products. Lume is not made or endorsed by Google or OpenAI.

The typeface is Instrument Sans, under the [SIL Open Font License](ui/font/OFL.txt).

Made by [OpenRelease](https://github.com/OpenReleaseGit).
