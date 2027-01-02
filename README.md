# Lume

**The web, lighter.**

A light desktop browser with two slim rows, a ChatGPT assistant and a threat monitor that speaks up. Pages are drawn by Chromium. Everything the browser decides is written in [Blood](https://github.com/anomalyco/blood).

Download it for Windows from [Releases](https://github.com/OpenReleaseGit/ai-browser/releases/latest). Early build: see [Not tested](#not-tested).

## What it does

- The address sits in the middle of the window, and the tabs have a row of their own under it. Each tab keeps its place, whichever one is open
- Drag tabs to reorder them, rest on one to see its picture, press its sound icon to mute it. When names would no longer fit, the row scrolls
- Pick several tabs with Ctrl or Shift, then move, pin, mute, group or close them together
- Tab groups with a name and a color. Press the name to fold the group away, drag it to move the whole group. Groups survive a restart
- A closed tab comes back in its old place and group (Ctrl+Shift+T). Ctrl+Shift+A shows every tab and the ones closed last
- The address shows only the site's name until you point at it. Press it or Ctrl+L and it opens into one box for addresses, searches, open tabs, history and actions, with the tabs you used last as pictures
- Type once and press Tab to send the same words to YouTube, Images, Maps, Drive, Gmail or ChatGPT instead. Sums and units are worked out on the computer as you type
- Offers to read terms of service, privacy policies and sign-up pages for you. It marks the worrying parts on the page and explains them in plain words. Nothing is sent to OpenAI until you say yes
- Updates itself. It checks every hour, downloads in the background, and installs on quit only when the file matches its published SHA-256. There is a Check now button in Settings, About Lume
- Several accounts, such as Personal and Work, each in its own window with its own website and ChatGPT sign-ins, history, bookmarks and settings. Switch with the round button in the strip or Ctrl+Shift+M
- Google's apps one click away: the nine dots in the strip open a panel with Gmail, Drive, Docs and 21 more. Drag them into your own order, which the new tab page follows. An app that is already open takes you to its tab, and one press starts a new email, document, sheet, event or meeting
- Saves the YouTube video you are watching. While a video is open, a Download button sits in the address bar: Best, 1080p, 720p or 480p, or only the sound as MP3 or M4A. It uses [yt-dlp](https://github.com/yt-dlp/yt-dlp), [QuickJS](https://github.com/quickjs-ng/quickjs) and [FFmpeg](https://ffmpeg.org), which Lume fetches the first time and checks against a SHA-256. Not in masked tabs, since these tools would go around the mask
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
- A password manager: saves a password after you sign in, signs you in with a click, and makes up strong ones for new sites. It points out weak, reused and leaked ones, and imports your list from Chrome, Edge, Firefox or Bitwarden. See [Passwords](#passwords)
- Chromium's full developer tools, beside the page, under it or in their own window: F12, Ctrl+Shift+J for the console, Ctrl+Shift+C to pick an element
- About 60 settings, and a page that says what each installed extension is able to do

The threat monitor is on by default, and so is its voice:

- Stops look-alike sites before they load
- Stops pages that copy a harmful command for you to paste
- Warns when a password is reused, or a Google password is typed somewhere else
- Has its own antivirus for downloads. Each file is opened and read before it gets its real name: what an archive holds, whether a photo is really a program, whether a document hides macros, whether a script turns off your protection or deletes backups. Dangerous files are held back until you decide
- Asks your computer's own antivirus for a second opinion on files up to 64 MB, and shows who signed a program. A program changed after it was signed is held back
- Check now in the threat monitor looks through everything already in your Downloads folder
- Closes fake virus warnings: pages that take over the screen or the sound, say your computer is infected and give a number to call
- Watches what each page sends and fetches, with or without the developer tools open. Warns when a password or card number you typed goes to another site, or when a page searches your home network. Cuts off look-alike servers, and stops secrets on their way to nameless ones. The Network watch page lists every site a page talks to
- Stops pop-ups and detours a click was not meant for: windows opened by clicking on nothing, invisible covers over the page, links that open something else than they say, tabs swapped for an ad, and chains that end at an ad network. A new window stays hidden until it has been judged, by its address alone, so a site that is stopped is never contacted. Lume also never connects ahead of a click. A window to another site opens only when you clicked a link to it, or for signing in, paying and well-known sites. Fake download buttons open nothing, and a click caught by an invisible cover goes to the button under it. A small card lets you open what was stopped or allow it on that site
- Points out ads dressed up as a download button, and stops a click on one
- Blocks ads, trackers, miners and known malware addresses. Google's own apps are not filtered
- Notices pages that try to give the assistant orders, and hides keys and card numbers before anything goes to OpenAI

What a mask cannot do: if you sign in, the site knows it is you. Window size, installed fonts and the way you write can still give hints. Tor Browser hides more. Video calls do not work in masked tabs, because they would show your address. Websites never see a hardware (MAC) address, only your own network does, and Windows can change it: Settings, Masked tabs links to the switch under Advanced. The assistant cannot see masked tabs, and does not open sites that must be masked.

## Passwords

They are in the same encrypted file as [your details](#your-details), so one unlock opens both and one recovery code brings both back.

- A password is saved only when you say so, and only after the sign-in seems to have worked. Nothing is saved from sealed or masked tabs
- It is typed only on the site it belongs to, only after you click, and never on a look-alike site or a page that is not encrypted. The page is checked again right before typing
- The cards that offer to sign you in never contain a password. The page of passwords gets one only when you press Show, and hides it again after 30 seconds
- A copied password stays out of the Windows clipboard history and is taken off the clipboard after a minute
- While locked, Lume still knows for which sites it has a password, from scrambled prints. It does not know the password
- The leak check runs when you press it. It sends the first five letters of each password's SHA-1 print to [Have I Been Pwned](https://haveibeenpwned.com/Passwords) and compares the answer on your computer
- The assistant cannot read them or open their page

To import, export a CSV file from the old browser and choose it on the page of passwords. Delete that file afterwards: anyone can read it.

## Your details

Press Ctrl+Shift+F, or take the offer when a form comes up. PDFs with real fields, and flat ones with only lines and labels, open in a page where you can type, have it filled in, and save a copy.

- The details are one file, encrypted with AES-256-GCM. A new random key is made for every save, and a file changed by anything else is refused
- The key to that file is locked behind Windows Hello (face, finger or PIN), then the PC's security chip, then your Windows account. A PC without Hello or a chip skips that layer, and the page says so
- A recovery code, shown once, opens it after a PIN reset or on a new PC
- It locks itself after five minutes, or the time you pick. While locked it can still learn, but nothing can be read out
- Nothing is filled in until you say so. Boxes a page hides are skipped, and look-alike sites get nothing
- Card security codes and one-time codes are never kept. Card numbers, tax numbers and other private answers are kept and filled in only when you say yes to them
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
- Saving and filling in passwords on real sites. It was tried on stand-in pages for sign-in, two-step sign-in, sign-up and password change. The leak check has not talked to the real service yet
- Filling in forms and passwords inside a frame from another site, such as most card payment boxes. These are left alone
- Pop-up and fake button blocking on real download sites. It was tried on stand-in pages with the usual tricks. Fake buttons drawn inside a frame from another site are not marked, but the windows and detours they start are stopped
- The antivirus against real malware. It was tried on harmless stand-ins and the standard test virus. It cannot see inside RAR and 7z archives or files behind a password, and it does not watch programs while they run, so keep Windows' own protection on
- Extensions. Tabs use CEF's Alloy style, which supports only part of what Chrome extensions need, so expect some not to work
- Shopping on real stores. It was tried on stand-in pages. Some stores refuse automatic visits, and the list says so when that happens
- Long sessions, many tabs, several screens

The SHA-256 is published next to the installer, so it catches a damaged or swapped download but not someone who takes over this GitHub account. That needs a code-signing certificate, which the files do not have yet.

Gmail, Google Drive and the other product icons are trademarks of Google LLC and are used only as links to those products. Lume is not made or endorsed by Google or OpenAI.

The typeface is Instrument Sans, under the [SIL Open Font License](ui/font/OFL.txt).

PDFs are drawn with [PDF.js](https://mozilla.github.io/pdf.js/), under the [Apache License 2.0](ui/pdf/LICENSE).

Made by [OpenRelease](https://github.com/OpenReleaseGit).
