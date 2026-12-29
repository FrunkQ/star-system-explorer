// Films a star's life from the ground of one of its worlds (GD1): one place that stays put, one picture for each of Look
// ahead's own steps, in True with the interface hidden.
// Usage (after scripts/build-shell.sh): node scripts/trailer/ground-ages.mjs --out <dir> [--starter varrow] [--world ixora]
//   [--gyr 45] [--steps 0,20,40-60,121*90 (those steps, 90 pictures of the last; all of them once when left out)]
//   [--quality full|ultra (held there: on Auto a busy computer drops to Light and the trees go)]
//   [--seed lantern (a campaign of its own from this seed, as New campaign makes; the sample when left out)]
//   [--between 2-12*20,70-121*3 (first give the look ahead so many more dates between each two of those steps, evenly; 2-3*20^3 crowds them to the start; --steps then counts the longer list, printed with --list)]
//   [--clock 0.016667 (the waves, the cloud and the flames move on by this many seconds from each picture to the next; held still when left out)]
//   [--sharp 8 (each picture is the mean of at least so many, each shifted by part of a pixel, which smooths its edges; 0 takes it at once)]
//   [--lives 0.02 (the star's surface boils on by this share of a cell's life from each picture to the next; held still when left out)] [--list (print the steps and stop)]
//   [--falls 14.2 (a belt of rock starts to fall on the dead star when it is this old, Gyr, and its light passes the gas over it: the dwarf takes a colour)]
//   [--at lat,lon,heading (stand here; found by "Stand on a shore" when left out, and printed)] [--time dawn|midday|dusk]
//   [--pitch 4] [--eye 1.7 (how high the eye stands, m: from some way up the whole basin shows)] [--look true|as-is] [--width 1280] [--height 800] [--gpu]
//   [--scale 2 (this many pixels for each point of the page, so the picture is that many times the width and height, and the stars, sized in points, keep their size)]
// Writes step-<n>.jpg (step-<n>-<k>.jpg for the pictures of a repeated step) and steps.json (each step's words, age and what is left there). A picture is taken once the page
// marks it whole for that date ([data-then="<age>"][data-land-whole=whole]).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { mintUniverse } from "../../packages/ui-contract/src/universe-id.ts";
import { chromium, drive, serve, startAt } from "../../tests/ui/harness.mjs";

const { values: v } = parseArgs({
  options: {
    out: { type: "string" }, starter: { type: "string", default: "varrow" }, world: { type: "string", default: "ixora" }, gyr: { type: "string", default: "45" },
    steps: { type: "string" }, list: { type: "boolean", default: false }, at: { type: "string" }, time: { type: "string", default: "dusk" }, pitch: { type: "string", default: "4" }, eye: { type: "string", default: "1.7" },
    look: { type: "string", default: "true" }, width: { type: "string", default: "1280" }, height: { type: "string", default: "800" }, scale: { type: "string", default: "1" }, gpu: { type: "boolean", default: false }, sharp: { type: "string", default: "8" }, falls: { type: "string" }, lives: { type: "string", default: "0" },
    seed: { type: "string" }, quality: { type: "string", default: "full" }, between: { type: "string" }, clock: { type: "string", default: "0" },
  },
});
if (!v.out) throw new Error("--out <dir> is needed");
mkdirSync(v.out, { recursive: true });
const viewport = { width: Number(v.width), height: Number(v.height) };
const t0 = Date.now();
const say = (...x) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`, ...x);

/**
 * The end shot's coloured white dwarf: this film's own Varrow has a belt of rock, stirred up when the star is `gyr` old,
 * and the star's light passes the gas over it (the step Orac adds; as shipped no star's light does). Put into the packs as
 * the page reads them, so nothing of it is in the app.
 */
async function feedTheDwarf(page, gyr) {
  const YEAR = 31557600, AU = 149597870700, SRC = "authored";
  const { present_s } = JSON.parse(readFileSync(new URL("../../packs/base-cosmology/pack.json", import.meta.url), "utf8")).provides.other.cosmology.params;
  const reading = (file, change) => page.route(`**/packs/${file}`, async (route) => {
    const answer = await route.fetch();
    const doc = await answer.json();
    change(doc);
    await route.fulfill({ response: answer, json: doc });
  });
  await reading("base-starters.json", (doc) => {
    const { bodies } = doc.provides.other.systems[v.starter];
    const age_gyr = bodies[0].values["system.age_gyr"].v;
    const say = (x, unit) => ({ v: x, unit, src: SRC });
    bodies.push({
      id: "scree", name: "Scree", kind: "belt", host: bodies[0].id,
      values: {
        "body.mass": say(2.99e23, "kg"), "body.radius_inner": say(2.6 * AU, "m"), "body.radius_outer": say(3.4 * AU, "m"),
        "belt.disturbed": say(Math.round(present_s + (gyr - age_gyr) * 1e9 * YEAR), "s"),
      },
    });
  });
  await reading("base-light.json", (doc) => {
    const flow = doc.provides.flows.find((f) => f.id === "sse.base-light.surface-colour");
    flow.nodes.push({ id: "gas", atom: "sse.gas.light_through" });
    flow.wires = flow.wires.filter((w) => w.to !== "seen.light").concat(
      [["waves.wavelengths", "gas.wavelengths"], ["glow.B", "gas.light"], ["air.layer", "gas.layer"], ["gas.light", "seen.light"]].map(([from, to]) => ({ from, to })),
    );
  });
}

const server = await serve();
const browser = await chromium.launch(v.gpu ? { channel: "chrome", args: ["--force_high_performance_gpu"] } : {});
try {
  const page = await (await browser.newContext({ viewport, deviceScaleFactor: Number(v.scale), reducedMotion: "reduce" })).newPage();
  page.on("pageerror", (e) => say("page error", e.message));
  await page.addInitScript((q) => localStorage.setItem("sse4.render.quality", q), v.quality);
  if (v.seed) await page.addInitScript((u) => localStorage.setItem("sse4.campaign.next-universe", u), JSON.stringify(mintUniverse(v.seed)));
  if (v.falls) await feedTheDwarf(page, Number(v.falls));
  await startAt(page, server.base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await drive(page, "starter", { id: v.starter });
  await page.locator(`[data-address*="sys:${v.starter}"]`).first().waitFor({ state: "attached", timeout: 120000 });
  const address = await page.locator(`[data-address$="${v.world}"]`).first().getAttribute("data-address");
  const system = address.slice(0, address.lastIndexOf("/"));

  await page.getByRole("button", { name: "Look ahead…" }).click();
  const panel = page.getByRole("group", { name: "Look ahead" });
  await panel.getByLabel("Target age in Gyr").fill(v.gyr);
  await panel.getByRole("button", { name: "Look ahead" }).click();
  await page.waitForSelector(".ahead[data-ahead=open]", { timeout: 60000 });
  const age = panel.getByLabel("Age shown");
  let last = Number(await age.getAttribute("max"));
  if (v.between) {
    const spans = v.between.split(",").map((s) => s.split(/[-*^]/).map(Number));
    const steps = last + spans.reduce((n, [from, to, more]) => n + (Math.min(to, last) - from) * more, 0);
    await panel.evaluate((e, detail) => e.dispatchEvent(new CustomEvent("sse-film-between", { detail })), spans);
    await page.waitForFunction((was) => Number(document.querySelector('[aria-label="Age shown"]')?.max ?? was) > was, last, { timeout: 600000 });
    last = Number(await age.getAttribute("max"));
    if (last !== steps) say("asked for", steps, "steps and has", last, "(dates that fell together are one)");
  }
  const words = async () => (await panel.locator(".scrub").innerText()).replace(/\s+/g, " ");
  if (v.list) {
    console.log(await panel.getByLabel("What happens").innerText());
    for (let i = 0; i <= last; i++) (await age.fill(String(i)), console.log(i, await words()));
  } else {
    say(address, "steps 0 to", last);
    const ground = page.locator("[data-surface]");
    if (v.at) {
      const [lat_deg, lon_deg, heading_deg] = v.at.split(",").map(Number);
      await drive(page, "place", { place: { scale: "world", system, world: address, screen: "surface", site: { lat_deg, lon_deg, time: v.time, arrive: { height_m: Number(v.eye), heading_deg, pitch_deg: Number(v.pitch) } } } });
    } else {
      await drive(page, "place", { place: { scale: "world", system, world: address, screen: "surface" } });
      await page.locator("[data-find-shore]").click({ timeout: 120000 });
    }
    await page.locator("[data-surface][data-phase=down]").waitFor({ timeout: 180000 });
    say("standing at", await ground.getAttribute("data-place"));
    if (v.look === "true" && (await ground.getAttribute("data-look")) !== "true") {
      await page.locator('[data-frame-chip="View style"]').click({ timeout: 60000 });
      await page.locator("[data-chip-tray]").getByRole("group", { name: "View style" }).getByRole("button", { name: "True", exact: true }).click({ timeout: 60000 });
      await page.waitForSelector("[data-surface][data-look='true']", { timeout: 60000 });
      await page.keyboard.press("Escape");
    }
    const slider = await age.elementHandle({ timeout: 180000 });
    const said = await panel.locator(".scrub").elementHandle({ timeout: 180000 });
    const note = await page.locator("[data-surface]").elementHandle({ timeout: 180000 });
    await page.evaluate(() => {
      const picture = document.querySelector("[data-surface] [data-ground]");
      picture.dataset.film = "";
      const style = document.createElement("style");
      style.textContent = `body * { visibility: hidden !important }
        [data-film] { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; max-width: none !important; max-height: none !important; background: #000; z-index: 99999 }
        [data-film] canvas, [data-film] .gone { visibility: visible !important }`;
      document.head.append(style);
    });
    const wanted = !v.steps ? Array.from({ length: last + 1 }, (_, i) => i) : v.steps.split(",").flatMap((s) => { const [span, times = "1"] = s.split("*"); const [a, b = a] = span.split("-").map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i).flatMap((n) => Array(Number(times)).fill(n)); });
    const steps = [];
    const lives = Number(v.lives);
    const clock = Number(v.clock);
    // The picture at rest is the mean of frames each shifted by part of a pixel (still.ts): that is what smooths its edges.
    const sharpened = (least) => {
      const canvas = document.querySelector("[data-surface] canvas[data-rest]");
      const whole = document.querySelector("[data-surface][data-land-whole=whole], [data-then-gone]");
      return !!whole && (!canvas || canvas.dataset.rest === "sharp" || (canvas.dataset.rest === "sharpening" && Number(canvas.dataset.quality?.split("|")[3] ?? 0) >= least));
    };
    for (const [k, i] of wanted.entries()) {
      await slider.evaluate((e, n) => { e.value = String(n); e.dispatchEvent(new Event("input", { bubbles: true })); }, i);
      if (lives > 0) await note.evaluate((e, to) => e.dispatchEvent(new CustomEvent("sse-film-star", { detail: to })), k * lives);
      await note.evaluate((e, to) => e.dispatchEvent(new CustomEvent("sse-film-clock", { detail: to })), k * clock);
      const whole = await page.locator("[data-surface][data-land-whole=whole], [data-then-gone]").first().waitFor({ state: "attached", timeout: 120000 }).then(() => true, () => false);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      // The stars come in after the ground, faint ones last: the first picture waits for them all, or they would seem to come out in the film.
      if (k === 0 && v.look === "true") await page.waitForSelector("[data-surface][data-true-sky=whole]", { state: "attached", timeout: 600000 });
      if (whole && Number(v.sharp) > 0) await page.waitForFunction(sharpened, Number(v.sharp), { timeout: 120000, polling: "raf" });
      writeFileSync(join(v.out, `step-${String(i).padStart(3, "0")}${wanted.filter((n) => n === i).length > 1 ? `-${String(k - wanted.indexOf(i)).padStart(3, "0")}` : ""}.jpg`), await page.screenshot({ type: "jpeg", quality: 92, timeout: 180000 }));
      const marks = await note.evaluate((e) => ({ age_myr: Number(e.dataset.then), sea_left: Number(e.dataset.thenSea), ground_k: Number(e.dataset.thenK) }));
      // The picture's own pixels: a drawing smaller than the page would only be enlarged.
      const drawn = await page.evaluate(() => { const c = [...document.querySelectorAll("[data-surface] canvas")].sort((a, b) => b.width - a.width)[0]; return c ? [c.width, c.height] : null; });
      const soft = !!drawn && (drawn[0] < viewport.width * Number(v.scale) || drawn[1] < viewport.height * Number(v.scale));
      steps.push({ step: i, ...(lives > 0 ? { star_lives: k * lives } : {}), ...(clock > 0 ? { clock_s: k * clock } : {}), words: (await said.textContent()).replace(/\s+/g, " ").trim(), ...marks, whole, drawn });
      say(i, whole ? "" : "NOT WHOLE", ...(soft ? [`DRAWN SMALL ${drawn.join("x")}`] : []), JSON.stringify(marks), steps.at(-1).words.slice(0, 90));
    }
    writeFileSync(join(v.out, `steps-${wanted[0]}.json`), JSON.stringify(steps, null, 1));
  }
} finally {
  await browser.close();
  server.kill();
}
