// Times the Solar System's worlds in the built app with no extra kernels and with 1 to 4. A measurement, not a check.
// From the repo root, the shell built: node scripts/kernels-timing.mjs [--extra 0,1,2,3,4] [--rounds 2] [--worlds 45] [--most 240] [--dist DIR] [--channel chrome] [--headless] [--out FILE]
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const at = (f) => pathToFileURL(join(process.cwd(), "tests/ui", f)).href;
const { launch, serve, startAt, collectErrors } = await import(at("harness.mjs"));
const { view } = await import(at("nav.mjs"));
const argv = process.argv.slice(2), arg = (n, d) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : d);
const extras = arg("--extra", "0,1,2,3,4").split(",").map(Number), rounds = Number(arg("--rounds", "2")), most = Number(arg("--most", "240")) * 1000;
const channel = arg("--channel"), out = arg("--out", "kernels-timing.json"), QUIET = 10000;
// The app pauses between its stretches of background work, so a quiet moment alone is not the end: every world must be in too.
const WORLDS = Number(arg("--worlds", "45"));

// In the page: what each kernel worker is asked and when it answers, and every stretch that holds the page over 50 ms.
const watch = () => {
  const w = (globalThis.__kt = { reads: [], held: [], open: 0, last: 0 });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) w.held.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: "longtask", buffered: true });
  const Was = globalThis.Worker;
  globalThis.Worker = class extends Was {
    #asked = new Map();
    constructor(...a) {
      super(...a);
      this.addEventListener("message", (e) => {
        const r = this.#asked.get(e.data?.id);
        if (!r || e.data.kind === "progress") return;
        this.#asked.delete(e.data.id);
        r.done = performance.now();
        w.open--; w.last = r.done;
      });
    }
    postMessage(m, ...rest) {
      if (m?.kind === "call" && typeof m.request === "string" && /"op":"(resolved_system|sky_glow|sky_from_here)"/.test(m.request.slice(0, 400))) {
        const q = JSON.parse(m.request);
        if (q.op !== "resolved_system" || q.tiles?.length) {
          const r = { op: q.op, asked: performance.now(), tiles: (q.tiles ?? []).filter((t) => t.level === 0 && !t.samples).map((t) => `${t.body}|${t.face}`) };
          w.reads.push(r); w.open++; w.last = r.asked;
          this.#asked.set(m.id, r);
        }
      }
      return super.postMessage(m, ...rest);
    }
  };
};

/** Private memory of these processes in MB, asked of one long-lived PowerShell on Windows. */
function memory() {
  if (process.platform !== "win32") return { ask: async (ids) => ids.map((p) => { try { return Number(/Private_Dirty:\s+(\d+)/.exec(readFileSync(`/proc/${p}/smaps_rollup`, "utf8"))?.[1] ?? 0) / 1024; } catch { return 0; } }), end() {} };
  const ps = spawn("powershell", ["-NoProfile", "-Command", "while($null -ne ($l=[Console]::In.ReadLine())){ $o=foreach($i in $l.Split(',')){ $p=Get-Process -Id $i -ErrorAction SilentlyContinue; if($p){[math]::Round($p.PrivateMemorySize64/1MB)}else{0} }; [Console]::Out.WriteLine($o -join ',') }"], { stdio: ["pipe", "pipe", "ignore"] });
  let wait = null, text = "";
  ps.stdout.on("data", (b) => { text += b; const n = text.indexOf("\n"); if (n >= 0 && wait) { const l = text.slice(0, n); text = text.slice(n + 1); const k = wait; wait = null; k(l.trim().split(",").map(Number)); } });
  return { ask: (ids) => new Promise((ok) => { wait = ok; ps.stdin.write(ids.join(",") + "\n"); }), end: () => ps.stdin.end() };
}

const server = await serve(arg("--dist")), mem = memory(), runs = [];
try {
  for (let round = 0; round < rounds; round++)
    for (const extra of round % 2 ? [...extras].reverse() : extras) {
      const browser = await launch("chromium", { clock: true, headless: argv.includes("--headless"), args: ["--force_high_performance_gpu"], ...(channel ? { channel } : {}) });
      try {
        const cdp = await browser.newBrowserCDPSession();
        const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
        const errors = collectErrors(page), said = [];
        page.on("console", (m) => /kernel|memory/i.test(m.text()) && said.push(m.text()));
        let workers = 0;
        page.on("worker", (w) => (workers += w.url().includes("kernel/worker")));
        await page.addInitScript(watch);
        await startAt(page, `${server.base}?kernels=${2 + extra}`, "sol");
        await page.waitForFunction(() => document.querySelector(".place h1.title")?.textContent?.trim() === "The Solar System", null, { timeout: 60000 });
        await view(page, "View style", "True");
        const from = await page.evaluate(() => performance.now()), t0 = Date.now();
        const peak = { all: 0, page: 0, graphics: 0 };
        let why = "time ran out";
        while (Date.now() - t0 < most) {
          await new Promise((r) => setTimeout(r, 1500));
          const { processInfo } = await cdp.send("SystemInfo.getProcessInfo");
          const mb = await mem.ask(processInfo.map((p) => p.id));
          const sum = (t) => mb.reduce((n, x, i) => n + (!t || processInfo[i].type === t ? x : 0), 0);
          peak.all = Math.max(peak.all, sum()); peak.page = Math.max(peak.page, sum("renderer")); peak.graphics = Math.max(peak.graphics, sum("GPU"));
          const s = await page.evaluate(() => ({ n: new Set(__kt.reads.filter((r) => r.done).flatMap((r) => r.tiles)).size, open: __kt.open, idle: performance.now() - __kt.last }));
          if (s.n >= WORLDS * 6 && !s.open && s.idle > QUIET) { why = "all in"; break; }
        }
        const { reads, held } = await page.evaluate(() => __kt);
        const faces = new Map(), worlds = [];
        for (const r of reads.filter((x) => x.done).sort((a, b) => a.done - b.done))
          for (const t of r.tiles) {
            const [b, f] = t.split("|"), got = faces.get(b) ?? faces.set(b, new Set()).get(b);
            if (got.has(f)) continue;
            got.add(f);
            if (got.size === 6) worlds.push([(r.done - from) / 1000, b.split("/").pop()]);
          }
        const sky = reads.filter((r) => r.op !== "resolved_system"), end = (l) => (l.length ? (Math.max(...l.map((r) => r.done ?? NaN)) - from) / 1000 : null);
        const during = held.filter(([at]) => at >= from);
        const nth = (n) => worlds[n - 1]?.[0] ?? null;
        const run = { extra, round, why, workers_started: workers, worlds: worlds.length, world_1: nth(1), world_10: nth(10), world_20: nth(20), world_30: nth(30), last_world: worlds.at(-1)?.[0] ?? null, sky_reads: sky.length, sky_done: end(sky), picture_reads: reads.length,
          held_longest_ms: Math.max(0, ...during.map((h) => h[1])), held_over_200ms: during.filter((h) => h[1] > 200).length, held_total_s: during.reduce((n, h) => n + h[1], 0) / 1000, peak_mb: peak, errors, said: said.slice(0, 5), card: runs.length ? undefined : await page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" }); return `${a?.info?.vendor ?? "no WebGPU"} ${a?.info?.architecture ?? ""}, ${navigator.hardwareConcurrency} threads, ${navigator.deviceMemory} GB said`; }), order: worlds };
        runs.push(run);
        writeFileSync(out, JSON.stringify(runs, null, 1));
        const { order, ...line } = run;
        console.log(JSON.stringify(line));
      } finally { await browser.close(); }
    }
} finally { mem.end(); server.kill(); }
