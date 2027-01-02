# OF1: the app and its packs kept on a device (2 Jan 2027)

Alex, 2 Jan: "Is the app still installable? And can it offer to download the Common Explorer store offerings, so it's got them
locally cached?" and "It's just a good trust thing. It proves to them that there is no server and I'm collecting no
information because they can run it entirely locally."

It was not installable: there was no service worker and no web app manifest. Now **This device** (More, and the foot of the start
sheet) does three things.

1. **The app.** One download (29 MB; 70 MB kept), then it opens with no connection.
2. **Packs from Explorers.** Pick from the list; each is checked and kept in its own database, `sse-shelf`.
3. **What leaves this device.** Every outside request, who gets it and when (`packages/shell/src/device/outside.ts`).

## How it keeps to one build

- `scripts/build-offline.mjs` writes `offline.json` (every file with its SHA-256) and `sw.js` with that list's own hash in it, so
  `sw.js` differs with every build.
- `packages/shell/app/sw.js` is registered only when a person presses Keep the app on this device. A plain visit has no worker,
  and installing the window and icon adds none.
- A build is fetched whole into its own cache, each file checked, unchanged files copied from the build already here. The list goes
  in last: a build without it is not whole.
- A newer build is offered with its size. It is fetched when asked, or by itself if the person ticked that.
- It takes over only with no window open, or when the one open window asks; then that window reloads.
- The kernel is one file in the list, wherever the site serves it from (site or bucket). Extra kernels ask for the same address, so
  they start from the same kept file.

## Ways out

- **The person:** Remove it from this device; or `?live` on the address, which works even if the kept page will not open. With no
  connection `?live` opens the kept copy and gives nothing up.
- **Us:** set `keep` to `false` in `packages/shell/app/keeping.json` and deploy. `sw.js` is then `sw-let-go.js`: every kept copy takes
  it at its next look (each opening with a connection), deletes the kept app and unregisters, and nobody can keep a new one until it
  is `true` again. Campaigns and packs stay. This needs `sw.js` on the site to be served; never delete that file from the site.

## Traps

- The browser looks at `sw.js` by itself when the app opens. That cannot be turned off, so the list says it.
- Anything a page must read fresh from the site (`build.json`, `offline.json`) is asked with `no-store`; the worker lets that through.
- A kept copy answers a plain reload with itself. So a player's Reload to match fetches the newest build first (`reloadToMatch`), and a
  game master on an older kept copy sees "Update before players join".
- `pruneKeptPacks` clears packs no campaign names out of `sse-packs`; the shelf is a database of its own for that reason.
- In a test, no `page.route` may stand while the kept app is meant to answer: with one, Playwright's Firefox passes the worker by.
- To run Firefox and WebKit in a cloud session: their folders are layers of `mcr.microsoft.com/playwright:v1.63.0-noble`; unpack them
  and set `PLAYWRIGHT_BROWSERS_PATH`.
- A new request to anywhere outside needs its line in `outside.ts`. `tests/ui/outside.test.ts` fails until it has one.
- A pack is suggested only if it is ours (`sse.`) or its licence is an open one as written. A maker's own words go under Others, unticked.

## Changed on the way

- Replies to reports were looked for at every opening (GitHub, and Explorers when connected). Now a tick under Report a problem, off.
- The README said the AI key never leaves the browser (it goes to the provider). The start page said no server holds your campaign
  (one does once it is published). Both say what is true.

## Checked

- `tests/ui/offline.e2e.mjs` in Chromium, Firefox and WebKit, Safari's engine (CI runs the first two): the site's server is stopped, then the app opens, makes the Solar
  System, adds a kept pack and the one it needs, and all its files answer byte for byte. Also: an update offered and not fetched,
  two windows, a damaged build refused, a player's reload,
  `?live`, our own switch, Clear all data.
- `tests/ui/outside.test.ts`, `tests/ui/device-shelf.test.ts`.
- With the extra kernels of PR 1627 merged in for a trial (2 Jan): kept, server stopped, one kernel and three give the same answers.

## Not seen

- Safari itself, a phone, and the browsers' own Install step.
- The live store's list read by the app (a bot check stops cloud sessions); the test's store answers as its code does.
- Whether Cloudflare adds anything of its own to the live site. The page's security policy blocks its analytics script.
