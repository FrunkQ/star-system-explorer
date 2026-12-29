// Bases seen in True, on the ground: for each world and look below, land, have a base laid out, put it down beside the
// walker and photograph it on foot and from the drone, by day, at dusk and at night. For people to look at, never a gate.
//
//   node scripts/trailer/bases.mjs --screens <dir> [--channel chrome] [--headed] [--only mars,moon] [--scale 1]
//
// --style shows another view (Wireframe is quick, to try the script). Needs the built shell (scripts/build-shell.sh) or --base <address>. On AC-ProArt: --channel chrome --headed, so the
// pictures are drawn by the RTX 4070 through WebGPU.
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { go, more, view } from "../../tests/ui/nav.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const arg = (name, or) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : or);
const flag = (name) => process.argv.includes(`--${name}`);
const dir = arg("screens", "/tmp/bases");
const only = arg("only", "")?.split(",").filter(Boolean);
const style = arg("style", "True");
const scale = Number(arg("scale", "1"));
mkdirSync(dir, { recursive: true });

const SHOOTS = [
  { id: "mars", world: "Mars", lat: 0, lon: -20, people: 30 },
  { id: "mars-hideout", world: "Mars", lat: 0, lon: -20, people: 40, purpose: "hideout" },
  { id: "mars-coral", world: "Mars", lat: 0, lon: -20, people: 20, style: "coral" },
  { id: "earth", world: "Earth", lat: 38, lon: -98, people: 40 },
  { id: "earth-crystal", world: "Earth", lat: 38, lon: -98, people: 20, style: "crystal" },
  { id: "earth-shell", world: "Earth", lat: 38, lon: -98, people: 20, style: "shell" },
  { id: "mars-dome", world: "Mars", lat: 0, lon: -20, people: 40, dome: true },
  { id: "earth-grown", world: "Earth", lat: 38, lon: -98, people: 20, style: "grown" },
];

let server = null;
let base = arg("base", null);
if (!base) {
  const port = 9800 + Math.floor(Math.random() * 90);
  server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 500));
  base = `http://localhost:${port}/`;
}
const S = "[data-surface]";

async function shoot(browser, s) {
  const gm = await (await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: scale })).newPage();
  gm.on("pageerror", (e) => console.log(`${s.id}: page error: ${e.message}`));
  gm.on("console", (m) => m.type() === "error" && console.log(`${s.id}: ${m.text().slice(0, 300)}`));
  try {
    await gm.goto(base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
    if (await gm.locator('[data-door="sol"]').count()) await gm.locator('[data-door="sol"]').click();
    else (await go(gm, "system"), await more(gm, "Start sheet"), await gm.locator('[data-door="sol"]').click());
    await view(gm, "View style", "Chart").catch(() => {});
    await gm.locator(`.area-chart .body[aria-label^="${s.world}"]`).first().locator(".hit").click({ timeout: 60000 });
    await go(gm, "surface");
    const map = gm.locator(`${S} [data-site-map]`);
    await map.waitFor({ timeout: 90000 });
    const b = await map.boundingBox();
    await map.click({ position: { x: ((s.lon + 180) / 360) * b.width, y: ((90 - s.lat) / 180) * b.height } });
    await gm.waitForSelector(`${S}:not([data-verdict=''])`, { timeout: 60000 });
    await gm.locator("[data-land]").click();
    await gm.waitForSelector(`${S}[data-phase='flying'], ${S}[data-phase='down']`, { timeout: 60000 });
    if ((await gm.locator(S).getAttribute("data-phase")) === "flying") await gm.locator("[data-skip]").click();
    await gm.waitForSelector(`${S}[data-phase='down']`, { timeout: 60000 });

    await gm.locator("[data-put-here]").click();
    await gm.locator("[data-construct-make]").click();
    const maker = gm.locator("[data-base-maker]");
    await maker.locator("[data-base-picture]").waitFor({ timeout: 90000 });
    if (s.purpose) await maker.locator("[data-base-purpose]").selectOption(s.purpose);
    await maker.locator("[data-base-people]").fill(String(s.people));
    if (s.dome) await maker.locator("[data-base-dome]").check();
    if (s.style) await maker.locator("[data-base-style]").selectOption(s.style);
    await gm.waitForTimeout(4000);
    await gm.screenshot({ path: `${dir}/${s.id}-0-maker.png` });
    const pieces = await maker.locator("[data-base-picture]").getAttribute("data-pieces");
    await maker.locator("[data-base-put]").click();
    await maker.waitFor({ state: "hidden", timeout: 120000 });
    await view(gm, "View style", style);
    await gm.waitForSelector(`${S}[data-built='${pieces}']`, { timeout: 180000 });

    const at = async () => (await gm.locator(S).getAttribute("data-walk")).split(",").map(Number);
    const ground = gm.locator(`${S} [role="application"]`).first();
    const hold = async (keys, ms) => {
      await ground.focus();
      for (const k of keys) await gm.keyboard.down(k);
      await gm.waitForTimeout(ms);
      for (const k of [...keys].reverse()) await gm.keyboard.up(k);
      await gm.waitForTimeout(250);
    };
    // The heading is read off a short walk, then turned (1.4 rad a second) until it is the one asked for.
    const face = async (yaw) => {
      for (let i = 0; i < 7; i++) {
        const [x0, y0] = await at();
        await hold(["ArrowUp"], 450);
        const [x1, y1] = await at();
        if (Math.hypot(x1 - x0, y1 - y0) < 0.3) continue;
        const off = Math.atan2(Math.sin(yaw - Math.atan2(y1 - y0, x1 - x0)), Math.cos(yaw - Math.atan2(y1 - y0, x1 - x0)));
        if (Math.abs(off) < 0.08) return;
        await hold([off > 0 ? "ArrowLeft" : "ArrowRight"], (Math.abs(off) / 1.4) * 1000);
      }
    };
    const to = async (x, y) => {
      for (let i = 0; i < 30; i++) {
        const [a, b] = await at();
        const d = Math.hypot(x - a, y - b);
        if (d < 6) return;
        await face(Math.atan2(y - b, x - a));
        const [c, e] = await at();
        await hold(["ArrowUp"], Math.min(6000, (Math.hypot(x - c, y - e) / 14) * 1000));
      }
    };
    const still = async () => {
      await gm.waitForSelector(`${S}[data-ground-still]`, { timeout: 60000 }).catch(() => console.log(`${s.id}: the ground is still baking`));
      await gm.waitForTimeout(2500);
    };
    const snap = async (name) => (await still(), await gm.screenshot({ path: `${dir}/${s.id}-${name}.png` }), console.log(`${s.id}-${name} at ${await at()}`));
    // Which part of the day: its presets are in the time box.
    const time = async (id) => {
      const t = gm.locator(`[data-time="${id}"]`).first();
      if (!(await t.isVisible())) await gm.locator("[data-ground-time], [data-hours-open]").first().click({ timeout: 3000 }).catch(() => {});
      await t.click({ timeout: 5000 }).catch(() => console.log(`${s.id}: no way to set ${id}`));
    };
    const drone = gm.locator("[data-walk-pad] [data-drone]");
    await snap("1-arrived");
    await time("dawn");
    await drone.check({ timeout: 15000 }).catch(() => console.log(`${s.id}: no drone switch in sight`));
    // Where the base stands: it may have gone to leveller ground than was asked for.
    const [bx, by] = (await gm.locator(S).getAttribute("data-built-at")).split(",").map(Number);
    const beside = async (east, north) => (await to(bx + east, by + north), await face(Math.atan2(-north, -east)));
    await beside(-75, -75);
    await snap("2-drone");
    await beside(-55, 25);
    await snap("3-drone-near");
    await time("dusk");
    await snap("4-dusk");
    await time("night");
    await snap("5-night");
    await time("midday");
    await drone.uncheck().catch(() => {});
    await beside(-50, -30);
    await snap("6-on-foot");
  } catch (e) {
    console.log(`${s.id}: ${String(e.message).split("\n")[0]}`);
    await gm.screenshot({ path: `${dir}/${s.id}-failed.png` }).catch(() => {});
  } finally {
    await gm.context().close();
  }
}

const channel = arg("channel", null);
const browser = await chromium.launch({ headless: !flag("headed"), ...(channel ? { channel } : {}), args: channel ? ["--force_high_performance_gpu", "--enable-unsafe-webgpu"] : [] });
try {
  for (const s of SHOOTS.filter((x) => !only.length || only.includes(x.id))) await shoot(browser, s);
} finally {
  await browser.close();
  server?.kill();
}
