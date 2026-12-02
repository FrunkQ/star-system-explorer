// The photo-match shots and how one is framed (MATCH1), shared by match-shots.mjs (pictures) and
// reference-postcards.mjs (postcards). A page is opened on the Solar System at the shot's date, the world chosen in
// System True with the HUD off, brought to `fill` of the frame and left sharp; `alone(page)` then hides every overlay.
import { view } from "../../tests/ui/nav.mjs";

// The shots. `world` is the body's name on the chart; `inside` its planet when it is a moon. `date` pins the device
// clock (the Solar System opens on the device's present). `fill` is the share of the frame's short side the world's
// disc should span (default 0.8; the camera zooms until the drawn disc measures that);
// `keys` turn the camera (arrows: 0.12 rad of yaw, 0.1 of pitch); `exposure` is the picture's ("Eye" or "Long exposure").
// `face` is the point on the world under the camera in the photograph (planetocentric latitude and east longitude,
// degrees, IAU frames): with the world turned by its date (PR 870) the card's camera is put there as a number, and the
// light falls where the date puts it, so the picture tests the spin and the lighting together. `est` marks a face read
// off the photograph rather than taken from a published sub-spacecraft point.
export const SHOTS = [
  { id: "mercury-messenger", world: "Mercury", exposure: "Eye" },
  { id: "venus-mariner10", world: "Venus", date: "1974-02-06T00:00:00Z", exposure: "Eye" },
  { id: "blue-marble", world: "Earth", date: "1972-12-07T10:39:00Z", exposure: "Eye", face: { lat: -25, lon: 40, est: true } },
  { id: "earthrise", world: "Moon", inside: "Earth", date: "1968-12-24T16:40:00Z", exposure: "Eye" },
  { id: "apollo11-earth-over-moon", world: "Moon", inside: "Earth", exposure: "Eye" },
  { id: "mars-viking-global", world: "Mars", exposure: "Eye", face: { lat: -10, lon: -62, est: true } },
  { id: "mars-2003-close-approach", world: "Mars", date: "2003-08-27T09:51:00Z", exposure: "Eye", face: { lat: -20, lon: -80, est: true } }, // the reference shows Tharsis and Valles Marineris, south cap at the foot
  { id: "phobos-hirise", world: "Phobos", inside: "Mars", exposure: "Eye" },
  { id: "ceres-dawn", world: "Ceres", exposure: "Eye" },
  { id: "vesta-dawn", world: "Vesta", exposure: "Eye" },
  { id: "jupiter-marble", world: "Jupiter", date: "2019-02-12T17:30:00Z", exposure: "Eye" },
  { id: "io-true-colour", world: "Io", inside: "Jupiter", exposure: "Eye" },
  { id: "europa", world: "Europa", inside: "Jupiter", exposure: "Eye" },
  { id: "ganymede-juno", world: "Ganymede", inside: "Jupiter", date: "2021-06-07T16:56:00Z", exposure: "Eye" },
  { id: "callisto-colour", world: "Callisto", inside: "Jupiter", exposure: "Eye" },
  { id: "saturn-portrait", world: "Saturn", date: "2004-10-06T00:00:00Z", exposure: "Eye" },
  { id: "saturn-northern-summer", world: "Saturn", date: "2016-04-25T00:00:00Z", exposure: "Eye", keys: ["ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp"] },
  { id: "enceladus-cassini", world: "Enceladus", inside: "Saturn", exposure: "Eye" },
  { id: "rhea-full", world: "Rhea", inside: "Saturn", exposure: "Eye" },
  { id: "titan-cassini-infrared", world: "Titan", inside: "Saturn", exposure: "Eye" },
  { id: "uranus-voyager", world: "Uranus", date: "1986-01-17T00:00:00Z", exposure: "Eye" },
  { id: "miranda", world: "Miranda", inside: "Uranus", date: "1986-01-24T00:00:00Z", exposure: "Eye" },
  { id: "neptune-voyager", world: "Neptune", date: "1989-08-20T00:00:00Z", exposure: "Eye" },
  { id: "triton-voyager", world: "Triton", inside: "Neptune", date: "1989-08-25T00:00:00Z", exposure: "Eye" },
  { id: "pluto-colour", world: "Pluto", date: "2015-07-14T11:00:00Z", exposure: "Eye", face: { lat: 20, lon: 180, est: true } },
];

/** The camera direction for a face, in the drawing's space: `axes` is the chart's axesNow() for the centred world
 * ([x toward longitude 0, z its north pole]). Null when the world has no spin model. */
export function faceDir(axes, face) {
  if (!axes || !face) return null;
  const [x, z] = axes;
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const [la, lo] = [(face.lat * Math.PI) / 180, (face.lon * Math.PI) / 180];
  const [a, b, c] = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  const d = [0, 1, 2].map((i) => a * x[i] + b * y[i] + c * z[i]);
  const n = Math.hypot(...d);
  return d.map((v) => v / n);
}

/** The device date a shot pins (ms): the photograph's, else a fixed present. */
export const at = (s) => (s ? Date.parse(s) : Date.UTC(2026, 10, 26, 12, 0, 0));
export const chart = "[aria-roledescription='3D chart']";
export const ALONE = "body *:not(canvas){visibility:hidden !important} canvas.gpu{visibility:visible !important}";
export const alone = (page) => page.addStyleTag({ content: ALONE });
/** Chrome on a machine with a real GPU (AC-ProArt: the last flag picks the discrete card). */
export const GPU_ARGS = ["--enable-unsafe-webgpu", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--force_high_performance_gpu"];

async function pinOf(page, name) {
  return page.locator(`${chart} [data-body]`).filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) }).first();
}
async function settle(page) {
  await page.waitForFunction((c) => !document.querySelector(c)?.getAttribute("data-flying"), chart, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(600);
}

/** A device clock pinned to `ms` for every page of a browser context (as tests/ui/nav.mjs pinClock, per context). */
export const clockScript = (ms) =>
  `(() => { const R = Date; const off = ${ms} - R.now(); class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } } globalThis.Date = D; })();`;

/** The shots grouped by the date they pin, in first-seen order: one page per date, so each world's surface is read once
 * per run of that date and not again for every shot. */
export function byDate(shots) {
  const groups = new Map();
  for (const s of shots) groups.set(s.date ?? "", [...(groups.get(s.date ?? "") ?? []), s]);
  return [...groups.values()];
}

/** Open the Solar System on `page` (its clock already pinned) in System True with the HUD off. Once per page. */
export async function openSol(page, base) {
  await page.goto(base);
  await page.waitForSelector('[data-door="sol"]:not([disabled])', { timeout: 60000 });
  await page.locator('[data-door="sol"]').click();
  await page.waitForSelector("[data-motion]", { timeout: 120000 });
  await view(page, "View style", "True");
  await page.waitForSelector(chart, { timeout: 30000 });
  await view(page, "HUD", "Off");
}

/** Open the Solar System and frame shot `s` on `page` (its clock already pinned to `at(s.date)`); notes go on `rec`. */
export async function openAndFrame(page, base, s, rec, opts = {}) {
  await openSol(page, base);
  return frameShot(page, s, rec, opts);
}

/** Frame shot `s` on a page where the Solar System is already open: back out to the star's frame (Escape steps out a
 * frame at a time), then in to the world as openAndFrame does. */
export async function frameShot(page, s, rec, opts = {}) {
  await page.locator(chart).waitFor({ timeout: 30000 });
  for (let i = 0; i < 4 && !/star:\d+$/.test((await page.locator(chart).getAttribute("data-frame")) ?? ""); i++) {
    await page.locator(chart).focus();
    await page.keyboard.press("Escape");
    await settle(page);
  }
  for (const step of s.inside ? [s.inside, s.world] : [s.world]) {
    const pin = await pinOf(page, step);
    await pin.waitFor({ timeout: 60000 });
    await pin.click({ force: true });
    await settle(page);
  }
  // Chosen: the world's frame should be the one shown (a moon is entered through its planet).
  rec.frameOk = (await page.locator(chart).getAttribute("data-frame"))?.split("/").length === (s.inside ? 4 : 3);
  await view(page, "Exposure", s.exposure ?? "Eye").catch((e) => (rec.exposureNote = String(e.message).slice(0, 120)));
  // The measure and the snap see the drawing alone: every overlay (the world's card, the notes, the controls)
  // hidden while they look, shown again for the zoom buttons.
  // Come in or out until the world's disc spans `fill` of the frame: the disc is measured on the canvas as the
  // run of non-black pixels through the centre row (the world sits at the centre of its own frame).
  for (let i = 0; i < 30; i++) {
    await settle(page);
    // Measured on a screenshot of the canvas (a WebGPU canvas cannot be read back once presented).
    const tag = await alone(page);
    const png = (await page.locator(`${chart} canvas.gpu`).screenshot()).toString("base64");
    await tag.evaluate((t) => t.remove());
    const span = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const g = document.createElement("canvas");
      (g.width = img.width), (g.height = img.height);
      const x = g.getContext("2d");
      x.drawImage(img, 0, 0);
      // The disc's height: the lit pixels' top and bottom within the middle half of the width. A crescent's lit
      // limb still runs the full height, where a cut through the centre row would see only its sliver.
      const w = img.width, h = img.height, x0 = Math.floor(w / 4), x1 = Math.ceil((3 * w) / 4);
      const px = x.getImageData(x0, 0, x1 - x0, h).data;
      let lo = -1, hi = -1;
      for (let y = 0; y < h; y++)
        for (let i = 0; i < x1 - x0; i++) {
          const k = (y * (x1 - x0) + i) * 4;
          if (px[k] + px[k + 1] + px[k + 2] > 24) {
            if (lo < 0) lo = y;
            hi = y;
            break;
          }
        }
      return lo < 0 ? 0 : (hi - lo) / h;
    }, png).catch(() => -1);
    rec.span = span;
    const want = s.fill ?? 0.8;
    if (span <= 0 || Math.abs(span - want) < 0.12) break;
    // Never closer than a disc filling the frame would need (the camera's distance is in the world's radii).
    if (span < want && Number(await page.locator(chart).getAttribute("data-dist")) < 1.4) break;
    const before = await page.locator(chart).getAttribute("data-dist");
    const btn = page.locator(chart).getByRole("button", { name: span < want ? "Zoom in" : "Zoom out" });
    if (await btn.isDisabled()) break;
    await btn.click();
    const moved = await page.waitForFunction(([c, b]) => document.querySelector(c)?.getAttribute("data-dist") !== b, [chart, before], { timeout: 5000 }).then(() => true, () => false);
    if (!moved) break;
  }
  if (s.keys?.length) await page.locator(chart).focus();
  for (const k of s.keys ?? []) await page.keyboard.press(k);
  await settle(page);
  // Every world's surface read (the one kernel worker answers in order, about a minute on the Solar System), then
  // the finish's own word that the frame is sharp (rest state "sharp"), else whatever it reached.
  // The chosen world's own face first (the chart's data-true-chosen), then the rest in view.
  await page.waitForFunction((c) => document.querySelector(c)?.querySelector("[data-true-chosen]")?.getAttribute("data-true-chosen") !== "reading", chart, { timeout: 420000 }).catch(() => (rec.surfacesNote = "its own surface still reading"));
  await page.waitForFunction((c) => !/Reading surfaces/.test(document.querySelector(c)?.textContent ?? ""), chart, { timeout: 420000 }).catch(() => (rec.surfacesNote = "surfaces still reading"));
  // Large worlds read finer ground once framed ("Focussing on X: the finer ground is being read"): wait for it to finish.
  await page.waitForFunction((c) => !/Focussing on/.test(document.querySelector(c)?.textContent ?? ""), chart, { timeout: 180000 }).catch(() => (rec.focusNote = "still focussing"));
  await page.waitForTimeout(opts.settleMs ?? 3000);
  await page.waitForFunction((c) => /\|sharp\|/.test(document.querySelector(`${c} canvas.gpu`)?.getAttribute("data-quality") ?? ""), chart, { timeout: 30000 }).catch(() => (rec.sharpNote = "never sharp"));
  // The world's own axes at the date, and the camera direction the photograph's face asks for (cards take it as their pose).
  const axes = await page.locator(chart).evaluate((n) => n.axesNow?.() ?? null);
  if (axes) rec.axes = axes;
  if (s.face) rec.eyeDir = faceDir(rec.axes, s.face) ?? undefined;
  if (s.face && !rec.eyeDir) rec.faceNote = "the world has no axes here, so the face could not be set";
  // The overlays hidden for the snap; the caller removes the returned style tag before the next shot on the page.
  return opts.alone !== false ? alone(page) : null;
}
