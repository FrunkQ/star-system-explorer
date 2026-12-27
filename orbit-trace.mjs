// OB1 on the PC: Earth beside an Apollo craft at 400 km, in the built app in True (WebGPU, RTX 4070).
// Run from the repo root: node PATH/orbit-look.mjs OUT DIST   (DIST: the built shell's folder)
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const at = (p) => import(pathToFileURL(join(process.cwd(), p)).href);
const { chromium, collectErrors, serve, startAt } = await at("tests/ui/harness.mjs");
const { desk, go, more } = await at("tests/ui/nav.mjs");
const [out, dist, only = 'day', times = '1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,18,20,22,25', here = ''] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const pack = join(out, "parts.json");
execFileSync("node", ["scripts/pack.mjs", "bundle", "store-packs/spaceflight-parts", pack]);
const log = [];
const say = (s) => (console.log(s), log.push(s));
for (const [name, date, drag] of [["day", "10 Mar 2000 12:00", null], ["dusk", "2 Jan 2000 12:00", [-120, 0]]].filter((x) => x[0] === only)) {
  const server = await serve(dist);
  const browser = await chromium.launch(here ? { args: ["--enable-unsafe-webgpu"] } : { channel: "chrome", headless: false, args: ["--force_high_performance_gpu", "--enable-unsafe-webgpu", "--disable-gpu-vsync", "--disable-frame-rate-limit"] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
    const errors = collectErrors(page);
    await page.addInitScript(() => {
      globalThis.__k = []; globalThis.__p = []; globalThis.__l = [];
      new PerformanceObserver((l) => { for (const e of l.getEntries()) globalThis.__l.push([e.startTime, e.duration]); }).observe({ entryTypes: ["longtask"] });
      const O = Worker;
      globalThis.Worker = class extends O {
        constructor(...a) {
          super(...a);
          const post = super.postMessage.bind(this);
          const asked = new Map();
          this.postMessage = (m, t) => { if (m && m.id !== undefined) { const s = typeof m.request === "string" ? m.request : JSON.stringify(m, (k, v) => (typeof v === "bigint" ? String(v) : v)); asked.set(m.id, [performance.now(), s]); } return post(m, t); };
          this.addEventListener("message", (e) => { const q = asked.get(e.data?.id); if (q && e.data.kind !== "progress") { asked.delete(e.data.id); globalThis.__k.push([q[0], performance.now() - q[0], e.data.ms ?? -1, q[1].slice(0, 170)]); } });
        }
      };
      if (typeof GPUDevice !== "undefined") {
        const P = GPUDevice.prototype;
        const a = P.createRenderPipelineAsync;
        P.createRenderPipelineAsync = function (d) { const t = performance.now(); const r = a.call(this, d); r.then(() => globalThis.__p.push([t, performance.now() - t, "async", d.fragment?.module?.label ?? d.label ?? ""]), () => {}); return r; };
        const b = P.createRenderPipeline;
        P.createRenderPipeline = function (d) { const t = performance.now(); const r = b.call(this, d); globalThis.__p.push([t, performance.now() - t, "sync", d.label ?? ""]); return r; };
      }
    });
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
    const p0 = await page.evaluate(() => performance.now());
    await page.evaluate(() => { globalThis.__f = []; let was = performance.now(); const f = (n) => (globalThis.__f.push([n, n - was]), (was = n), requestAnimationFrame(f)); requestAnimationFrame(f); });
    await page.addStyleTag({ content: "body *{visibility:hidden!important} .s3d canvas{visibility:visible!important}" });
    await page.evaluate(() => { const t0 = performance.now(); globalThis.__laid = []; let was = ""; setInterval(() => { const now = document.querySelector("[data-stack-laid]")?.getAttribute("data-stack-laid") ?? ""; if (now !== was) globalThis.__laid.push([Math.round(performance.now() - t0), (was = now)]); }, 50); });
    if (drag) { await page.mouse.move(960, 580); await page.mouse.down(); await page.mouse.move(960 + drag[0], 580 + drag[1], { steps: 6 }); await page.mouse.up(); }
    for (const s of times.split(",").map(Number)) {
      const wait = t0 + s * 1000 - Date.now();
      if (wait > 0) await page.waitForTimeout(wait);
      const asked = (Date.now() - t0) / 1000;
      await page.screenshot({ path: join(out, `${name}-${String(s).padStart(2, "0")}s.png`), timeout: 60000 });
      say(`${name} ${s}s asked at ${asked.toFixed(2)} done ${((Date.now() - t0) / 1000).toFixed(2)}`);
    }
    say(`${name} finer levels laid (ms, levels): ${JSON.stringify(await page.evaluate(() => globalThis.__laid))}`);
    const tr = await page.evaluate((p) => { const r = (x) => Math.round(x - p); return { asks: globalThis.__k.filter((x) => x[0] + x[1] > p - 1500).map((x) => [r(x[0]), Math.round(x[1]), Math.round(x[2]), x[3]]), pipes: globalThis.__p.filter((x) => x[0] + x[1] > p - 1500).map((x) => [r(x[0]), Math.round(x[1]), x[2], x[3]]), long: globalThis.__l.filter((x) => x[0] > p - 1500 && x[1] > 100).map((x) => [r(x[0]), Math.round(x[1])]) }; }, p0);
    writeFileSync(join(out, `${name}-trace.json`), JSON.stringify(tr).replace(/\],\[/g, "],\n["));
    say(`${name} long tasks: ${JSON.stringify(tr.long)}`);
    say(`${name} errors: ${errors.join("; ") || "none"}`);
  } finally {
    await browser.close();
    server.kill();
  }
}
writeFileSync(join(out, "log.txt"), log.join("\n"));
