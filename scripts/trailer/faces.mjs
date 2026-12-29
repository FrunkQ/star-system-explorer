// Film a landing with a face (SF1): the pack added, a lander flown down to the sample Earth in True, and its face seen
// from outside all the way, each picture a set moment of the flight so a slow computer films the same thing.
// No window is opened, so nothing is seen on the screen of the computer that films; --window opens one.
//   node scripts/trailer/faces.mjs --out DIR [--gpu --channel chrome] [--lander design:kittiwake] [--site 2] [--time midday] [--size 1920x1200] [--every 1]
// Needs the built shell (scripts/build-shell.sh). Writes DIR/frames/*.jpg, DIR/faces.json (the face, camera and figures
// of each picture), DIR/faces.mp4 where ffmpeg is on PATH, and says what drew it.
import "../../tests/ui/chart-first.mjs";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { go, more, view } from "../../tests/ui/nav.mjs";
import { chromium, collectErrors, serve, startAt } from "../../tests/ui/harness.mjs";

const arg = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const out = arg("--out", null);
if (!out) throw new Error("say where: --out DIR");
const every = Number(arg("--every", 1));
const [width, height] = arg("--size", "1920x1200").split("x").map(Number);
const gpu = process.argv.includes("--gpu");
const surface = "[data-surface]";
const FPS = 30;
/** The camera, from and to (shares of the film), and how many pictures. */
const SHOTS = [["outside", 0, 0.055, 60], ["outside", 0.07, 0.36, 130], ["outside", 0.37, 0.44, 40], ["outside", 0.6, 0.66, 40], ["outside", 0.955, 0.998, 60]];
const DOWN = 150;
/** Pictures of the walk up to it once it is down. */
const WALK = 110;

mkdirSync(join(out, "frames"), { recursive: true });
const server = await serve();
const browser = await chromium.launch({ headless: !process.argv.includes("--window"), ...(arg("--channel") ? { channel: arg("--channel") } : {}), args: gpu ? ["--force_high_performance_gpu", "--use-webgpu-power-preference=default-high-performance", "--enable-unsafe-webgpu"] : [] });
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = collectErrors(page);
  await startAt(page, server.base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  await od.getByLabel("File", { exact: true }).setInputFiles("store-packs/ships-with-faces/pack.json");
  await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
  await od.getByRole("button", { name: "Add it to this campaign" }).click();
  await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
  await od.getByRole("button", { name: "Close", exact: true }).click();
  await go(page, "system");
  await more(page, "Make a system");
  const dlg = page.getByRole("dialog", { name: "Make a system" });
  await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
  await dlg.getByRole("button", { name: "Try a sample save" }).click();
  await dlg.getByLabel("Import report").waitFor({ timeout: 30000 });
  await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
  const earth = page.locator('.area-chart .body[aria-label^="Earth"]').first();
  await earth.waitFor({ timeout: 30000 });
  await earth.locator(".hit").click();
  await go(page, "surface");
  await page.locator(`${surface} [data-landmark-row^='continent']`).nth(Number(arg("--site", 2))).click({ timeout: 60000 });
  await page.waitForSelector(`${surface}:not([data-verdict=''])`, { timeout: 30000 });
  if (arg("--lander")) await page.locator(`${surface} [data-lander]`).selectOption(arg("--lander"));
  await page.locator(`[data-time="${arg("--time", "midday")}"]`).first().click();
  await page.locator("[data-land]").click();
  await page.waitForSelector(`${surface}[data-phase='flying'][data-face]`, { timeout: 60000 });
  // The slider's own steps are coarser than a picture of the slow shots, so it is told to take any value.
  const slide = (which, v) => page.locator(which).evaluate((el, x) => ((el.step = "any"), (el.value = String(x)), el.dispatchEvent(new Event("input", { bubbles: true }))), v);
  await slide("[data-film-pace]", 0);
  await view(page, "View style", "True");
  await page.waitForSelector(`${surface}[data-look='true']`);
  const drawn = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const x = gl?.getExtension("WEBGL_debug_renderer_info");
    return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : null;
  });
  console.log("drawn by", drawn);
  if (gpu && /SwiftShader|Basic Render/.test(drawn ?? "SwiftShader")) throw new Error("not drawn by the graphics card: try --window");
  // The face's own name stays; every other thing laid over the picture goes.
  await page.addStyleTag({ content: "[data-face-why] ~ *, [data-surface-hud], [data-film-bar], [data-walk-pad], [data-descent-log], [data-face-why] span { visibility: hidden !important } [data-face-why] { min-height: 0 !important }" });
  const box = await page.locator(`${surface} [data-film-view]`).first().evaluate((e) => {
    // The picture is the sheet's own box, less the instrument rail that stands on its left.
    const r = e.closest("[data-film-bar]").offsetParent.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  const rail = 96;
  const clip = { x: Math.ceil(box.x + rail), y: Math.ceil(box.y), width: 2 * Math.floor((Math.min(box.width, width - box.x) - 2 * rail) / 2), height: 2 * Math.floor(Math.min(box.height, height - box.y) / 2) };
  const list = [];
  // The clouds and the far ground come in after the ship does: nothing is filmed until the app has no more to read.
  await page.evaluate(() => globalThis.sse.settled("proper", { timeout_ms: 60000 }));
  // The app's one picture clock is held from here and stepped a picture at a time, so blinks, clouds and changes of face
  // run at the film's own speed however long a picture takes.
  const settle = async (ms) => {
    await page.evaluate(() => globalThis.ssePictureTime.release?.());
    await page.waitForTimeout(ms);
    await page.evaluate(() => globalThis.ssePictureTime.hold());
  };
  const tick = () => page.evaluate((ms) => globalThis.ssePictureTime.step(ms), (1000 * every) / FPS);
  // A moment may need shaders the app has not built yet, and until they are it keeps the last picture up: each moment is
  // drawn again until the app says it is whole, or a film sticks there. Says how many tries it took.
  const whole = () => page.evaluate(async () => {
    let done = null;
    void globalThis.sse.settled("proper", { timeout_ms: 60000 }).then((r) => (done = r));
    for (let n = 1; ; n++) {
      await globalThis.ssePictureTime.step(0);
      await new Promise((r) => setTimeout(r, 30));
      if (done && !done.settled) throw new Error(`a picture was not whole after a minute: ${done.why}`);
      if (done) return (await globalThis.ssePictureTime.step(0), n);
    }
  });
  const take = async (camera) => {
    const tries = await whole();
    const s = await page.locator(surface).evaluate((e) => ({ face: e.getAttribute("data-face"), now: e.getAttribute("data-film-now") ?? e.querySelector("[data-film-now]")?.getAttribute("data-film-now") ?? null }));
    await page.screenshot({ path: join(out, "frames", `${String(list.length).padStart(5, "0")}.jpg`), type: "jpeg", quality: 95, clip, timeout: 60000 });
    list.push({ camera, tries, face: s.face, now: s.now && JSON.parse(s.now) });
  };
  for (const [camera, a, b, n] of SHOTS) {
    await page.locator(`[data-film-view=${camera}]`).evaluate((e) => e.click());
    for (let i = 0; i < n; i += every) {
      await slide("[data-film-at]", a + ((b - a) * i) / n);
      if (i) await tick();
      else await settle(list.length ? 4000 : 12000);
      await take(camera);
    }
  }
  await page.evaluate(() => globalThis.ssePictureTime.release?.());
  await page.locator("[data-skip]").evaluate((e) => e.click());
  await page.waitForSelector(`${surface}[data-phase='down']`, { timeout: 60000 });
  await settle(4000);
  const walk = (on) => page.locator("[data-walk-forward]").evaluate((e, k) => e.dispatchEvent(new PointerEvent(k ? "pointerdown" : "pointerup", { bubbles: true })), on);
  for (let i = 0; i < DOWN; i += every) {
    if (i === 0) await walk(true);
    if (i >= WALK && i < WALK + every) await walk(false);
    await tick();
    await take("down");
  }
  writeFileSync(join(out, "faces.json"), JSON.stringify({ drawn, errors, frames: list }, null, 1));
  console.log(`${list.length} pictures: ${list.map((x) => x.face).filter((f, i, a) => f !== a[i - 1]).join(", ")}`);
  if (errors.length) console.log("page errors:", errors.join(" | "));
} finally {
  await browser.close();
  server.kill();
}
try {
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS / every), "-i", join(out, "frames", "%05d.jpg"), "-c:v", "libx264", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(out, "faces.mp4")]);
} catch (e) {
  console.log("no film cut, the pictures are there:", String(e).slice(0, 120));
}
