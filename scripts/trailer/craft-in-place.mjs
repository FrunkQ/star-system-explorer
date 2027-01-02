// Craft from the packs beside a real world, in the built app in True: what a person sees from "See it in orbit", with the
// app's own air, weather and light. Use this for any picture of a craft somebody is shown; craft.mjs is for judging a hull
// while it is made, over a stand-in world with no air. Build the shell first (scripts/build-shell.sh).
//   node scripts/trailer/craft-in-place.mjs --out DIR --shots SHOTS.json [--world earth] [--packs spaceflight-parts,...]
//        [--only NAME] [--size 1920x1080] [--dpr 1] [--date "20 Feb 2000 12:00"] [--gpu]
// A moon is named under its world: --world earth/body:moon.
// SHOTS.json: { "name": { "design": "a pack design's id", "called": "Apollo", "height_km": 400, "views": { "first": [], "low": [[0, -300]] } } }.
// With "on": { "design": "...", "called": "..." } the craft is attached to that one, as the app attaches it.
// A view is a list of drags in pixels from the app's own first look (right turns the eye round, up lowers it), each
// picture written as name-view.png, the panels taken off and cut to the clear part of the screen, which the craft is
// in the middle of. A craft is put over longitude 0 of the sky, so the date chooses the light: noon there is late March. --gpu is for Chrome on Alex's PC (one job at a time, through the PC lock).
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, collectErrors, serve, startAt } from "../../tests/ui/harness.mjs";
import { desk, go, more } from "../../tests/ui/nav.mjs";

const arg = (n, or) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : or);
const gpu = process.argv.includes("--gpu");
const [out, world, only] = [arg("out"), arg("world", "earth"), arg("only")];
const [width, height] = arg("size", "1920x1080").split("x").map(Number);
const shots = Object.entries(JSON.parse(readFileSync(arg("shots"), "utf8"))).filter(([n]) => !only || n.match(only));
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "in-place-"));
const server = await serve();
const browser = await chromium.launch(gpu ? { channel: "chrome", headless: false, args: ["--force_high_performance_gpu", "--use-webgpu-power-preference=default-high-performance", "--enable-unsafe-webgpu"] } : {});
try {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(arg("dpr", "1")) })).newPage();
  const errors = collectErrors(page);
  await startAt(page, server.base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  await go(page, "system");
  await more(page, "Start sheet");
  await page.locator('[data-door="sol"]').click();
  await page.waitForFunction(() => /sys:/.test(decodeURIComponent(location.href)), null, { timeout: 60000 });
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  for (const p of arg("packs", "spaceflight-parts,starship-parts,for-all-mankind-parts").split(",")) {
    const file = join(tmp, `${p}.json`);
    execFileSync("node", ["scripts/pack.mjs", "bundle", `store-packs/${p}`, file]);
    await od.getByLabel("File", { exact: true }).setInputFiles(file);
    await od.locator("[data-pack-check]").waitFor({ timeout: 60000 });
    await od.getByRole("button", { name: "Add it to this campaign" }).click();
    await od.getByText(/^Added\./).waitFor({ timeout: 60000 });
  }
  await od.getByRole("button", { name: "Close", exact: true }).click();
  const drive = (c, a) => page.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
  if (arg("date")) console.log(JSON.stringify(await drive("date", { when: arg("date") })));
  await desk(page, "Edit");
  const address = `${decodeURIComponent(page.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0]}/body:${world}`;
  const add = async (name, s) => {
    const put = await drive("add_construct", { at: address });
    if (put.status !== "done") throw new Error(`${name}: ${JSON.stringify(put)}`);
    const form = page.locator("[data-add-construct]");
    await form.locator(`[data-construct-design="${s.design}"]`).click({ timeout: 60000 });
    await form.locator("[data-construct-name]").fill(s.called ?? name);
    // A lander is offered the ground first.
    if (await form.locator("[data-construct-ground]").isChecked()) await form.locator("[data-construct-ground]").uncheck();
    await form.locator("[data-construct-height]").fill(String(s.height_km ?? 400));
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 60000 });
  };
  for (const [name, s] of shots) {
    // Held by another craft: that one is put there first, and this one attached to it as the app does it.
    if (s.on) await add(name, { height_km: s.height_km, ...s.on });
    await add(name, s);
    if (s.on) {
      const row = page.locator("[data-ship-card] [data-craft-held]");
      await row.locator("[data-attach-to]").selectOption({ label: s.on.called }, { timeout: 60000 });
      await row.locator("[data-attach]").click({ timeout: 60000 });
      await row.locator("[data-detach]").waitFor({ timeout: 60000 });
    }
    for (const [view, drags] of Object.entries(s.views ?? { first: [] })) {
      // Beside it already, an ask keeps the view as it was turned: leave first, so each view starts from the first look.
      if (await page.locator(".s3d[data-visiting]").count()) await page.locator(".s3d .bar button", { hasText: "‹" }).first().click();
      // The app gives up a visit whose craft is not built in ten seconds, which a slow machine needs longer than: ask again.
      for (let i = 0; ; i++) {
        await page.locator("[data-go-beside]").first().click({ timeout: 90000 });
        if (await page.waitForSelector(".s3d[data-visiting]", { timeout: 25000 }).catch(() => null)) break;
        if (i === 5) throw new Error(`${name}: the app never went beside it`);
      }
      await page.waitForTimeout(gpu ? 4000 : 12000);
      const canvas = page.locator(".s3d canvas").first();
      const box = await canvas.boundingBox();
      for (const [dx, dy] of drags) {
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y + dy, { steps: 6 });
        await page.mouse.up();
      }
      await page.waitForTimeout(gpu ? 4000 : 12000);
      const bare = await page.addStyleTag({ content: "body * { visibility: hidden !important } .s3d canvas { visibility: visible !important }" });
      await page.screenshot({ path: join(out, `${name}-${view}.png`), clip: { x: box.x, y: box.y, width: box.width * 0.66, height: box.height * 0.74 }, timeout: 120000 });
      await bare.evaluate((e) => e.remove());
      console.log(`${name}-${view}`);
      await page.locator(".s3d .bar button").first().click();
      await page.waitForFunction(() => !document.querySelector(".s3d")?.hasAttribute("data-visiting"));
    }
  }
  if (errors.length) console.log(`page errors: ${errors.join("; ")}`);
} finally {
  await browser.close();
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
}
