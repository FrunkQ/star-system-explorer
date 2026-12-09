// The visual highlights trailer's shots (thread "Make a trailer of visual highlights", 9 Dec 2026), in screen order.
// One list, read by highlights.mjs; a shot is changed here and nowhere else. Every shot opens by a place link (the
// same `#chart/...` links the address bar shows, ladder-rungs.mjs), so the trailer re-films after any render change.
//
// A shot:
//   id, words (shown on screen, a few plain words saying what is drawn), secs (screen time)
//   hash(ctx)        the place link
//   style            the View style to press ("True" unless said), seen (Seen from), hud ("Off" unless said)
//   prepare(page, ctx, rec)   off camera, after the link opens (land, pick a world, open a panel)
//   frame            "picture" (default): the view's own picture fills the screen, filmed frame by frame on held
//                    picture time; "window": the whole window, filmed in real time with the soft pointer, for the
//                    shots that show the interface; "live": the view's picture in real time, keeping only frames
//                    where nothing is still being read (the descent, which waits on the ground being built)
//   move             per-frame camera motion over a picture shot: { drag: [dx, dy] } total pixels dragged across the
//                    picture, { wheel: n } total wheel (negative zooms in); none leaves the camera still
//   play             press the campaign clock's play before filming, so worlds turn and go round
//   run(page, d, ctx) a window or live shot's own camera work (d is director.mjs)
//
// Rules for what is shown (project rulings): words say only what is really drawn, never fake a fact; a generated
// planet is never called Earth; no named ships from film, TV or games; no TAS logo.

import { comeDown, onTheGround, toCaveMouth, worldLink } from "./ladder-rungs.mjs";

const enc = encodeURIComponent;
/** The seed the made-up system grows from (change it to try another; the same seed grows the same system). */
export const GROW_SEED = "trailer-pair-1";
export const GROW_MASS = 0.35;

/** Press the campaign clock's play (the time strip's ▶, TimeRuler.svelte), first setting its step to a month a
 * second where offered, so worlds visibly go round in a few seconds (a day a second barely moves them). */
export async function play(page) {
  const bar = page.locator('[role=toolbar][aria-label="Time controls"]').first();
  const step = bar.locator("select").last();
  const pick = await step
    .evaluate((sel) => [...sel.options].map((o) => o.label).find((t) => /month/i.test(t)) ?? [...sel.options].map((o) => o.label).find((t) => /week/i.test(t)) ?? null)
    .catch(() => null);
  if (pick) await step.selectOption({ label: pick }).catch(() => {});
  await bar.getByRole("button", { name: "Play", exact: true }).first().click({ timeout: 5000 });
}

export const SHOTS = [
  { id: "01-web", words: "From the galactic web", secs: 5, hash: () => "#chart/web", move: { drag: [160, 0] } },
  { id: "02-galaxies", words: "to our galaxy's neighbours", secs: 4, hash: () => "#chart/cluster", settleMs: 20000, move: { wheel: -240 } },
  { id: "03-galaxy", words: "to the whole galaxy", secs: 5, hash: () => "#chart/galaxy", move: { drag: [220, 40], wheel: 240 } },
  {
    id: "04-system",
    words: "The Solar System, as measured, moving in real time",
    secs: 6,
    hash: (c) => `#chart/system/${enc(c.sys)}~system`,
    seen: "Tilted",
    play: true,
  },
  { id: "05-sizes", words: "Every world to scale", secs: 4, hash: (c) => worldLink(c, "body:2", "compare"), keepLayers: true },
  { id: "06a-jupiter", words: "Giants coloured by their own gases", secs: 3, hash: (c) => worldLink(c, "body:4"), seen: "Free", move: { drag: [120, 0] } },
  { id: "06b-neptune", words: "Giants coloured by their own gases", secs: 2.5, hash: (c) => worldLink(c, "body:7"), seen: "Free", move: { drag: [90, 0] } },
  { id: "07-phobos", words: "Small worlds, lumpy and cratered", secs: 4, hash: (c) => worldLink(c, "body:3/body:0"), seen: "Free", move: { drag: [260, 30] } },
  {
    id: "08-earth-from-moon",
    words: "Earth from the Moon, where it truly is",
    secs: 5,
    hash: (c) => worldLink(c, "body:2/body:0"),
    seen: "Free",
    // Look at Earth from beside the Moon (ERISE1: the rest of the system is drawn where it truly is).
    async prepare(page) {
      const earth = page.locator("[aria-roledescription='3D chart'] [data-body$='/body:2']").first();
      if (await earth.count().catch(() => 0)) {
        await earth.click({ button: "right", force: true, timeout: 5000 }).catch(() => {});
        await page.getByRole("menuitem", { name: /Look at .* from here/ }).first().click({ timeout: 5000 }).catch(() => {});
      }
    },
    move: { wheel: -120 },
  },
  {
    id: "09-way-down",
    words: "All the way down",
    secs: 8,
    frame: "live",
    hash: (c) => `#chart/system/${enc(c.sys)}~system`,
    // The GM's zoom from System True onto Mars's ground (DN5, PR 1060), filmed as it goes.
    async run(page, d, ctx) {
      await comeDown(page, ctx, {}, "body:3");
    },
  },
  {
    id: "10-mars-ground",
    words: "Stand on Mars at human height",
    secs: 5,
    hash: (c) => worldLink(c, "body:3", "surface", "site=-5.4,137.8&time=dusk"),
    prepare: (page) => onTheGround(page),
    settleMs: 8000,
    move: { drag: [-260, 0] },
  },
  {
    id: "11-everest",
    words: "Load packs: real NASA heights for our own Solar System",
    secs: 4,
    // Kala Patthar, a flat-ish spot looking up at Everest to the south-east (the real ground thread's advice; the peak
    // itself is a 53° slope). Land faces north on arrival, so the move turns the eye round towards the peak.
    hash: (c) => worldLink(c, "body:2", "surface", "site=27.996,86.828&time=dawn"),
    prepare: (page) => onTheGround(page),
    settleMs: 10000,
    move: { drag: [-160, 0] },
  },
  {
    id: "12-lamp",
    words: "Light your own way",
    secs: 4,
    optional: true,
    hash: (c) => worldLink(c, "body:3", "surface", "site=-5.4,137.8&time=night"),
    async prepare(page) {
      await onTheGround(page);
      await page.getByLabel("My lamp").check({ timeout: 5000 }).catch(() => {});
    },
    settleMs: 6000,
    move: { drag: [-200, 0] },
  },
  {
    id: "13-shipyard",
    words: "Design your own ships",
    secs: 5,
    frame: "window",
    hash: (c) => `#chart/system/${enc(c.sys)}~system`,
    async run(page, d, ctx) {
      await ctx.nav.go(page, "ship-builder");
      const b = page.locator("[data-builder-screen] [data-builder]");
      await b.locator("[data-totals]").waitFor({ timeout: 30000 });
      const model = b.locator("canvas[data-ship-model]").first();
      await d.hold(800);
      await d.drag(model, 260, 30, 2200);
      await d.hold(900);
      const what = b.locator("[data-what-can-it-do]").first();
      if (await what.count()) await d.click(what);
      await d.hold(1200);
    },
  },
  {
    id: "14-voyage",
    words: "Fly them between worlds",
    secs: 5,
    frame: "window",
    hash: (c) => `#chart/system/${enc(c.sys)}~system`,
    async run(page, d, ctx) {
      await ctx.nav.go(page, "voyages");
      const ins = page.locator(".insys");
      await page.waitForFunction(() => Number(document.querySelector(".insys")?.getAttribute("data-legs") ?? 0) >= 1, null, { timeout: 60000 });
      await d.hold(900);
      const target = ins.locator("[data-place]").nth(3);
      if (await target.count()) await d.click(target);
      await d.hold(2500);
    },
  },
  {
    id: "15-why-and-change",
    words: "See the physics behind every number, and change it",
    secs: 9,
    frame: "window",
    start: true,
    style: "Chart",
    // Tarn, a world of the made-up Kestrel system: its surface's why?, then "Change this" opens the block the value
    // comes from, and a factor of your own goes into the draft (BE2, tests/ui/shell.e2e.mjs).
    async run(page, d) {
      await d.click(page.locator("[role=button][aria-label^='Tarn'] circle.hit").first());
      const card = page.locator("section[aria-label='Tarn']");
      await card.waitFor({ timeout: 15000 });
      await d.hold(500);
      await d.click(card.locator(".field").filter({ hasText: /^surface/i }).getByRole("button", { name: /why/i }).first());
      await d.hold(2000);
      // Changing physics is the Edit desk's (three desks design): press it on camera.
      await d.click(page.getByRole("button", { name: "Edit", exact: true }).first());
      await d.hold(600);
      await d.click(page.getByRole("button", { name: "Change this" }).first());
      const block = page.locator("section[aria-label^='Block ']");
      await block.getByRole("heading", { level: 2 }).waitFor({ timeout: 15000 });
      await d.hold(1500);
      await d.click(block.getByRole("button", { name: "Add a factor" }));
      const sheet = page.locator("[role=dialog][aria-label='Add a factor']");
      await d.click(sheet.getByLabel("What it is"));
      await d.type("Extra warmth scale", 45);
      await d.click(sheet.getByLabel("Value"));
      await page.keyboard.press("Control+A");
      await d.type("1.05", 90);
      await d.click(sheet.getByRole("button", { name: "Put in the draft" }));
      await d.hold(2000);
    },
  },
  {
    id: "16-physics-chain",
    words: "The whole chain of physics, block by block",
    secs: 7,
    frame: "window",
    start: true,
    async run(page, d, ctx) {
      await ctx.nav.go(page, "physics");
      await d.hold(1200);
      // Walk along the chain: each block pressed in turn shows its formula and why below.
      for (const name of ["insolation", "equilibrium temperature", "grey surface temperature"]) {
        const b = page.getByText(name, { exact: true }).first();
        if (await b.count().catch(() => 0)) await d.click(b, { settle: 900 }).catch(() => {});
      }
      await d.hold(800);
    },
  },
  {
    id: "17-made-up-system",
    words: "Or any system you make up",
    secs: 6,
    start: true,
    seen: "Tilted",
    play: true,
    move: { wheel: -900 },
    // Not the Sun again (Alex, 9 Dec: "we want something alien there"): a pair of stars grown from a seed with More >
    // Make a system, added to the campaign and opened. The same seed always grows the same system.
    async prepare(page) {
      await page.getByRole("button", { name: "More", exact: true }).click();
      await page.getByRole("group", { name: "More" }).getByRole("button", { name: "Make a system" }).click();
      const dlg = page.locator("section[aria-label='Make a system']");
      await dlg.getByRole("tab", { name: "Grow a new system" }).click();
      await dlg.getByLabel("Seed").fill(GROW_SEED);
      await dlg.getByLabel("Stars").selectOption("2");
      // A red dwarf: a dim, red sun close over its worlds.
      await dlg.getByLabel("Pin the star's mass").check();
      await dlg.getByLabel("Star mass").fill(String(GROW_MASS));
      await dlg.getByRole("button", { name: "Grow it" }).click();
      await dlg.getByLabel("Formation result").waitFor({ timeout: 120000 });
      await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
      // Adding it opens it: wait for its name on the place line.
      await page.waitForFunction((seed) => document.querySelector(".place")?.textContent?.includes(seed), GROW_SEED, { timeout: 120000 });
    },
  },
  {
    id: "18-cave-mouth",
    words: "Caves to find and explore",
    secs: 4,
    hash: (c) => worldLink(c, "body:2/body:0", "body"),
    prepare: (page, ctx, rec) => toCaveMouth(page, ctx, rec),
    settleMs: 8000,
    move: { drag: [-120, 0] },
  },
];

/** The end card's words. */
export const END_CARD = { title: "Star System Explorer 4", line: "alpha · v4.starsystemx.com", secs: 4 };
