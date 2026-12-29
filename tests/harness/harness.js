// The hash harness and the engine scenarios: their own wasm, from the same commit as the kernel (crates/sse-harness-wasm).
import init, * as wasm from "./pkg/sse_harness_wasm.js";
import { provideBuiltin, readBuiltin } from "./pkg/client/builtin.js";
import { benchReport, runBench } from "./bench.js";

const { engine_names, engine_run, engine_inputs } = wasm;

// The kernel under test and its built-in files: on the site, the very ones players get (scripts/build-site.sh).
const KERNEL = new URL("sse_wasm.js", new URL(document.getElementById("check").dataset.kernel, location.href)).href;

// The files the engine scenarios read that are not built in (a game pack, a
// test fixture), copied beside the page by scripts/build-harness.sh (the bench's; hash-worker.js reads its own).
async function engineInputs() {
  const out = {};
  for (const p of JSON.parse(engine_inputs())) out[p] = await (await fetch(`./pkg/inputs/${p}`, { cache: "no-store" })).text();
  return JSON.stringify(out);
}
const $ = (id) => document.getElementById(id);
$("ua").textContent = navigator.userAgent;

async function main() {
  // The hash harness and the engine scenarios run in their own worker while the kernel contract runs in its workers
  // (hash-worker.js): the page's thread stays free to pass the contract's replies along.
  const hashes = new Promise((done, fail) => {
    const w = new Worker(new URL("./hash-worker.js", import.meta.url), { type: "module" });
    w.onmessage = (e) => (w.terminate(), e.data.error ? fail(new Error(e.data.error)) : done(e.data));
    w.onerror = (e) => (w.terminate(), fail(new Error(e.message || "the hash worker failed")));
    w.postMessage(KERNEL);
  });
  const kernel = kernelCheck(hashes);
  const golden = await (await fetch("./pkg/golden.json", { cache: "no-store" })).json();
  const done = await hashes;
  const report = JSON.parse(done.report);
  const pass = report.overall === golden.overall && report.encoding_failures === 0;
  const v = $("verdict");
  v.textContent = pass ? "PASS: identical to the native golden hashes" : "FAIL: this device differs from the golden hashes";
  v.className = "verdict " + (pass ? "ok" : "bad");
  $("overall").textContent = report.overall;
  $("timing").textContent = `Took ${Math.round(done.ms)} ms.`;
  const rows = Object.entries(report.digests).map(([k, d]) => {
    const same = golden.digests[k] === d;
    return `<tr><td>${same ? "✓" : '<span class="x">✗</span>'} ${k}</td><td class="mono">${d}</td></tr>`;
  });
  $("table").innerHTML = rows.join("");
  $("copy").onclick = () => navigator.clipboard?.writeText(
    `SSE4 harness ${report.version}: ${pass ? "PASS" : "FAIL"}\noverall ${report.overall}\n${$("kverdict").textContent}\n${navigator.userAgent}`);
  document.body.dataset.overall = report.overall;
  const epass = await enginesCheck(done.engines);
  const kpass = await kernel;
  document.body.dataset.result = pass && epass && kpass ? "pass" : "fail";
  benchSection(report.version);
}

// The page's own copy of the scenarios, for the bench alone (it times each engine on the page's thread, as the app runs them).
let pageReady = null;
const pageKernel = () =>
  (pageReady ??= (async () => {
    const files = readBuiltin(KERNEL);
    await init();
    const b = await files;
    provideBuiltin(wasm, b.texts);
    for (const [path, url] of b.onDemand) wasm.provide_on_demand(path, new Uint8Array(await (await fetch(url)).arrayBuffer()));
  })());

// PF2: the bench. Only on request (a button, or ?bench in the address for the bench script): it takes a while.
let capability = null;
let kernelVersion = null;
function benchSection(version) {
  const sec = $("bench");
  sec.hidden = false;
  let rep = null;
  const ms = (x) => (x >= 1000 ? `${(x / 1000).toFixed(1)} s` : `${x >= 100 ? Math.round(x) : x.toFixed(1)} ms`);
  const runs = Number(new URLSearchParams(location.search).get("runs") ?? 3) || 3;
  const go = async () => {
    $("benchgo").disabled = true;
    await pageKernel();
    const doc = await (await fetch("./pkg/perf-chunks.json", { cache: "no-store" })).json();
    const results = await runBench({ engine_names, engine_run }, doc, {
      runs,
      inputs: await engineInputs(),
      onProgress: (d, t, name) => ($("benchnote").textContent = name ? `${d} of ${t}: ${name}…` : "Done."),
      yieldTo: () => new Promise((r) => setTimeout(r, 0)),
    });
    rep = benchReport(results, doc, { device: await describe(), kernel: kernelVersion ?? undefined, site: location.host, runs });
    rep.app.harness = version;
    // VP4: the drawing rows. The speed probe's three scenes on this device's graphics, and where that places it.
    $("benchnote").textContent = "Timing the drawing…";
    try {
      const m = await import("./pkg/drawing/bench-drawing.js");
      rep.drawing = await m.benchDrawing();
    } catch (e) {
      rep.drawing = { backend: "none", error: String(e?.message ?? e) };
    }
    const words = { "gpu-ultra": "Ultra", "gpu-high": "High", "gpu-basic": "Light", canvas: "2D canvas", text: "Words only" };
    const d = rep.drawing;
    const drawRows = d.scenes_ms && Object.keys(d.scenes_ms).length
      ? `<tr><td><strong>Drawing (${d.backend}, ${d.method}${d.steady ? "" : ", unsteady"}): placed at ${words[d.earned] ?? d.earned}</strong></td><td class="n"></td></tr>` +
        Object.entries(d.scenes_ms).map(([k, v]) => `<tr><td class="muted">&nbsp;&nbsp;probe ${k} (${d.factors[k].toFixed(2)}× reference)</td><td class="n">${v.toFixed(2)} ms</td></tr>`).join("") +
        d.predictions.map((p) => `<tr><td class="muted">&nbsp;&nbsp;standard True at 1080p, ${words[p.tier] ?? p.tier} (budget ${Math.round(p.budget_ms)} ms)</td><td class="n">${p.ms === null ? "no form" : `${p.ms.toFixed(1)} ms ${p.fits ? "fits" : "too slow"}`}</td></tr>`).join("") +
        (d.standard ?? []).map((f) => `<tr><td class="muted">&nbsp;&nbsp;standard True at 1080p, ${words[f.tier] ?? f.tier}, drawn (${f.method})</td><td class="n">${f.ms.toFixed(1)} ms</td></tr>`).join("")
      : `<tr><td><strong>Drawing</strong></td><td class="n">${d.error ? "could not draw" : "no GPU"}</td></tr>`;
    $("benchnote").textContent = "Done.";
    $("benchtable").innerHTML = rep.chunks
      .map((c) => `<tr><td><strong>${c.name}</strong></td><td class="n">${ms(c.median_ms)}</td></tr>` + c.sources.map((s) => `<tr><td class="muted">&nbsp;&nbsp;${s.source.slice(6)}${s.unsteady ? " (unsteady)" : ""}</td><td class="n">${ms(s.median_ms)}</td></tr>`).join(""))
      .join("") + drawRows;
    const shaky = rep.chunks.flatMap((c) => c.sources.filter((x) => x.unsteady).map((x) => x.source.slice(6)));
    if (shaky.length) $("benchnote").textContent = `Done, but one run of ${shaky.join(", ")} took over twice its usual time: the device may have paused (screen dimmed or another app). The medians are still fair; for a clean report keep the screen on and run again.`;
    $("benchacts").hidden = false;
    $("benchgo").disabled = false;
    window.__benchReport = rep;
    document.body.dataset.bench = "done";
  };
  const text = () => JSON.stringify({ ...rep, label: $("benchlabel").value.trim() }, null, 2);
  $("benchgo").onclick = go;
  $("benchcopy").onclick = async () => {
    try { await navigator.clipboard.writeText(text()); $("benchnote").textContent = "Copied; nothing was sent."; } catch { $("benchnote").textContent = "This browser would not copy; use Save."; }
  };
  $("benchsave").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text()], { type: "application/json" }));
    a.download = `sse4-bench-${($("benchlabel").value.trim() || "device").replace(/[^A-Za-z0-9-]+/g, "-").toLowerCase()}.json`;
    a.click();
  };
  if (new URLSearchParams(location.search).has("bench")) go();
}

// What this device says about itself (the readout's describeDevice, packages/ui-contract/src/perf.ts, in plain JS).
async function describe() {
  let gpu = { backend: "none" };
  try {
    const a = await navigator.gpu?.requestAdapter();
    if (a) { const i = a.info ?? {}; gpu = { backend: "webgpu", adapter: [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(" ") || undefined }; }
  } catch {}
  if (gpu.backend === "none") {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      if (gl) { const x = gl.getExtension("WEBGL_debug_renderer_info"); gpu = { backend: "webgl2", adapter: x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : undefined }; }
    } catch {}
  }
  return {
    user_agent: navigator.userAgent,
    ...(navigator.hardwareConcurrency ? { cores: navigator.hardwareConcurrency } : {}),
    ...(navigator.deviceMemory ? { memory_gb: navigator.deviceMemory } : {}),
    screen: `${screen.width}×${screen.height}`,
    pixel_ratio: devicePixelRatio,
    ...(capability ? { tier: capability.tier, units_per_second: Math.round(capability.unitsPerSecond) } : {}),
    gpu,
    reduced_motion: matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
}

// K7 to K10 and G0: resolve, sift, observe, suite and cosmos scenarios against native digests.
async function enginesCheck(engines) {
  const golden = await (await fetch("./pkg/engines.json", { cache: "no-store" })).json();
  const got = JSON.parse(engines);
  const keys = Object.keys(golden);
  const bad = keys.filter((k) => JSON.stringify(got[k]) !== JSON.stringify(golden[k]));
  const v = $("everdict");
  if (v) {
    v.textContent = bad.length ? `FAIL: engine scenarios differ: ${bad.join(", ")}` : `PASS: engine scenarios (${keys.join(", ")}) identical to native`;
    v.className = "verdict " + (bad.length ? "bad" : "ok");
  }
  return bad.length === 0;
}

async function kernelCheck(hashes) {
  const { KernelClient, browserPort, runContract } = await import("./pkg/client/index.js");
  const get = async (p, as = "json") => { const r = await fetch(p, { cache: "no-store" }); return as === "json" ? r.json() : r.text(); };
  const names = await get("./pkg/fixtures/packs.json");
  const packs = {};
  for (const n of names) packs[n] = await get(`./pkg/fixtures/packs/${n}.json`);
  const requests = await get("./pkg/fixtures/requests.json");
  const golden = (await get("./pkg/contract.jsonl", "text")).trimEnd().split("\n");
  const worker = new Worker(new URL("./pkg/client/worker.js", import.meta.url), { type: "module" });
  const client = new KernelClient(browserPort(worker), { jsUrl: KERNEL });
  // Contract areas: each on a fresh kernel in its own worker, as natively.
  // They run beside the core run, a few workers at a time (each kernel is
  // independent, so this changes no response, only the wall time).
  const areas = await get("./pkg/fixtures/areas.json");
  const areaBad = areas.map(() => []);
  let next = 0;
  const lane = async () => {
    // One compiled kernel for them all, as the app's second kernel takes the first one's: compiled again for each area,
    // the copies fill the room WebKit has for machine code and it runs every kernel uncompiled, several times slower.
    await client.info();
    const compiled = client.compiled;
    while (next < areas.length) {
      const k = next++;
      const a = areas[k];
      const w = new Worker(new URL("./pkg/client/worker.js", import.meta.url), { type: "module" });
      const c = new KernelClient(browserPort(w), { jsUrl: KERNEL, compiled });
      const g = await runContract(c, a.requests, packs);
      g.forEach((l, i) => { if (l !== a.golden[i]) areaBad[k].push(`${a.name}:${i}`); });
      if (g.length !== a.golden.length) areaBad[k].push(`${a.name}:length`);
      w.terminate();
    }
  };
  // One core for the core run and one for the hash worker beside it; the rest, up to three, for the areas.
  const lanes = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 2));
  // Those two cores each take up an area once their own work is done, if any is left.
  const core = runContract(client, requests, packs);
  const [got] = await Promise.all([core, core.then(lane), hashes.then(lane, () => {}), ...Array.from({ length: lanes }, lane)]);
  const bad = got.map((l, i) => (l === golden[i] ? -1 : i)).filter((i) => i >= 0);
  for (const b of areaBad) bad.push(...b);
  const ok = bad.length === 0 && got.length === golden.length;
  const v = $("kverdict");
  v.textContent = ok
    ? `PASS: kernel API through a Web Worker, ${got.length} of ${golden.length} responses identical to native`
    : `FAIL: kernel API responses differ at ${bad.join(", ") || "length"}`;
  v.className = "verdict " + (ok ? "ok" : "bad");
  const cap = await client.measure(20000);
  capability = cap;
  kernelVersion = (await client.info()).kernel_version;
  $("cap").textContent = `This device: ${Math.round(cap.unitsPerSecond).toLocaleString()} work units per second, tier "${cap.tier}" (runs up to ${cap.runsUpTo} work locally). Speed is shown only; it never enters a hash.`;
  worker.terminate();
  return ok;
}
main().catch((e) => { $("verdict").textContent = "Error: " + e; $("verdict").className = "verdict bad"; document.body.dataset.result = "error"; });
