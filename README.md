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
- Moves in from Chrome in one click, while Chrome is open: bookmarks with their folders, history, open tabs, search engine and start page, and your address. See [Moving from Chrome](#moving-from-chrome)
- Can be the default browser, chosen in Windows' own settings
- An animated assistant that runs on your own ChatGPT Plus or Pro plan: press Continue with ChatGPT and sign in on OpenAI's page. An OpenAI API key works too. Give it a task and it carries it out: it opens pages, clicks, types, drags, and runs tabs, downloads, bookmarks and settings. You see its steps as a checklist and can press Stop at any time
- It asks before it buys, sends or deletes, and before anything it read in your mail, files or history could go to another site. The Assistant activity page lists everything it did
- Hand off a task and it runs in its own tabs while you browse, up to four at once. Save tasks as routines, teach one by doing it once, and run it on command or on a schedule while the browser is open
- Shopping: a list with the best price and stock for each thing. On a product page, press the bag in the strip and point at the stock level, and the browser tells you when it is back, nearly gone or cheaper. It reads watched pages one at a time in the background, every 30 minutes by default and only while it is open
- Find cheapest: the assistant compares stores, then the browser opens each page itself to check the price and stock. Look-alike stores are left out
- Remembers what you type into forms and fills in the next one, on websites and in PDFs. It works with any question a form asks, not only name and address. See [Your details](#your-details)
- Chromium's full developer tools, beside the page, under it or in their own window: F12, Ctrl+Shift+J for the console, Ctrl+Shift+C to pick an element
- About 60 settings, and a page that says what each installed extension is able to do

The threat monitor is on by default, and so is its voice:

- Stops look-alike sites before they load
- Stops pages that copy a harmful command for you to paste
- Warns when a password is reused, or a Google password is typed somewhere else
- Checks what a download really is and holds back disguised programs
- Watches what each page sends and fetches, with or without the developer tools open. Warns when a password or card number you typed goes to another site, or when a page searches your home network. Cuts off look-alike servers, and stops secrets on their way to nameless ones. The Network watch page lists every site a page talks to
- Stops pop-ups and detours a click was not meant for: windows opened by clicking on nothing, invisible covers over the page, links that open something else than they say, tabs swapped for an ad, and chains that end at an ad network. A new window stays hidden until it has been judged, by its address alone, so a site that is stopped is never contacted. Lume also never connects ahead of a click. A window to another site opens only when you clicked a link to it, or for signing in, paying and well-known sites. Fake download buttons open nothing, and a click caught by an invisible cover goes to the button under it. A small card lets you open what was stopped or allow it on that site
- Points out ads dressed up as a download button, and stops a click on one
- Blocks ads, trackers, miners and known malware addresses. Google's own apps are not filtered
- Notices pages that try to give the assistant orders, and hides keys and card numbers before anything goes to OpenAI

What a mask cannot do: if you sign in, the site knows it is you. Window size, installed fonts and the way you write can still give hints. Tor Browser hides more. Video calls do not work in masked tabs, because they would show your address. Websites never see a hardware (MAC) address, only your own network does, and Windows can change it: Settings, Mask links to the switch. The assistant cannot see masked tabs, and does not open sites that must be masked.

## Your details

Press Ctrl+Shift+F, or take the offer when a form comes up. PDFs with real fields, and flat ones with only lines and labels, open in a page where you can type, have it filled in, and save a copy.

- The details are one file, encrypted with AES-256-GCM. A new random key is made for every save, and a file changed by anything else is refused
- The key to that file is locked behind Windows Hello (face, finger or PIN), then the PC's security chip, then your Windows account. A PC without Hello or a chip skips that layer, and the page says so
- A recovery code, shown once, opens it after a PIN reset or on a new PC
- It locks itself after five minutes, or the time you pick. While locked it can still learn, but nothing can be read out
- Nothing is filled in until you say so. Boxes a page hides are skipped, and look-alike sites get nothing
- Passwords, card security codes and one-time codes are never kept. Card numbers, tax numbers and other private answers are kept and filled in only when you say yes to them
- The assistant cannot open the details, does not see what was filled in from them, and gets no picture of a page while they are on it. A website can still show them itself, such as on an order summary, and that text is part of the page. Sealed tabs teach it nothing

It cannot protect you from a program that already controls your PC while the details are unlocked. On Linux, which is only for development, the file is not encrypted.

## Moving from Chrome

Open `lume://switch`, or take the offer on the new tab page. Lume reads Chrome's folder on your computer, changes nothing in it and sends nothing anywhere.

- Up to 10,000 of the pages visited most recently come over. Bringing them over twice adds nothing twice
- Tabs arrive asleep, so a hundred of them cost nothing until you open one. On Windows, Chrome locks its open tabs while it runs, so close it first to bring those
- The address goes to Your details, which asks before it keeps it
- Website sign-ins, passwords and cards are locked by Chrome to Chrome, and Lume does not try to break that. You sign in to each site once more
- Extensions are listed with a link to get each one again. Some do not work in Lume yet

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
- Unlocking your details with a real face, finger or PIN, and with a real security chip. The build machine has neither, so only the encryption, the recovery code and the Windows account layer are checked there
- Filling in forms inside a frame from another site, such as most card payment boxes. These are left alone
- Pop-up and fake button blocking on real download sites. It was tried on stand-in pages with the usual tricks. Fake buttons drawn inside a frame from another site are not marked, but the windows and detours they start are stopped
- Extensions. Tabs use CEF's Alloy style, which supports only part of what Chrome extensions need, so expect some not to work
- Shopping on real stores. It was tried on stand-in pages. Some stores refuse automatic visits, and the list says so when that happens
- Long sessions, many tabs, several screens

The SHA-256 is published next to the installer, so it catches a damaged or swapped download but not someone who takes over this GitHub account. That needs a code-signing certificate, which the files do not have yet.

Gmail, Google Drive and the other product icons are trademarks of Google LLC and are used only as links to those products. Lume is not made or endorsed by Google or OpenAI.

The typeface is Instrument Sans, under the [SIL Open Font License](ui/font/OFL.txt).

PDFs are drawn with [PDF.js](https://mozilla.github.io/pdf.js/), under the [Apache License 2.0](ui/pdf/LICENSE).

Made by [OpenRelease](https://github.com/OpenReleaseGit).
