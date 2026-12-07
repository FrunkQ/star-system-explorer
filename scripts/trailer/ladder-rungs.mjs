// The rungs of the photoreal ladder (L1; project file sse4/audits/photoreal-ladder-2026-12-06.md), top to bottom, as
// place links (`#chart/<scale>/<system>/<world>~<screen>?site=...`, ui-contract place.ts placeHash). One list, read by
// ladder.mjs; a rung is added here and nowhere else. `missing` marks a rung with no view yet: it stays in the list so
// the sheet shows the hole until a view exists. Numbers follow the audit's ladder table.

/** The device date every rung is shot at, so the Solar System lies the same way each run (as nav.mjs SKY_DATE_MS). */
export const LADDER_DATE = "2026-11-26T12:00:00Z";
/** The view styles each rung is tried in (Alex, 6 Dec: "every view ... at every level"). */
export const STYLES = ["Chart", "3D", "Wireframe", "True"];

const enc = encodeURIComponent;
/** A world's place link: `body` is its address under the system ("body:3", "body:2/body:0" for the Moon). */
const world = (ctx, body, screen = "body", query = "") => `#chart/world/${enc(ctx.sys)}/${enc(`${ctx.sys}/${body}`)}~${screen}${query ? `?${query}` : ""}`;

// Lava tubes and caves are the kernel's own (its cave survey, asked through ctx.ask), so no real pit is named: these
// are places to look round, tried in turn.
const CAVE_SITES = [
  [14.1, -56.8],
  [8.5, 31.4],
  [-2.5, -20],
  [20, 10],
];

/** Land at the linked site, skip the descent and wait for the ground. */
async function onTheGround(page) {
  const surface = page.locator("[data-surface]").first();
  // Land keeps a landing it has made: when it is down somewhere else than the link asks, take off first.
  const want = await page.evaluate(() => /site=(-?[\d.]+),(-?[\d.]+)/.exec(location.hash)?.slice(1).map(Number) ?? null);
  if (want)
    await page.waitForFunction(([la, lo]) => {
      const [a, b] = (document.querySelector("[data-surface]")?.getAttribute("data-site") ?? "").split(",").map(Number);
      return Math.abs(a - la) < 0.006 && Math.abs(b - lo) < 0.006;
    }, want, { timeout: 20000 }).catch(() => {});
  const at = ((await surface.getAttribute("data-site").catch(() => "")) ?? "").split(",").map(Number);
  const there = !want || (Math.abs(at[0] - want[0]) < 0.006 && Math.abs(at[1] - want[1]) < 0.006);
  if ((await surface.getAttribute("data-phase").catch(() => "")) === "down") {
    if (there) return;
    await page.locator("[data-take-off]").first().click();
    await page.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-phase") !== "down", null, { timeout: 30000 });
  }
  await page.locator("[data-land]:not([disabled])").first().click({ timeout: 300000 });
  await page.locator("[data-skip]").first().click({ timeout: 120000 }).catch(() => {});
  await page.waitForSelector("[data-surface][data-phase='down']", { timeout: 300000 });
}

/** DN5 (PR 1060): from System True, the GM's zoom on down onto a world's ground. Picks True, presses the world, then
 * keeps pressing Zoom in, waiting at each press while the fact stack lays the levels it has asked for (the tracks
 * catching up), until the chart hands over to Land over the same spot; then waits for Land's arrival. Puts on `row`
 * how long the zoom took, how long it waited on the ground being built, and when it handed over and arrived;
 * `ctx.mark("handover")`, where the caller gives one, marks the hand-over on its timeline. */
async function comeDown(page, ctx, row = {}, body = "body:2") {
  const t0 = Date.now();
  const group = page.locator("[data-view-controls]").getByRole("group", { name: "View style" }).first();
  const tb = group.getByRole("button", { name: /^True(\b|$)/ }).first();
  if (await tb.count().catch(() => 0)) await tb.click({ timeout: 5000 }).catch(() => {});
  const v = page.locator("[aria-roledescription='3D chart']").first();
  await v.waitFor({ timeout: 60000 });
  // The world's pin, by its address (its name shows only with labels on).
  // The camera may be left close in by an earlier zoom: pull back until the world's pin is on screen.
  const b = v.locator(`[data-body$="/${body}"]`).first();
  for (let i = 0; i < 40 && !(await b.count()); i++) {
    await v.getByRole("button", { name: "Zoom out" }).click({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(250);
  }
  await b.click({ timeout: 30000, force: true });
  await page.waitForTimeout(1500);
  const chart = page.locator(".chart").first();
  let waited = 0;
  let presses = 0;
  for (let i = 0; i < 400 && !page.url().includes("~surface"); i++) {
    const tw = Date.now();
    for (let k = 0; k < 40; k++) {
      const live = await chart.getAttribute("data-stack-live", { timeout: 1000 }).catch(() => null);
      const laid = await chart.getAttribute("data-stack-laid", { timeout: 1000 }).catch(() => null);
      if (!live || laid === live) break;
      await page.waitForTimeout(250);
    }
    waited += Date.now() - tw;
    if (page.url().includes("~surface")) break;
    await v.getByRole("button", { name: "Zoom in" }).click({ timeout: 2000 }).catch(() => {});
    presses++;
    await page.waitForTimeout(350);
  }
  row.down_presses = presses;
  row.down_ground_wait_s = Math.round(waited / 100) / 10;
  if (!page.url().includes("~surface")) {
    row.note = `no hand-over to Land after ${presses} presses (ground-down ${await v.getAttribute("data-ground-down").catch(() => "-")})`;
    return;
  }
  row.down_handover_s = Math.round((Date.now() - t0) / 100) / 10;
  ctx.mark?.("handover");
  const land = page.locator("[data-surface]").last();
  await land.locator("xpath=self::*[@data-arrived='yes']").waitFor({ timeout: 180000 }).catch(() => (row.note = "Land did not say it had arrived"));
  row.down_arrived_s = Math.round((Date.now() - t0) / 100) / 10;
  row.down_over_m = await land.getAttribute("data-hover-m").catch(() => null);
  row.down_site = await land.getAttribute("data-site").catch(() => null);
}

/** The first cave opening the kernel's cave survey finds round the cave sites: {lat, lon, what}. Openings are a
 * passage node with an `entrance` (surface-caves-v1) or a passage's `openings` (v2, GU10); both carry lat_deg, lon_deg. */
async function findOpening(ctx) {
  for (const [lat, lon] of CAVE_SITES) {
    const r = await ctx.ask({ op: "survey_caves", system: ctx.sys, body: `${ctx.sys}/body:2/body:0`, quick: true, lat_deg: lat, lon_deg: lon, radius_km: 25 });
    for (const p of r?.caves?.caves?.passages ?? []) {
      const o = [...(p.openings ?? []), ...(p.nodes ?? []).filter((n) => n.entrance)].find((n) => Number.isFinite(n.lat_deg) && Number.isFinite(n.lon_deg));
      if (o) return { lat: o.lat_deg, lon: o.lon_deg, what: `${o.kind ?? o.entrance} of ${p.id} (${Math.round(p.depth_m ?? 0)} m deep)` };
    }
  }
  return null;
}

/** Stand `back_m` south of the first cave opening, looking north at it (Land faces north on arrival). */
async function nearCave(page, ctx, rec, back_m) {
  const o = await findOpening(ctx);
  if (!o) return void (rec.note = "the cave survey found no opening round the cave sites");
  const lat = o.lat - (back_m / 1737.4e3) * (180 / Math.PI);
  await ctx.goTo(world(ctx, "body:2/body:0", "surface", `site=${lat.toFixed(6)},${o.lon.toFixed(6)}&time=midday`));
  await onTheGround(page);
  rec.note = `${back_m} m south of a ${o.what}`;
}
const toCaveMouth = (page, ctx, rec) => nearCave(page, ctx, rec, 60);

/** Walk on into the cave (once the ground hands over to true 3D, GU10, walking over an opening drops in). */
async function intoTheCave(page, ctx, rec) {
  await nearCave(page, ctx, rec, 10);
  const fwd = page.locator("[data-walk-forward]").first();
  if (!(await fwd.count())) return void (rec.note = `${rec.note ?? ""}; no walk pad`);
  for (let i = 0; i < 12 && !(await page.locator("[data-cave-inside]").count()); i++) {
    await fwd.dispatchEvent("pointerdown");
    await page.waitForTimeout(700);
    await fwd.dispatchEvent("pointerup");
  }
  const inside = await page.locator("[data-cave-inside]").first().innerText().catch(() => "");
  rec.note = inside ? inside.trim() : `${rec.note ?? ""}; not inside (this build's caves cannot be entered)`;
}

/** The window opens beside the first world; the ladder looks from beside Earth. */
async function fromBesideEarth(page, ctx, rec) {
  await page.getByLabel("From beside").selectOption({ label: "Earth" }).catch(() => (rec.note = "could not choose Earth: from beside the first world"));
}

/** The window with "Stars behind" ticked (off by default, which draws the day chart inside True): the night sky. */
async function withStarsBehind(page, ctx, rec) {
  await fromBesideEarth(page, ctx, rec);
  await page.getByLabel("Stars behind").check().catch(() => (rec.note = "no Stars behind box"));
  await page.waitForSelector("[data-stars-behind=on]", { timeout: 240000 }).catch(() => (rec.note = "stars behind not drawn in 4 minutes"));
}

export const RUNGS = [
  { n: 1, id: "cosmic-web", title: "Cosmic web", hash: () => "#chart/web" },
  { n: 2, id: "galaxies-nearby", title: "Galaxies nearby", hash: () => "#chart/cluster", settleMs: 20000 },
  { n: 3, id: "galaxy", title: "Whole galaxy", hash: () => "#chart/galaxy" },
  { n: 4, id: "local-stars", title: "Local stars", hash: () => "#chart/galaxy~systems" },
  { n: 5, id: "sky", title: "Sky from Earth", hash: (c) => `#chart/system/${enc(c.sys)}~window`, prepare: fromBesideEarth, settleMs: 6000 },
  { n: 5, id: "sky-stars", title: "Sky from Earth, stars behind", hash: (c) => `#chart/system/${enc(c.sys)}~window`, prepare: withStarsBehind, settleMs: 6000, waitMs: 300000 },
  { n: 6, id: "system", title: "The Solar System", hash: (c) => `#chart/system/${enc(c.sys)}~system` },
  { n: 7, id: "earth", title: "Earth from orbit", hash: (c) => world(c, "body:2") },
  { n: 7, id: "mars", title: "Mars from orbit", hash: (c) => world(c, "body:3") },
  { n: 7, id: "moon", title: "The Moon from orbit", hash: (c) => world(c, "body:2/body:0") },
  { n: 8, id: "jupiter", title: "Jupiter", hash: (c) => world(c, "body:4") },
  { n: 8, id: "saturn", title: "Saturn and its rings", hash: (c) => world(c, "body:5") },
  { n: 9, id: "phobos", title: "Phobos, a small body", hash: (c) => world(c, "body:3/body:0") },
  { n: 9, id: "sizes", title: "Sizes (Earth beside others)", hash: (c) => world(c, "body:2", "compare") },
  { n: 10, id: "descent", title: "Coming down onto Earth (zoom from System True)", hash: (c) => `#chart/system/${enc(c.sys)}~system`, prepare: comeDown, waitMs: 300000 },
  { n: 11, id: "ground-mars", title: "Ground at human height, Mars", hash: (c) => world(c, "body:3", "surface", "site=-5.4,137.8&time=midday"), prepare: onTheGround, settleMs: 8000 },
  { n: 11, id: "ground-earth", title: "Ground at human height, Earth", hash: (c) => world(c, "body:2", "surface", "site=46.5,8&time=midday"), prepare: onTheGround, settleMs: 8000 },
  { n: 12, id: "cave-mouth", title: "Cave mouth, the Moon", hash: (c) => world(c, "body:2/body:0", "body"), prepare: toCaveMouth, settleMs: 8000 },
  { n: 12, id: "cave-inside", title: "Inside a cave, the Moon", hash: (c) => world(c, "body:2/body:0", "body"), prepare: intoTheCave, settleMs: 8000 },
  { n: 13, id: "inside-jupiter", title: "Inside a giant, Jupiter", hash: (c) => world(c, "body:4", "surface"), settleMs: 8000 },
];

// Points of interest (Alex, 6 Dec: "shoot some images of cool PoIs or landscapes as you come across them ... so we can
// see if they are worthy of being PoIs and what they photograph like"). For each world, region scans (GU3d,
// `read_ground_character` with a site and `min_size_m`) round each centre list every labelled feature there; the
// shoot picks up to `per` of them (`radius_m` only places the stand-off point), notable first and one per kind, and stands south of each looking north (Land faces
// north on arrival), on the ground and from the drone. Centres are just places to look, not real landmarks.
export const POI_SCAN = { radius_m: 60000, min_size_m: 400 };
export const POI_WORLDS = [
  { id: "mars", name: "Mars", body: "body:3", radius_m: 3389.5e3, per: 4, centres: [[18, -133], [-5, -75], [-14, 175]] },
  { id: "moon", name: "The Moon", body: "body:2/body:0", radius_m: 1737.4e3, per: 3, centres: [[8.5, 31.4], [-43, -11], [14.1, -56.8]] },
  { id: "io", name: "Io", body: "body:4/body:0", radius_m: 1821.6e3, per: 3, centres: [[0, 0], [-30, 120]] },
  { id: "earth", name: "Earth", body: "body:2", radius_m: 6371e3, per: 3, centres: [[64, -19], [19.4, -155.3], [36, -112]] },
  { id: "mercury", name: "Mercury", body: "body:0", radius_m: 2439.7e3, per: 2, centres: [[0, 0], [30, 160]] },
];
/** Where to stand for a feature `size_m` across: near enough that it is well inside the 2.5 km round the landing
 * where Land stamps landforms (Surface.svelte LANDFORM_RADIUS) and the 1.9 km the drone may fly, far enough back to
 * see it whole from the ground. */
export const poiStandOff = (size_m) => Math.min(1200, Math.max(300, size_m * 0.8));
export { onTheGround, world as worldLink };
