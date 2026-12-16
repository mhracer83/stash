# Stash

Lists of the things you own, with pictures, as a Home Screen app. Make as many stash lists as you like (Jewelry, Food storage, Tools…) and add items to each.

**Your data never leaves your device.** The app is just a set of files served from GitHub Pages. Everything you enter is saved in the browser's own storage (IndexedDB) on the phone or computer you're using. No server, no account, no tracking. Someone else who opens the same link gets their own empty Stash and can't see yours. The page's Content-Security-Policy blocks it from contacting any other site, and it loads no outside fonts or scripts.

- **Stash lists:** create, rename and delete them; each list's home-screen picture either rotates through its items' pictures or stays on one picture you choose
- **Items:** name, description, serial number, quantity (with a Case, Box, Rounds or Each label), notes and a picture (taken on the spot or picked from your library, shrunk to about 1600 px to save space); search within a list
- **Back up** one list or all of them to a file through the share sheet (Files, iCloud Drive, AirDrop, email), and **restore** from that file if the app's data is ever cleared, or to move to a new phone. Restoring adds what's missing and updates what changed; it never deletes anything.
- **Print** a list as a table with pictures, serial numbers, quantities and notes, or save it as a PDF from the print screen. On iPhone and iPad, Print makes a PDF and opens the share sheet, which has Print, Save to Files and Mail (the Home Screen app can't print a page, and Safari stamps its address and date on every page).
- **Personalize** the app's name and Home Screen picture on each device, using your own photo (cropped and saved on the device only, never uploaded)
- Reminds you when a list hasn't been backed up in 30 days
- Works offline once it's been opened; light and dark mode

## Install on iPhone

1. Open the site in Safari.
2. Tap **Share**, then **Add to Home Screen**.
3. From then on, open Stash from the Home Screen icon. On iPhone, the Home Screen app has **its own storage, separate from Safari**, so add your lists there.

To use your own name and picture, open **Personalize** in Safari and save them *before* step 2. iPhone copies the name and picture when the app is added, so changing them later means removing and re-adding it. Removing a Home Screen app deletes its data, so back up first and restore afterwards. The name travels to the installed app in its address (`?name=…`), because the installed app starts with storage separate from Safari's; that's why the manifest has no fixed `start_url`.

Because the data lives only on the device, deleting the app or losing the phone loses your lists. Back up now and then and keep the file somewhere else.

## Run locally

The page uses ES modules, which browsers won't load from `file://`, so serve the folder:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000. No build step and no runtime dependencies.

## Test

```sh
npm install
npm test
npm run typecheck
```

Tests use Node's built-in test runner (Node 22+). Types are JSDoc annotations, checked in strict mode.

## Publish with GitHub Pages

Settings → Pages → Source: **Deploy from a branch**, branch `main`, folder `/ (root)`. The app is then at `https://<user>.github.io/stash/`. GitHub Pages on a private repository needs a paid GitHub plan; on the free plan, make the repository public first. That only makes the code public. Nobody's lists are in the repository.

## Structure

| Path | Role |
| --- | --- |
| `js/domain/` | Pure logic: lists, items, quantities, search and sort, the PDF printout (layout and a small PDF writer), backup format and merge, formatting, picture sizing. No DOM. |
| `js/ui/` | IndexedDB storage, picture processing, cards (with rotating list pictures), the list, list-picture and item dialogs, backup and restore, the printout, file saving. |
| `js/main.js` | Wires them together; two screens, home (`#`) and one list (`#list/<id>`). |
| `js/theme.js` | Light/dark toggle, applied before first paint. |
| `sw.js` | Service worker: network first, cached copy when offline. Its `APP_FILES` list is checked by the tests. |
| `manifest.webmanifest`, `icons/` | Home Screen name and icons. |
| `tests/` | Unit tests for the domain layer, plus checks on the offline file list and outside references. |

When you add a file the app loads, add it to `APP_FILES` in `sw.js` and bump `CACHE_NAME`.
