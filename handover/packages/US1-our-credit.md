# US1: our credit on saved pictures and the filled screen

Thread "Show creators how to use and credit it", 30 Dec 2026. Mock-up: project files
`sse4/mockups/2026-12-30-use-it-in-your-work/`.

Alex, 30 Dec: "show the sse logo for the first 10 seconds and fade... still honour off... but lets not be annoying", then
"they can find the off switch - we deserve credit".

## What it built

- **Saved pictures.** Save picture on a postcard puts a small emblem and "starsystemx.com" in a corner of the PNG. It goes
  bottom right in white, turns dark on a pale picture, and moves to another corner when neither ink reads there at 4.5 to
  1 (`packages/shell/src/credit/corner.ts`, tested on plain pixels). Only the file is marked: the postcard, its kept
  picture and what Send sends stay clean.
- **Fill the screen.** The logo shows top right for ten seconds, fades for 1.5 s and leaves the page
  (`OpeningLogo.svelte`), each time the screen is filled. It takes no presses. White over a True or Vector picture, the
  page's ink over a drawn one.
- **The picture alone, in 3D too.** Fill the screen left the camera bar, zoom, move hint and "About this picture" on 3D
  and True pictures (seen 30 Dec); they now go with the rest and come back with F or Esc. Mark any new control over a
  picture `data-fill-hides`.
- **One switch**, on by default and kept on the device (`sse4.credit`): "With our credit" beside Save picture, "Our
  credit" in More, and the screen command `credit`.
- The logo is SSE3's, already built in for letterheads (`logos.json`). When V4 has its own, change it there; the emblem's
  crop is in `stamp.ts`.

## The page (US2, the same pull request)

Alex said yes to all three questions, 30 Dec 01:55: a public page, paid work fine except packs with their own terms, and
wide saves with a plain background next.

- `use-it.html` (`packages/shell/src/use-it/`), a static page like the acknowledgements, opened from Help and from beside
  Save picture. Its pictures were all drawn by the app and are shipped page assets, 0.55 MB with the two logos.
- The credit lines and the credits to pass on are data in `credits.ts`. Selling worlds is only "we are thinking about it".
- "On the way" lists the loop, the plain background and clip saving: move a line to "Works today" when it lands.
- Check: `tests/ui/use-it.e2e.mjs` (desk and phone, both themes, copy, logo download, the Help door).

## Not in it

- Players' windows ("Fill this display") show no logo: that is the players' table, not a picture being filmed.
- Clips: the app saves none yet. When it does, they open with the same ten seconds.

Our own film scripts turn the credit off before they fill the screen (`scripts/trailer/out-and-in.mjs`).
