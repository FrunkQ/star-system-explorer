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

import { comeDown, onTheGround, toCaveMouth, toCaveSite, worldLink } from "./ladder-rungs.mjs";

const enc = encodeURIComponent;
/** The seed the made-up system grows from (change it to try another; the same seed grows the same system). */
/** Landing site for the cave shots: 60 m west of run 9's pit chain (lava-tube@6.1.-2.1). */
const RUN9_CAVE = "-0.271500,-47.500479";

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

/** The camera bar's mode (Human eye, Auto, Manual), pressed by script so it works with the bar hidden by the shot's
 * picture-only css. Manual keeps the shutter Auto was using at that moment (CameraBar pickMode). */
async function setCamera(page, mode) {
  await page.evaluate((m) => {
    const bar = document.querySelector("[data-camera-bar]");
    bar?.querySelector("[data-bar-more]")?.click();
    return new Promise((done) =>
      requestAnimationFrame(() => {
        const b = [...(bar?.querySelectorAll('[role="group"][aria-label="Camera"] button') ?? [])].find((x) => x.textContent.trim() === m);
        b?.click();
        done(!!b);
      }),
    );
  }, mode);
}

/** The cave shots' last touch: Drone on, then wait for the ground's fine character (`data-ground-landforms`, any
 * value) so the walls don't switch from smooth to roughened mid-shot (about 4 s in, run 8); the busy words that follow
 * are the settle's to wait out. */
async function caveReady(page) {
  await page.locator("[data-drone]").first().check({ timeout: 10000 });
  await page.waitForSelector("[data-surface][data-ground-landforms]", { timeout: 120000 }).catch(() => {});
}

export const SHOTS = [
  {
    id: "00-grand-zoom",
    words: "From the galactic web",
    // The Grand Zoom (More > Grand Zoom on the Solar System, GZ8/GZ13): one zoom from the web, through the galaxies
    // nearby and our galaxy, closing in on the Sun's star cell and handing over to the system. It stops at each level
    // until "Go on" (Alex, 9 Dec: "a zoom between each level - and pause like now"); each stop gets its words.
    // Only the player's pictures show, on black; its own buttons, place line and words are hidden (ours replace them).
    // The player draws a square picture on the page's cream ground: the ground goes black and its line (step buttons) is
    // taken out of the layout, so the square sits centred on black rather than in cream bands.
    css: `html,body{background:#000 !important} body *{visibility:hidden !important} [data-journey-player],[data-journey-player] *{visibility:visible !important}
      [data-journey-player]{background:#000 !important} [data-journey-player] > nav{display:none !important}
      [data-journey-go],[data-journey-back],[data-journey-wait],[data-journey-caption],[data-journey-width],[data-journey-step],:has(> [data-journey-step]),[data-journey-player] button{visibility:hidden !important}`,
    async prepare(page, ctx) {
      // The Sun's place in our galaxy, so the zoom closes in on it rather than stopping at the whole galaxy.
      await ctx.ask({ op: "set_star_slot", system: ctx.sys }).catch(() => null);
      await ctx.nav.more(page, "Grand Zoom");
      await page.locator("[data-journey-player]").waitFor({ timeout: 60000 });
      await page.waitForFunction(() => {
        const l = [...document.querySelectorAll("[data-journey-layer]")];
        return l.length > 0 && l.every((x) => x.hasAttribute("data-ready")) && /Zoom in/.test(document.querySelector("[data-journey-go]")?.textContent ?? "");
      }, null, { timeout: 300000 });
    },
    async film(f) {
      const WORDS = { web: "From the galactic web", cluster: "to our galaxy's neighbours", galaxy: "to our galaxy", system: "to one star among billions" };
      const go = () => f.page.locator("[data-journey-go]").first();
      const rung = () => f.page.locator("[data-journey-player]").getAttribute("data-journey-rung", { timeout: 1000 }).catch(() => null);
      f.beat(WORDS.web);
      await f.hold(3);
      for (let stop = 0; stop < 6; stop++) {
        await f.page.keyboard.press("Space");
        // Travel until it rests at the next stop ("Go on"), ends ("Again"), or hands over to the system (the player goes).
        await f.hold(0.5);
        await f.until(async () => !(await f.page.locator("[data-journey-player]").count()) || /Go on|Again/.test((await go().textContent({ timeout: 500 })) ?? ""), 60);
        if (!(await f.page.locator("[data-journey-player]").count())) {
          await f.alone();
          f.beat("to the Solar System");
          await f.hold(3.5);
          return;
        }
        const r = await rung();
        f.beat(WORDS[r] ?? "closer");
        await f.hold(3);
        if (/Again/.test((await go().textContent({ timeout: 500 }).catch(() => "")) ?? "")) return;
      }
    },
  },
  { id: "01-web", spare: true, words: "From the galactic web", secs: 5, hash: () => "#chart/web", move: { drag: [160, 0] } },
  { id: "02-galaxies", spare: true, words: "to our galaxy's neighbours", secs: 4, hash: () => "#chart/cluster", settleMs: 20000, move: { wheel: -240 } },
  { id: "03-galaxy", spare: true, words: "to the whole galaxy", secs: 5, hash: () => "#chart/galaxy", move: { drag: [220, 40], wheel: 240 } },
  {
    id: "04-system",
    words: "The Solar System, as measured, moving in real time",
    secs: 6,
    hash: (c) => `#chart/system/${enc(c.sys)}~system`,
    seen: "Tilted",
    play: true,
  },
  { id: "05-sizes", words: "Every world to scale", secs: 4, hash: (c) => worldLink(c, "body:2", "compare"), keepLayers: true },
  { id: "06a-jupiter", words: "Giants coloured by their own gases", secs: 3, hash: (c) => worldLink(c, "body:4"), seen: "Free", settleMs: 12000, move: { drag: [120, 0] } },
  { id: "06b-neptune", words: "Giants coloured by their own gases", secs: 2.5, hash: (c) => worldLink(c, "body:7"), seen: "Free", settleMs: 12000, move: { drag: [90, 0] } },
  { id: "07-phobos", words: "Small worlds, lumpy and cratered", secs: 4, hash: (c) => worldLink(c, "body:3/body:0"), seen: "Free", move: { drag: [260, 30] } },
  {
    id: "08-earth-from-moon",
    words: "Earth from the Moon, where it truly is",
    secs: 5,
    // Two days before the new Moon of 9 Dec 2026 (00:50 UTC) Earth is nearly full from the Moon; on the ladder's date
    // (two days past full Moon) it was a thin crescent beside the Sun.
    date: "2026-12-07T00:00:00Z",
    // The Moon's "In space" view (PR 1066): the system's 3D view in True centred on the Moon, the rest of the system
    // drawn where it truly is; the camera turned to Earth through the screen command door.
    hash: (c) => worldLink(c, "body:2/body:0", "system"),
    async prepare(page, ctx) {
      await page.evaluate((a) => globalThis.sse?.drive?.("camera", { address: a, move: "look-at" }), `${ctx.sys}/body:2`).catch(() => {});
      await page.waitForFunction(() => /Earth:\d/.test(document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-rest") ?? ""), null, { timeout: 60000 }).catch(() => {});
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
    // The lander's flight in over the Himalaya to Kala Patthar, filmed on picture time; the shot ends as it touches
    // down. Not the landing itself: Land puts the eye beside the lander, facing it (east), at human height, which read
    // as a dull hillside with a dark lump (Alex 13 Dec). The flight's last stretch looks east, towards Everest (ESE).
    hash: (c) => worldLink(c, "body:2", "surface", "site=27.996,86.828&time=dawn"),
    async prepare(page) {
      const want = [27.996, 86.828];
      await page
        .waitForFunction(([la, lo]) => {
          const [a, b] = (document.querySelector("[data-surface]")?.getAttribute("data-site") ?? "").split(",").map(Number);
          return Math.abs(a - la) < 0.006 && Math.abs(b - lo) < 0.006;
        }, want, { timeout: 60000 })
        .catch(() => {});
      await page.locator("[data-land]:not([disabled])").first().waitFor({ timeout: 300000 });
    },
    async film(f) {
      const phase = () => f.page.locator("[data-surface]").first().getAttribute("data-phase", { timeout: 1000 }).catch(() => null);
      // Picture time is held, so the flight starts only as frames are taken: press Land, wait while the ground is read.
      await f.page.locator("[data-land]:not([disabled])").first().click({ timeout: 30000 });
      await f.page.waitForFunction(() => ["flying", "down"].includes(document.querySelector("[data-surface]")?.getAttribute("data-phase") ?? ""), null, { timeout: 300000 });
      if ((await phase()) !== "flying") throw new Error("Land went straight down: no flight to film");
      await f.alone();
      f.beat("Load packs: real NASA heights for our own Solar System");
      // Exposure held from 6 s in: Auto (and Human eye, which adapts too) re-meters as the bright sky comes into view
      // and the picture drops dark for two seconds (runs 6, 7). Manual keeps the shutter Auto had over the lit ground
      // (the coordinator's call, 15 Dec). The first 6 s, still metering, are for the cut to trim.
      await f.hold(6);
      await setCamera(f.page, "Manual");
      await f.until(async () => (await phase()) !== "flying", 120);
      f.dropLast?.();
    },
  },
  {
    id: "11b-everest-midday",
    spare: true,
    // The same flight with the sun up: a check on whether ice reads white and the relief shows in direct light
    // (ground materials thread, 15 Dec), against the dawn take where all is in Everest's shadow.
    words: "Load packs: real NASA heights for our own Solar System",
    // The lander's flight in over the Himalaya to Kala Patthar, filmed on picture time; the shot ends as it touches
    // down. Not the landing itself: Land puts the eye beside the lander, facing it (east), at human height, which read
    // as a dull hillside with a dark lump (Alex 13 Dec). The flight's last stretch looks east, towards Everest (ESE).
    hash: (c) => worldLink(c, "body:2", "surface", "site=27.996,86.828&time=midday"),
    async prepare(page) {
      const want = [27.996, 86.828];
      await page
        .waitForFunction(([la, lo]) => {
          const [a, b] = (document.querySelector("[data-surface]")?.getAttribute("data-site") ?? "").split(",").map(Number);
          return Math.abs(a - la) < 0.006 && Math.abs(b - lo) < 0.006;
        }, want, { timeout: 60000 })
        .catch(() => {});
      await page.locator("[data-land]:not([disabled])").first().waitFor({ timeout: 300000 });
    },
    async film(f) {
      const phase = () => f.page.locator("[data-surface]").first().getAttribute("data-phase", { timeout: 1000 }).catch(() => null);
      // Picture time is held, so the flight starts only as frames are taken: press Land, wait while the ground is read.
      await f.page.locator("[data-land]:not([disabled])").first().click({ timeout: 30000 });
      await f.page.waitForFunction(() => ["flying", "down"].includes(document.querySelector("[data-surface]")?.getAttribute("data-phase") ?? ""), null, { timeout: 300000 });
      if ((await phase()) !== "flying") throw new Error("Land went straight down: no flight to film");
      await f.alone();
      f.beat("Load packs: real NASA heights for our own Solar System");
      // Exposure held from 6 s in: Auto (and Human eye, which adapts too) re-meters as the bright sky comes into view
      // and the picture drops dark for two seconds (runs 6, 7). Manual keeps the shutter Auto had over the lit ground
      // (the coordinator's call, 15 Dec). The first 6 s, still metering, are for the cut to trim.
      await f.hold(6);
      await setCamera(f.page, "Manual");
      await f.until(async () => (await phase()) !== "flying", 120);
      f.dropLast?.();
    },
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
      // The place picker's map draws the flight computer's course (PR 1125); a press on a world's pin picks it.
      const map = page.locator("[data-pick-map]").first();
      await page.locator("[data-pick-map] [data-course], [data-pick-map][data-course]").first().waitFor({ timeout: 60000 });
      await d.hold(1200);
      const pin = map.locator("button.pin[data-body$='/body:4']").first();
      if (await pin.count()) {
        await d.click(pin);
        await page.waitForFunction(() => /body:4$/.test(document.querySelector("[data-pick-map]")?.getAttribute("data-pick-map") ?? ""), null, { timeout: 30000 }).catch(() => {});
        await page.locator("[data-pick-map] [data-course], [data-pick-map][data-course]").first().waitFor({ timeout: 60000 }).catch(() => {});
      }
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
    // toCaveMouth lands 60 m west of a skylight (PR 1173), facing east with the lander between. Drone lifts the eye
    // over the lander; a short drag down and left tilts the view onto the pit, 23 m north (caves thread, 13 Dec).
    // Pinned (cave thread, 16 Dec) to run 9's pit chain (opening -0.2715,-47.4985), landing 60 m west, so later films
    // compare like for like even when the survey's pick moves (it moved between runs 8 and 9). toCaveMouth still finds one.
    prepare: (page, ctx, rec) => toCaveSite(page, ctx, rec, RUN9_CAVE),
    ready: caveReady,
    settleMs: 8000,
    move: { drag: [-60, 200] },
  },
  {
    // The same pit at dusk (sun about 7 degrees up): the caves thread's low-sun test of the walls and floors.
    id: "18b-cave-mouth-dusk",
    spare: true,
    words: "Caves to find and explore",
    secs: 4,
    hash: (c) => worldLink(c, "body:2/body:0", "body"),
    prepare: (page, ctx, rec) => toCaveSite(page, ctx, rec, RUN9_CAVE, "dusk"),
    ready: caveReady,
    settleMs: 8000,
    move: { drag: [-60, 200] },
  },
  // Run 8's skylight, pinned (the survey's pick moved after PR 1168), so the cave thread can compare like for like.
  ...["midday", "dusk"].map((time) => ({
    id: `18p-cave-run8-${time}`,
    spare: true,
    words: "Caves to find and explore",
    secs: 4,
    hash: (c) => worldLink(c, "body:2/body:0", "body"),
    prepare: (page, ctx, rec) => toCaveSite(page, ctx, rec, "2.2279,96.2141", time),
    ready: caveReady,
    settleMs: 8000,
    move: { drag: [-60, 200] },
  })),
];

/** The end card's words. */
export const END_CARD = { title: "Star System Explorer 4", line: "alpha · v4.starsystemx.com", secs: 4 };
