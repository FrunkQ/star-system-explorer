# SZ3: a page left open across a deploy keeps working

Thread "Fix pages breaking after site updates", 28 Dec 2026, from a user's report: "Failed to fetch dynamically imported
module: .../assets/builder-scene-BZvdvB7y.js".

## The cause

That file belongs to the build of 99d02b06, live from 13:04 UTC until 381906365 replaced it after 14:45. The user's tab was
from the first build and asked for the ship builder's code after the second had landed. The site holds only the newest
build's files, so it answered 404. No service worker and no long-lived cache is involved: a refresh mends it.

It is not rare. The build's commit is written into the page's code, so even a deploy that changes nothing else renames
eight files (`main`, `players`, `PerfReadout`, `gpu`, `gpu-surface`, `gpu-light-path`, `probe-gpu`, `builder-scene`).

## What changed

1. **Earlier builds' code stays available.** Cloudflare's build of `main` or `release` puts its `assets/*.js` and `.css` in
   the bucket SZ2 made (`sse4-kernels`, under `assets/`), and the site's Worker serves a file from there when the site no
   longer has it, under the site's own security policy. No new Cloudflare setting. A failed upload is a warning.
2. **When a file still can't be had, the page says so in plain words** (`SiteUpdate.svelte`, `site-update.ts`), on the GM's
   page and the players': the site was updated, or it can't be reached, or it is not known. It covers every file Vite loads
   later, also where the view caught the failure and drew a plainer picture. It never reloads by itself. "Save and reload"
   keeps the campaign first; if that fails it does not reload, and offers the campaign as a file.

## Checked

- `wrangler dev` with the real Worker, the built site and a local bucket, one file taken off the site while the bucket held
  it: the 3D view opens. With main's Worker the same page gets a 404.
- `tests/ui/site-update.e2e.mjs` (the notice, no reload by itself, a browser that will not keep the campaign, the campaign
  kept at the press), `worker.test.ts`, `site-update.test.ts`.

## For the next person

- Tabs opened before the first deploy with this are not covered by it: their build kept nothing.
- Nothing is deleted from the bucket yet; `SZ4-bucket-clear-out.md` has the rule and its report. A build adds up to 9 MB of code, usually 4 to 9.
- Fonts are not kept. Files with no hash in their name (`kernel/worker.js`, `packs/*.json`) are always the newest build's:
  a second kernel an old page starts for a trial is the new site's kernel.
- A clean output (`?clean=1`) shows no notice.
- `wrangler dev` 4.177 refuses `worker/index.js` for its exported strings (`ATTRIBUTION`, `RELAY_PATH`); the live deploys
  take it. For the check a one-line entry file re-exported only the default and `SignalRoom`.
