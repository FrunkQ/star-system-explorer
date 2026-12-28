// Films a dive over a world's ground for the fresh-eyes critics (handover/fresh-eyes.md): the eye comes down over one
// spot through a list of heights, and at each the picture is taken once the ground has finished sharpening. The frames
// are named 01, 02, ... and nothing else, so a critic is told nothing by them; what was filmed goes to the log.
//
// Usage: node scripts/trailer/fresh-eyes.mjs --out DIR [--base http://localhost:8123/] [--body mars] [--site -7.4,-70]
//   [--time dusk | --hour 16] [--heading 0] [--pitch -9] [--heights 3000,1600,900,500,270,150,80,40,20,10,5,2] [--gpu]
// --gpu is for Chrome on Alex's PC, with no window unless --window asks for one. Without it a software renderer draws, at a coarse size: fine for finding a view and
// for a fault that is plainly in the scene, never for judging sharpness (round 2 in handover/fresh-eyes.md).
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { GPU_ARGS } from "./match-frame.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const gpu = process.argv.includes("--gpu");
const out = arg("out");
if (!out) throw new Error("say where the frames go: --out DIR");
const [lat, lon] = arg("site", "-7.4,-70").split(",").map(Number);
const heights = arg("heights", "3000,1600,900,500,270,150,80,40,20,10,5,2").split(",").map(Number);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch(gpu ? { channel: "chrome", headless: !process.argv.includes("--window"), args: GPU_ARGS } : {});
try {
  const page = await (await browser.newContext({ viewport: { width: 1720, height: 1000 } })).newPage();
  page.on("pageerror", (e) => console.log("page error:", e.message));
  await page.goto(arg("base", "http://localhost:8123/"));
  await page.locator('[data-door="sol"]:not([disabled])').click({ timeout: 90000 });
  await page.waitForFunction(() => /system\//.test(location.hash), null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  const system = await page.evaluate(() => decodeURIComponent(location.hash).match(/system\/([^~?]+)/)[1]);
  await page.evaluate((place) => void globalThis.sse.drive("place", { place }), {
    scale: "world",
    system,
    world: `${system}/body:${arg("body", "mars")}`,
    screen: "surface",
    site: { lat_deg: lat, lon_deg: lon, time: arg("hour") ? "midday" : arg("time", "dusk"), arrive: { height_m: heights[0], heading_deg: Number(arg("heading", "0")), pitch_deg: Number(arg("pitch", "-9")) } },
  });
  const land = page.locator("[data-surface]").last();
  await land.locator("xpath=self::*[@data-arrived='yes']").waitFor({ timeout: 120000 });
  await page.addStyleTag({ content: "body *:not(canvas){visibility:hidden !important} [data-surface] canvas{visibility:visible !important}" });
  const box = await land.locator(".stage").first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // An hour between the presets (17.5 is dusk): the clock's own slider, from noon.
  const hour = Number(arg("hour", "NaN"));
  if (Number.isFinite(hour)) {
    await land.locator("[data-hour]").first().evaluate((el, by) => {
      const to = Number(el.value) + by;
      el.value = String(to > Number(el.max) ? to - 24 : to);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, hour - 12);
    await page.waitForTimeout(1500);
    console.log(`the hour: ${await land.locator("[data-local-time]").first().textContent()}`);
  }
  const height = async () => Number(await land.getAttribute("data-hover-m"));
  let last;
  for (const [i, h] of heights.entries()) {
    for (let k = 0; k < 200 && (await height()) > h * 1.05; k++) {
      await page.mouse.wheel(0, -60);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(700);
    // Done when the finer ground is all in and the picture itself has finished sharpening at rest (its quality reads
    // "...|sharp|32"), for a whole second: late ground starts the sharpening again. Asked in the page, since the interface
    // is hidden here and a locator would wait for it to be visible.
    const done = () => page.waitForFunction(() => {
      const s = [...document.querySelectorAll("[data-surface]")].at(-1);
      const done = s?.hasAttribute("data-ground-still") && /\|sharp\|/.test(s.querySelector("canvas")?.dataset.quality ?? "");
      globalThis.__sharpSince = done ? (globalThis.__sharpSince ?? performance.now()) : undefined;
      return done && performance.now() - globalThis.__sharpSince > 1000;
    }, null, { timeout: gpu ? 60000 : 8000 }).then(() => "sharp", () => "still sharpening");
    const file = `${out}/${String(i + 1).padStart(2, "0")}.png`;
    const quality = () => land.locator("canvas").first().getAttribute("data-quality");
    // Taking the picture can itself start the sharpening again, and then it holds the rough frame: take it again.
    let sharp = "";
    let shot;
    for (let k = 0; k < 8; k++) {
      await page.evaluate(() => delete globalThis.__sharpSince);
      sharp = await done();
      shot = await page.screenshot({ clip: box });
      // The marks can still be the height before's: a picture the same as the last one is not taken yet.
      const again = last?.equals(shot);
      if (!again && (sharp !== "sharp" || /\|sharp\|/.test((await quality()) ?? ""))) break;
      sharp = again ? "the same picture as the one before" : "taken while sharpening";
    }
    writeFileSync(file, shot);
    last = shot;
    console.log(`${file}: ${await height()} m up, ${sharp}, ${await quality()}`);
  }
} finally {
  await browser.close();
}
