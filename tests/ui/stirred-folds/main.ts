// The folds' GPU pass (stirred-folds-gpu.ts) against the processor's (stirred-folds.ts `Folds.place`), on Saturn's
// carry table from the kernel's fixture with its eddies spread over the read ages; or, with `?table=<file>`, on a full
// table served beside the page (a timing run). Built and run by tests/ui/stirred-folds.e2e.mjs.
import { WebGPURenderer } from "three/webgpu";
import { unit, type CarryTable } from "../../../packages/renderer/src/stirred-carry.ts";
import { Folds, type FoldTable } from "../../../packages/renderer/src/stirred-folds.ts";
import { facePlaces, foldOnGpu } from "../../../packages/renderer/src/stirred-folds-gpu.ts";
import { foldsPicture } from "../../../packages/renderer/src/giant-picture-gpu.ts";
import fixture from "../../fixtures/weather/carry.json";

type Out = { picture?: { most: number; off: number; ms: number; cpuMs: number }; backend?: string; over?: number[]; median?: number[]; worst?: number[]; checked?: number; ms?: number[]; size?: number[]; error?: string };
const w = window as unknown as { __done?: Out };
const km = (a: number, la1: number, lo1: number, la2: number, lo2: number) => {
  const p = unit(la1, lo1);
  const q = unit(la2, lo2);
  return (Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])) * a) / 1000;
};

(async () => {
  const out: Out = {};
  try {
    const r = new WebGPURenderer({ canvas: document.getElementById("c") as HTMLCanvasElement, forceWebGL: location.search.includes("gl") });
    await r.init();
    out.backend = (r.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "webgpu" : "webgl2";
    const named = new URLSearchParams(location.search).get("table");
    let t: FoldTable;
    if (named) t = (await (await fetch(named)).json()) as FoldTable;
    else {
      const base = (fixture as unknown as { saturn: { table: CarryTable } }).saturn.table;
      const eddies = base.eddies.map((e, i) => ({ ...e, born: base.day - 18 + (i % 13), ends: base.day + 2 + (i % 9) }));
      t = { ...base, day0: base.day - 31, eddies, stir_horizon_days: 12, read_ages_days: [2, 6, 10], read_weights: [0.2, 0.15, 0.1], old_weight: 0.55 } as FoldTable;
    }
    const qs = new URLSearchParams(location.search);
    if (qs.has("noeddies")) t = { ...t, eddies: [], eddy_holds: [] };
    if (qs.has("nostorms")) t = { ...t, storms: [] };
    if (qs.has("nopole")) t = { ...t, storms: t.storms.filter((s) => Math.abs(s.lat_deg) < 89) };
    if (qs.has("poleonly")) t = { ...t, storms: t.storms.filter((s) => Math.abs(s.lat_deg) >= 89) };
    if (qs.has("few")) t = { ...t, eddies: t.eddies.slice(0, 8), eddy_holds: t.eddy_holds.slice(0, 8) };
    const big = new URLSearchParams(location.search).get("size");
    const [width, height] = big ? big.split("x").map(Number) as [number, number] : [64, 32];
    out.size = [width, height];
    const band = Number(new URLSearchParams(location.search).get("band") ?? (out.backend === "webgl2" ? 128 : 512));
    const folds = new Folds(t);
    console.log(`folds: ${folds.ages.length} ages, table day ${t.day}, ${width}x${height}`);
    const places = facePlaces(width, height);
    // Twice: the first builds the shaders, the second is the cost of a frame.
    const tb = performance.now();
    await foldOnGpu(r, folds, places, width, height, { bandPx: band });
    console.log(`first fold (with shader builds) ${(performance.now() - tb).toFixed(0)} ms`);
    out.ms = [];
    const t0 = performance.now();
    const gpu = await foldOnGpu(r, folds, places, width, height, { bandPx: band });
    out.ms.push(performance.now() - t0);
    // The picture laid from those places, against the processor's from the same ones (Folds.drawFrom).
    {
      const paint = (f: (i: number) => number[]) => ({ width, height, data: Uint8Array.from({ length: width * height * 4 }, (_, i) => f(i >> 2)[i % 4]!), mean: [0, 0, 0] as [number, number, number] });
      const face = paint((i) => [(i * 37) % 256, 128 + 100 * Math.sin(i / 90), (Math.floor(i / width) * 255) / height, 255]);
      const mixed = paint((i) => [60, (Math.floor(i / width) * 200) / height, 140, 255]);
      await foldsPicture(r, folds, face, mixed, gpu);
      const t1 = performance.now();
      const got = await foldsPicture(r, folds, face, mixed, gpu);
      const t2 = performance.now();
      const want = folds.drawFrom((k, i) => [gpu[k]![i * 4]!, gpu[k]![i * 4 + 1]!], face, mixed, width, height);
      const diffs = got.data.map((v, i) => Math.abs(v - want.data[i]!));
      out.picture = { most: Math.max(diffs.reduce((a, b) => Math.max(a, b), 0), ...got.mean.map((v, c) => Math.abs(v - want.mean[c]!))), off: diffs.filter((d) => d > 0).length / diffs.length, ms: t2 - t1, cpuMs: performance.now() - t2 };
    }
    // Against the processor at up to 2,048 places.
    out.worst = folds.ages.map(() => 0);
    const step = Math.max(1, Math.floor((width * height) / 2048));
    let n = 0;
    const all: number[][] = folds.ages.map(() => []);
    for (let i = 0; i < width * height; i += step) {
      n++;
      folds.ages.forEach((age, k) => {
        const c = folds.place(places[i * 2]!, places[i * 2 + 1]!, age);
        const d = km(t.radius_m, gpu[k]![i * 4]!, gpu[k]![i * 4 + 1]!, c[0], c[1]);
        out.worst![k] = Math.max(out.worst![k]!, d);
        all[k]!.push(d);
        if (d > 1000 && all[k]!.length < 400 && qs.has("show")) console.log(`age ${age} at ${places[i * 2]!.toFixed(2)},${places[i * 2 + 1]!.toFixed(2)}: GPU ${gpu[k]![i * 4]!.toFixed(3)},${gpu[k]![i * 4 + 1]!.toFixed(3)} CPU ${c[0].toFixed(3)},${c[1].toFixed(3)}`);
      });
    }
    out.checked = n;
    const limit = (2 * Math.PI * t.radius_m) / 1024 / 1000;
    out.over = all.map((a) => a.filter((d) => d > limit).length / Math.max(a.length, 1));
    out.median = all.map((a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0);
  } catch (e) {
    out.error = String((e as Error).stack ?? e);
  }
  w.__done = out;
})();
