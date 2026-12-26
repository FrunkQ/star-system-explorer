// Films a star growing old in True: Look ahead's own steps, one picture each, at Real scale with the interface hidden.
// Usage (after scripts/build-shell.sh): node scripts/trailer/star-ages.mjs --out <dir> [--gyr 40] [--from 88] [--to 186]
//   [--notches 18] [--width 1280] [--height 800] [--scale 2 (sharper, the same framing)] [--every 1] [--gpu]
//   [--run (the ages as Run shows them, each picture standing for all the time to the next, so the surface's cells average
//   out; without it each picture is one moment, its cells sharp)]
//   [--orbits ixora (the worlds' orbit lines, and that world's name)]
//   [--starter varrow (a system the app brings, in place of Kestrel)] [--list (print the events and steps, film nothing)]
// Writes step-<n>.jpg and steps.json (each step's words and age). The sample system Kestrel: its star leaves the main
// sequence, swallows Ember, Sable and Tarn at about 29.1 Gyr, and ends a white dwarf. Several runs with their own
// --from and --to may share a folder: each writes steps-<from>.json.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { chromium, drive, serve, startAt } from "../../tests/ui/harness.mjs";

const { values: v } = parseArgs({
  options: {
    out: { type: "string" }, gyr: { type: "string", default: "40" }, from: { type: "string", default: "88" }, to: { type: "string", default: "186" },
    notches: { type: "string", default: "18" }, width: { type: "string", default: "1280" }, height: { type: "string", default: "800" }, gpu: { type: "boolean", default: false },
    starter: { type: "string" }, list: { type: "boolean", default: false }, every: { type: "string", default: "1" }, run: { type: "boolean", default: false }, scale: { type: "string", default: "1" }, orbits: { type: "string" },
  },
});
if (!v.out) throw new Error("--out <dir> is needed");
mkdirSync(v.out, { recursive: true });
const viewport = { width: Number(v.width), height: Number(v.height) };

const server = await serve();
const browser = await chromium.launch(v.gpu ? { channel: "chrome", args: ["--force_high_performance_gpu"] } : {});
try {
  const page = await (await browser.newContext({ viewport, deviceScaleFactor: Number(v.scale), reducedMotion: "reduce" })).newPage();
  if (v.orbits)
    await page.addInitScript(() => {
      const hud = { hud: true, hudOff: ["scale", "structure"] };
      localStorage.setItem("sse4.view", JSON.stringify({ style: "true", ...hud }));
      localStorage.setItem("sse4.hud.system", JSON.stringify(hud));
    });
  await startAt(page, server.base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  if (v.starter) {
    await drive(page, "starter", { id: v.starter });
    await page.locator(`[data-address*="sys:${v.starter}"]`).first().waitFor({ state: "attached", timeout: 120000 });
  }
  await page.getByRole("button", { name: "Look ahead…" }).click();
  const panel = page.getByRole("group", { name: "Look ahead" });
  await panel.getByLabel("Target age in Gyr").fill(v.gyr);
  await panel.getByRole("button", { name: "Look ahead" }).click();
  await page.waitForSelector(".ahead[data-ahead=open]", { timeout: 30000 });
  if (v.list) {
    const age = panel.getByLabel("Age shown");
    console.log(await panel.getByLabel("What happens").innerText());
    for (let i = 0; i <= Number(await age.getAttribute("max")); i++) {
      await age.fill(String(i));
      console.log(i, (await panel.locator(".scrub").innerText()).replace(/\s+/g, " "));
    }
  } else {
    // Pressed from the page: True may be on already, and a slow drawing never holds still for a real press.
    await page.getByRole("button", { name: "True", exact: true }).evaluate((b) => b.getAttribute("aria-pressed") === "true" || b.click());
    await page.locator("[data-star-live]").waitFor({ state: "attached", timeout: 120000 });
    await page.getByRole("button", { name: "Real", exact: true }).evaluate((b) => b.click());
    // Taken before the interface is hidden: a hidden control has no role to be found by.
    const slider = await panel.getByLabel("Age shown").elementHandle();
    const run = await panel.getByRole("button", { name: "Run", exact: true }).elementHandle();
    const words = await panel.locator(".scrub").elementHandle();
    await page.evaluate((named) => {
      const area = (c) => c.clientWidth * c.clientHeight;
      const picture = [...document.querySelectorAll("canvas")].sort((a, b) => area(b) - area(a))[0];
      picture.parentElement.dataset.film = "";
      const style = document.createElement("style");
      style.textContent = `body * { visibility: hidden !important }
        [data-film] { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; max-width: none !important; max-height: none !important; background: #000; z-index: 99999 }
        [data-film] canvas { visibility: visible !important }
        /* The view centres its worlds beside the card and above the camera bar: out of the way, the star is mid-frame. */
        .area-card, .camera-at { translate: -20000px 0 !important }
        ${named ? `[data-body$="${named}"] .name { visibility: visible !important; background: none !important; border: 0 !important; box-shadow: none !important; color: #e8e8e8 !important; font-style: normal !important; font-size: 27px !important; text-shadow: 0 0 3px #000, 0 0 3px #000 !important }` : ""}`;
      document.head.append(style);
      dispatchEvent(new Event("resize"));
    }, v.orbits ? `body:${v.orbits}` : null);
    // The Milky Way and its nebulae arrive after the view opens: from the first picture on they are all there.
    await page.locator('[data-true-sky="whole"]').first().waitFor({ state: "attached", timeout: 600000 });
    await page.waitForTimeout(1500);
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    for (let k = 0; k < Number(v.notches); k++) {
      await page.mouse.wheel(0, -100);
      await page.waitForTimeout(60);
    }
    const set = (n) => slider.evaluate((e, to) => { e.value = String(to); e.dispatchEvent(new Event("input", { bubbles: true })); }, n);
    const steps = [];
    if (v.run) {
      // Run, with the picture's clock held: the pictures are Run's own, and the slider still says which.
      await set(Number(v.from));
      await page.evaluate(() => globalThis.ssePictureTime.hold());
      await run.evaluate((b) => b.click());
      // A moment for the first picture to be drawn as Run's.
      await page.evaluate(() => globalThis.ssePictureTime.step(1));
      await page.waitForTimeout(1500);
    }
    const shoot = () => page.screenshot({ type: "jpeg", quality: 92 });
    for (let i = Number(v.from); i <= Number(v.to); i += Number(v.every)) {
      if (!v.run) await set(i);
      else while (Number(await slider.evaluate((e) => e.value)) < i) await page.evaluate(() => globalThis.ssePictureTime.step(25));
      await page.waitForTimeout(500);
      // The surface's cells come after a read of their own: wait for it, then a moment for the drawing.
      await page.waitForFunction(() => !document.querySelector("[data-star-reading]"), null, { timeout: 60000 });
      await page.waitForTimeout(400);
      const picture = await shoot();
      writeFileSync(join(v.out, `step-${String(i).padStart(3, "0")}.jpg`), picture);
      steps.push({ step: i, words: (await words.textContent()).replace(/\s+/g, " ").trim() });
    }
    writeFileSync(join(v.out, `steps-${v.from}.json`), JSON.stringify(steps, null, 1));
    console.log(`${steps.length} steps: ${steps[0].words} to ${steps.at(-1).words}`);
  }
} finally {
  await browser.close();
  server.kill();
}
