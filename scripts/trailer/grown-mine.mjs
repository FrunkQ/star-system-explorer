// A mine before and after its base grows (BM8), in True: the same two views of its pit each time. To look at, never a gate.
//
//   node scripts/trailer/grown-mine.mjs --screens <dir> [--channel chrome] [--headed] [--people 30] [--rooms 40] [--times midday,dawn] [--views over,edge] [--style True] [--scale 1]
//
// Needs the built shell (scripts/build-shell.sh) or --base <address>. On AC-ProArt: --channel chrome --headed.
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { desk, go, kernelAsk, more, view } from "../../tests/ui/nav.mjs";
import { drive } from "../../tests/ui/harness.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const arg = (name, or) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : or);
const flag = (name) => process.argv.includes(`--${name}`);
const dir = arg("screens", "/tmp/grown-mine");
const [people, rooms, scale] = [Number(arg("people", "30")), Number(arg("rooms", "40")), Number(arg("scale", "1"))];
mkdirSync(dir, { recursive: true });
let server = null;
let base = arg("base", null);
if (!base) {
  const port = 9800 + Math.floor(Math.random() * 90);
  server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 500));
  base = `http://localhost:${port}/`;
}
const S = "[data-surface]";
const channel = arg("channel", null);
const browser = await chromium.launch({ headless: !flag("headed"), ...(channel ? { channel } : {}), args: channel ? ["--force_high_performance_gpu", "--enable-unsafe-webgpu"] : [] });
const gm = await (await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: scale })).newPage();
gm.on("pageerror", (e) => console.log(`page error: ${e.message}`));
const workers = [];
gm.on("worker", (w) => workers.push(w));
const say = (...x) => console.log(new Date().toISOString().slice(11, 19), ...x);
try {
  await gm.goto(base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  if (await gm.locator('[data-door="sol"]').count()) await gm.locator('[data-door="sol"]').click();
  else (await go(gm, "system"), await more(gm, "Start sheet"), await gm.locator('[data-door="sol"]').click());
  await view(gm, "View style", "Chart").catch(() => {});
  await gm.locator('.area-chart .body[aria-label^="Mars"]').first().locator(".hit").click({ timeout: 60000 });
  await go(gm, "surface");
  const map = gm.locator(`${S} [data-site-map]`);
  await map.waitFor({ timeout: 90000 });
  const b = await map.boundingBox();
  await map.click({ position: { x: (160 / 360) * b.width, y: 0.5 * b.height } });
  await gm.waitForSelector(`${S}:not([data-verdict=''])`, { timeout: 60000 });
  await gm.locator("[data-land]").click();
  await gm.waitForSelector(`${S}[data-phase='flying'], ${S}[data-phase='down']`, { timeout: 60000 });
  if ((await gm.locator(S).getAttribute("data-phase")) === "flying") await gm.locator("[data-skip]").click();
  await gm.waitForSelector(`${S}[data-phase='down']`, { timeout: 60000 });
  await gm.locator("[data-put-here]").click();
  await gm.locator("[data-construct-make]").click();
  const maker = gm.locator("[data-base-maker]");
  await maker.locator("[data-base-people]").fill(String(people), { timeout: 90000 });
  await maker.locator("[data-base-purpose]").selectOption("mining");
  await gm.waitForFunction(() => /out of a pit/i.test(document.querySelector("[data-base-why]")?.textContent ?? ""), undefined, { timeout: 90000 });
  await maker.locator("[data-base-name]").fill("Deep Cut");
  await maker.locator("[data-base-put]").click();
  await maker.waitFor({ state: "hidden", timeout: 120000 });
  const mars = decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[^/]+\/body:[\w@-]+/)[0];
  const own = [workers.find((w) => /kernel/.test(w.url()))];
  const works = async () => (await kernelAsk(own, { op: "groundworks_on", world: mars })).groundworks;
  const at = (g) => g.shape.line[0];
  const first = await works();
  const [pit, tip] = ["mine pit", "spoil tip"].map((k) => first.find((g) => g.kind === k));
  const reach = (gs) => Math.max(...gs.filter((g) => g.kind === "mine pit").map((g) => g.shape.half_width_m + g.shape.side_m));
  const M = 111195 * 0.532; // metres in a degree on Mars
  const r = reach(first);
  // From the side away from the tip, so that both are in the picture; the same places before and after.
  const away = Math.atan2(at(pit)[0] - at(tip)[0], at(pit)[1] - at(tip)[1]);
  const times = arg("times", "midday,dawn").split(",");
  const views = [
    { id: "over", back: 2.2, height_m: 2.3 * r, pitch_deg: -42 },
    { id: "edge", back: 1.75, height_m: 0.45 * r, pitch_deg: -20 },
  ].filter((v) => arg("views", "over,edge").split(",").includes(v.id));
  const shoot = async (when) => {
    for (const time of times) for (const v of views) {
      const [lat_deg, lon_deg] = [at(pit)[0] + (v.back * r * Math.sin(away)) / M, at(pit)[1] + (v.back * r * Math.cos(away)) / M];
      const heading_deg = (((Math.atan2(-Math.cos(away), -Math.sin(away)) * 180) / Math.PI) + 360) % 360;
      await drive(gm, "place", { place: { scale: "world", system: mars.split("/").slice(0, 2).join("/"), world: mars, screen: "surface", site: { lat_deg, lon_deg, time, arrive: { height_m: v.height_m, heading_deg, pitch_deg: v.pitch_deg } } } });
      await gm.waitForTimeout(1500);
      await gm.waitForSelector(`${S}[data-phase='down']`, { timeout: 90000 });
      const style = arg("style", "True");
      if ((await gm.locator(S).getAttribute("data-look")) !== style.toLowerCase()) await view(gm, "View style", style);
      await gm.waitForFunction(() => Number(document.querySelector("[data-surface]")?.getAttribute("data-built")) > 0, undefined, { timeout: 180000 });
      await gm.waitForSelector(`${S}[data-ground-still]`, { timeout: 120000 }).catch(() => say("the ground is still baking"));
      await gm.waitForTimeout(Number(arg("rest", "4000")));
      await gm.screenshot({ path: `${dir}/${v.id}-${time}-${when}.png` });
      say(`${v.id}-${time}-${when}`);
    }
  };
  const deep = (gs) => gs.filter((g) => g.kind === "mine pit").reduce((t, g) => t - g.shape.change.by_m, 0);
  say(`pit ${deep(first).toFixed(1)} m deep, ${(2 * r).toFixed(0)} m across`);
  await shoot("before");

  await go(gm, "constructs");
  await gm.locator("[data-construct]", { has: gm.locator("b", { hasText: /^Deep Cut$/ }) }).click();
  await desk(gm, "Edit");
  await gm.locator("[data-blocks-toggle]").click({ timeout: 30000 });
  const blocks = gm.locator("[data-base-blocks]");
  const plan = blocks.locator("[data-floor-svg]");
  await blocks.locator(`[data-block="${arg("room", "room-quarters")}"]`).click();
  const p = await plan.boundingBox();
  await gm.keyboard.down("Shift");
  for (let i = 0; i < rooms; i++) await plan.click({ position: { x: p.width * (0.1 + 0.02 * (i % 6)), y: p.height * (0.1 + 0.02 * Math.floor(i / 6)) } });
  await gm.keyboard.up("Shift");
  await blocks.locator("[data-blocks-keep]").click();
  await gm.locator("[data-blocks-said]").waitFor({ timeout: 90000 });
  say(await gm.locator("[data-blocks-said]").innerText());
  await gm.screenshot({ path: `${dir}/kept.png` });
  await gm.evaluate(() => getSelection()?.removeAllRanges());
  await desk(gm, "Explore");
  const now = await works();
  say(`pit ${deep(now).toFixed(1)} m deep, ${(2 * reach(now)).toFixed(0)} m across`);
  await shoot("after");
  say("done");
} catch (e) {
  say(String(e.message).split("\n").slice(0, 4).join(" | "));
  await gm.screenshot({ path: `${dir}/failed.png` }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  server?.kill();
}
