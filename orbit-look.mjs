// OB1 on the PC: Earth beside an Apollo craft at 400 km, in the built app in True (WebGPU, RTX 4070).
// Run from the repo root: node PATH/orbit-look.mjs OUT DIST   (DIST: the built shell's folder)
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const at = (p) => import(pathToFileURL(join(process.cwd(), p)).href);
const { chromium, collectErrors, serve, startAt } = await at("tests/ui/harness.mjs");
const { desk, go, more } = await at("tests/ui/nav.mjs");
const [out, dist] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const pack = join(out, "parts.json");
execFileSync("node", ["scripts/pack.mjs", "bundle", "store-packs/spaceflight-parts", pack]);
const log = [];
const say = (s) => (console.log(s), log.push(s));
for (const [name, date, drag] of [["day", "10 Mar 2000 12:00", null], ["dusk", "2 Jan 2000 12:00", [-120, 0]]]) {
  const server = await serve(dist);
  const browser = await chromium.launch({ channel: "chrome", headless: false, args: ["--force_high_performance_gpu", "--enable-unsafe-webgpu", "--disable-gpu-vsync", "--disable-frame-rate-limit"] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
    const errors = collectErrors(page);
    await startAt(page, server.base);
    await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
    await go(page, "system");
    await more(page, "Start sheet");
    await page.locator('[data-door="sol"]').click();
    await page.waitForFunction(() => /sys:/.test(decodeURIComponent(location.href)), null, { timeout: 60000 });
    await more(page, "Campaign…");
    const od = page.getByRole("dialog", { name: "Campaign" });
    await od.getByLabel("File", { exact: true }).setInputFiles(pack);
    await od.locator("[data-pack-check]").waitFor({ timeout: 60000 });
    await od.getByRole("button", { name: "Add it to this campaign" }).click();
    await od.getByText(/^Added\./).waitFor({ timeout: 60000 });
    await od.getByRole("button", { name: "Close", exact: true }).click();
    const drive = (c, a) => page.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
    await drive("date", { when: date });
    await desk(page, "Edit");
    const address = `${decodeURIComponent(page.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0]}/body:earth`;
    await drive("add_construct", { at: address });
    const form = page.locator("[data-add-construct]");
    await form.locator('[data-construct-design="apollo-csm"]').click({ timeout: 60000 });
    await form.locator("[data-construct-name]").fill("Craft");
    await form.locator("[data-construct-height]").fill("400");
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 60000 });
    for (let i = 0; i < 6; i++) {
      await page.locator("[data-go-beside]").first().click({ timeout: 90000 });
      if (await page.waitForSelector(".s3d[data-visiting]", { timeout: 25000 }).catch(() => null)) break;
    }
    const t0 = Date.now();
    await page.evaluate(() => { globalThis.__f = []; let was = performance.now(); const f = (n) => (globalThis.__f.push([n, n - was]), (was = n), requestAnimationFrame(f)); requestAnimationFrame(f); });
    await page.addStyleTag({ content: "body *{visibility:hidden!important} .s3d canvas{visibility:visible!important}" });
    await page.evaluate(() => { const t0 = performance.now(); globalThis.__laid = []; let was = ""; setInterval(() => { const now = document.querySelector("[data-stack-laid]")?.getAttribute("data-stack-laid") ?? ""; if (now !== was) globalThis.__laid.push([Math.round(performance.now() - t0), (was = now)]); }, 50); });
    if (drag) { await page.mouse.move(960, 580); await page.mouse.down(); await page.mouse.move(960 + drag[0], 580 + drag[1], { steps: 6 }); await page.mouse.up(); }
    for (const s of [1, 2, 3, 4, 6, 8, 12, 20, 45]) {
      const wait = t0 + s * 1000 - Date.now();
      if (wait > 0) await page.waitForTimeout(wait);
      const asked = (Date.now() - t0) / 1000;
      await page.screenshot({ path: join(out, `${name}-${String(s).padStart(2, "0")}s.png`), timeout: 60000 });
      say(`${name} ${s}s asked at ${asked.toFixed(2)} done ${((Date.now() - t0) / 1000).toFixed(2)}`);
    }
    say(`${name} finer levels laid (ms, levels): ${JSON.stringify(await page.evaluate(() => globalThis.__laid))}`);
    // The last wait held no picture taking after the 45 s one is asked: frames between the 20 s and the 45 s picture.
    say(`${name} frames 21 s to 44 s: ${JSON.stringify(await page.evaluate((t) => { const g = globalThis.__f.filter((x) => x[0] > globalThis.__f[0][0] + 22000 && x[0] < globalThis.__f[0][0] + 44000).map((x) => x[1]).sort((a, b) => a - b); return { n: g.length, p50: g[g.length >> 1], p99: g[Math.floor(g.length * 0.99)], five: g.slice(-5) }; }))}`);
    await page.waitForTimeout(3000);
    const r = await page.evaluate(async () => {
      const early = globalThis.__f.map((x) => x[1]).sort((a, b) => b - a).slice(0, 5);
      globalThis.__f.length = 0;
      await new Promise((r) => setTimeout(r, 8000));
      const g = globalThis.__f.map((x) => x[1]).sort((a, b) => a - b);
      const q = (p) => g[Math.floor(p * (g.length - 1))];
      return { early, n: g.length, p50: q(0.5), p95: q(0.95), max: q(1), tier: document.querySelector(".s3d")?.getAttribute("data-tier") };
    });
    say(`${name} settled frames ${JSON.stringify(r)}`);
    say(`${name} errors: ${errors.join("; ") || "none"}`);
  } finally {
    await browser.close();
    server.kill();
  }
}
writeFileSync(join(out, "log.txt"), log.join("\n"));
