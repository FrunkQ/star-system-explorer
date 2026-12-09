# Trailer capture rig

Films scripted shots of the GM shell as video clips for the SSE4 trailers. Every shot is a small script, so any
shot can be re-filmed after the interface changes: fix the script (or `tests/ui/nav.mjs`, which it shares with the
browser tests) and run it again.

```
npm run build                                   # dist/, the same build main deploys to v4.starsystemx.com
node scripts/trailer/capture.mjs --out trailer-out            # every shot
node scripts/trailer/capture.mjs --only 05-look-ahead,11-galaxy
node scripts/trailer/capture.mjs --base https://v4.starsystemx.com/   # film the live site instead
node scripts/trailer/capture.mjs --gpu --headed                       # on a machine with a real GPU (WebGPU shots)
```

Captions: a shot calls `d.caption("Title", "one line")` to say what is on screen; it is burned in as a
chart-room card and also written to `<id>.srt`. `--no-captions` films clean plates (the .srt is still written).

Options: `--fps 30` (output rate), `--scale 1` (2 films at 2x pixels for a 4K master; slower), `--channel chrome`
(film in the installed Chrome instead of Playwright's Chromium; needed on AC-ProArt, where Playwright's Chromium
will not start). Works on Windows (needs ffmpeg on PATH, e.g. `winget install Gyan.FFmpeg`).

Each shot writes `<id>.mp4` (H.264, constant rate), `<id>.png` (the last frame) and `<id>.json` (title, feature,
which trailer it serves, commit or site filmed, time, real frame rate, pass or fail, page errors).

How it works: a fresh browser context per shot, so every shot starts from the campaign the site opens with
(Kestrel, fixture data) and fixed seeds; Chromium's screencast gives frames at their real paint times, and
ffmpeg turns them into constant-rate video. Headless browsers draw no pointer, so `director.mjs` paints a soft
pointer and eases it between targets, with a press ripple on clicks. A shot that cannot find what it films fails
loudly: that is how a shot learns it needs a re-shoot.

Limits, honestly:
- No GPU in the cloud sandbox. WebGPU views (Body globe, System 3D) film blank there, so those shots fall back to
  the canvas tier; the hero takes need `--gpu` on a real GPU.
- Real-time capture: the frame rate is what the browser painted (about 15 to 40 fps in the sandbox). Fine for UI;
  heavy scenes want a faster machine.

The shot list, storyboards and filmed clips live in the project folder `sse4/trailer/` (not in the repo).

## Adding a shot

Add `shots/NN-name.mjs`:

```js
export default {
  id: "NN-name", title: "What the viewer sees", feature: "Feature (package ids)", trailers: ["features", "intro"],
  path: "",                 // optional, e.g. "players.html"
  async setup(page, d, nav) {},   // off camera
  async run(page, d, nav) {       // on camera: d.glide, d.click, d.drag, d.type, d.wheel, d.hold
  },
};
```

Not part of CI and not part of `scripts/check.sh`.

## The photoreal ladder (L1)

`ladder.mjs` takes one picture of every rung of the zoom ladder (cosmic web, galaxies nearby, the galaxy, local stars,
the sky, the Solar System, worlds from orbit, giants, small bodies, the ground at human height, a cave, inside a giant)
in every view style each offers (Chart, 3D, Wireframe, True), and puts them on one sheet. Re-run it after any render
change and compare with the last run. It is a record for people, never a test gate.

```
npm run build
node scripts/trailer/ladder.mjs --out ../shots/L1-2026-12-06 --poi                   # every rung, every style, and the points of interest
node scripts/trailer/ladder.mjs --out ../shots/L1-next --against ../shots/L1-2026-12-06   # marks what changed
node scripts/trailer/ladder.mjs --gpu --channel chrome --out C:\Development\sse4-project-files\sse4\handover-screens\L1-screens\run-1 --poi   # AC-ProArt, RTX 4070
```

The rungs are place links in `ladder-rungs.mjs` (the same `#chart/...` links the address bar shows), so a rung is
one line to add. A rung with no view yet (the descent from orbit) stays in the list as `missing` so the hole shows.
Each rung and style gives `<rung>/<style>.png` (whole window) and `<style>-view.png` (the view's canvas);
`report.json` says for each whether it drew, was greyed (with the button's own reason), failed, or came out empty, and
which GPU drew; `sheet.html` and `sheet.png` lay it all out. `--poi` adds points of interest: region scans
(GU3d) find labelled features on Mars, the Moon, Io, Earth and Mercury, and each is shot from the ground and the
drone, standing south and looking north; `poi/poi.json` records world, place, feature id, kind and name. Pictures go
to project files `sse4/handover-screens/L1-screens/`, never the repo.

## The visual highlights trailer

`highlights.mjs` films the shots in `highlights-shots.mjs` (one list: place link, words on screen, seconds, camera move)
and cuts them into one 1920x1080 film with the words faded in and out. Picture shots hide everything but the view's
own picture and film on held picture time (`ssePictureTime`), one exact step per frame; window shots film the whole
window in real time with the soft pointer; the descent films live and drops frames where ground is still being laid.

```
npm run build
node scripts/trailer/highlights.mjs --gpu --channel chrome --out C:\Development\sse4-project-files\sse4\handover-screens\TRAILER-screens\run-1
node scripts/trailer/highlights.mjs --out DIR --only 07-phobos,17-made-up-system     # some shots
node scripts/trailer/highlights.mjs --out DIR --cut-only                            # re-cut after changing words
```

Writes `clips/<id>.mp4` (no words), `cards/`, `trailer.mp4`, `trailer.srt`, `report.json`, `sheet.png`. Films go to
project files `sse4/handover-screens/TRAILER-screens/`, never the repo.
