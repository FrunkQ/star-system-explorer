// The stirred face's GPU carrying (stirred-gpu.ts) against its processor twin (stirred-carry.ts `sourcePlaces`), on
// the kernel's own tables (tests/fixtures/weather/carry.json). Built and run by tests/ui/stirred-gpu.e2e.mjs.
import { WebGPURenderer } from "three/webgpu";
import { Carrier, frame, generations, latLon, sourcePlaces, unit, patchPlace, type CarryTable } from "../../../packages/renderer/src/stirred-carry.ts";
import { carryOnGpu, packCarry } from "../../../packages/renderer/src/stirred-gpu.ts";
import { stillPicture } from "../../../packages/renderer/src/giant-picture-gpu.ts";
import { readsOf } from "../../../packages/renderer/src/stirred-carry.ts";
import { composeStill, levelSheet, placesFor } from "../../../packages/renderer/src/stirred-still.ts";
import fixture from "../../fixtures/weather/carry.json";

type Out = { picture?: { most: number; off: number; ms: number; cpuMs: number }; backend?: string; longest?: number; cells?: { k: number; gpu: number[]; cpu: number[]; km: number[]; stretch: number[] }[]; ms?: number; wind?: number; error?: string };
const w = window as unknown as { __done?: Out };
const km = (a: number, la1: number, lo1: number, la2: number, lo2: number) => {
  const p = unit(la1, lo1);
  const q = unit(la2, lo2);
  return (Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])) * a) / 1000;
};

/**
 * A table as JB3's kernel gives it: the stir horizon nine tenths of the way back to the table's start, and the cloud
 * read at the middles of three equal slices of it, each weighed by its share of e^(−a/τ), the rest old.
 */
function withHorizon(t: CarryTable): CarryTable {
  const ah = 0.9 * (t.day - t.day0);
  const tau = t.renewal_days;
  const ages = [1, 3, 5].map((x) => (x / 6) * ah);
  const weights = [0, 1, 2].map((s) => Math.exp(-((s * ah) / 3) / tau) - Math.exp(-(((s + 1) * ah) / 3) / tau));
  return { ...t, stir_horizon_days: ah, read_ages_days: ages, read_weights: weights, old_weight: Math.exp(-ah / tau) };
}

(async () => {
  const out: Out = {};
  // The longest shader given to WebGL: Direct3D takes seconds over a long one, and holds every page still meanwhile.
  let longest = 0;
  const given = WebGL2RenderingContext.prototype.shaderSource;
  WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
    longest = Math.max(longest, source.length);
    given.call(this, shader, source);
  };
  try {
    const r = new WebGPURenderer({ canvas: document.getElementById("c") as HTMLCanvasElement, forceWebGL: location.search.includes("gl") });
    await r.init();
    out.backend = (r.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "webgpu" : "webgl2";
    const t0Table = (fixture as unknown as { neptune: { table: CarryTable } }).neptune.table;
    // With ?horizon, the table as the kernel gives it from JB3: one path back to the stir horizon, read at three ages.
    const t: CarryTable = location.search.includes("horizon") ? withHorizon(t0Table) : t0Table;
    // An 8 × 8 patch round the kernel's patch: 64 cells, as the design's check asks.
    const n = 8;
    const places = new Float32Array(n * n * 2);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) places.set(patchPlace(t.radius_m, -30, 40, 8000, n, i, j), (j * n + i) * 2);
    const packed = packCarry(t);
    if (location.search.includes("probe")) {
      // A look inside, for when the check fails: the places and ages, the winds, one step back, against the processor's.
      const c = new Carrier(t);
      const look = async (kind: 0 | 1 | 2, h = 0) => {
        const t1 = performance.now();
        const got = await carryOnGpu(r, packed, places, n, n, { probe: { kind, h } });
        console.log(`look ${kind}: ${((performance.now() - t1) / 1000).toFixed(1)} s`);
        return got;
      };
      const [a, b, s] = [await look(0), await look(1), await look(2, t.dt_s)];
      const gens = (k: number) => generations(t, places[k * 2]!);
      for (const k of [0, 9, 36, 63]) {
        const la = places[k * 2]!;
        const lo = places[k * 2 + 1]!;
        const v = c.wind(unit(la, lo), t.day);
        const [e, nn] = frame(la, lo);
        const q = latLon(c.step(unit(la, lo), t.day, -t.dt_s));
        console.log(`cell ${k}: GPU place ${Array.from(a.subarray(k * 4, k * 4 + 4)).map((x) => x.toFixed(3))} CPU ${la.toFixed(3)},${lo.toFixed(3)} ages ${gens(k).map((g) => g[0].toFixed(3))}`);
        console.log(`  wind GPU ${Array.from(b.subarray(k * 4, k * 4 + 4)).map((x) => x.toFixed(3))} CPU ${(v[0] * e[0] + v[1] * e[1] + v[2] * e[2]).toFixed(3)},${(v[0] * nn[0] + v[1] * nn[1] + v[2] * nn[2]).toFixed(3)}`);
        console.log(`  step GPU ${Array.from(s.subarray(k * 4, k * 4 + 4)).map((x) => x.toFixed(4))} CPU ${q.map((x) => x.toFixed(4))}`);
      }
      w.__done = { backend: out.backend, cells: [], ms: 0 };
      return;
    }
    if (location.search.includes("banded")) {
      // The band a place falls in, where a giant's equatorial stream is wider than an even share (`band_edge`): Saturn's
      // table read by generations, whose ages differ from band to band, so a place filed in the wrong band reads wrong.
      const saturn = (fixture as unknown as { saturn: { table: CarryTable } }).saturn.table;
      if (!saturn.band_edge) throw new Error("the kernel's Saturn has no band edge to check");
      const { stir_horizon_days: _h, read_ages_days: _a, read_weights: _w, old_weight: _o, ...banded } = saturn;
      const side = 16;
      const at = new Float32Array(side * side * 2);
      for (let k = 0; k < side * side; k++) at.set([-89.3 + (178.6 * k) / (side * side - 1), 20], k * 2);
      const got = await carryOnGpu(r, packCarry(banded as CarryTable), at, side, side, { probe: { kind: 0, h: 0 } });
      out.cells = [];
      for (let k = 0; k < side * side; k++) {
        const ages = readsOf(banded as CarryTable, at[k * 2]!).ages;
        out.cells.push({ k, gpu: [got[k * 4 + 2]!, got[k * 4 + 3]!], cpu: [at[k * 2]!, ...ages], km: [Math.max(Math.abs(got[k * 4 + 2]! - ages[0]!), Math.abs(got[k * 4 + 3]! - ages[1]!))], stretch: [] });
      }
      w.__done = out;
      return;
    }
    if (location.search.includes("wind")) {
      // The wind itself round every storm alive, out past where its shield ends, against the processor's: the worst miss, m/s.
      const c = new Carrier(t0Table);
      const side = 48;
      out.wind = 0;
      out.cells = [];
      for (const s of t0Table.storms) {
        if (t0Table.day < s.born || t0Table.day >= s.ends) continue;
        const lon = s.lon_deg + s.drift_deg_d * (t0Table.day - s.day_ref);
        const at = new Float32Array(side * side * 2);
        for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) at.set(patchPlace(t0Table.radius_m, s.lat_deg, lon, 4.4 * s.size_km, side, i, j), (j * side + i) * 2);
        const got = await carryOnGpu(r, packed, at, side, side, { probe: { kind: 1, h: 0 } });
        for (let k = 0; k < side * side; k++) {
          const [la, lo] = [at[k * 2]!, at[k * 2 + 1]!];
          const v = c.wind(unit(la, lo), t0Table.day);
          const [e, nn] = frame(la, lo);
          const miss = Math.hypot(got[k * 4]! - (v[0] * e[0] + v[1] * e[1] + v[2] * e[2]), got[k * 4 + 1]! - (v[0] * nn[0] + v[1] * nn[1] + v[2] * nn[2]));
          // Not a number is a miss too.
          out.wind = miss <= out.wind ? out.wind : Number.isFinite(miss) ? miss : 1e9;
          out.cells.push({ k, gpu: [], cpu: [], km: [], stretch: [] });
        }
      }
      out.longest = longest;
      w.__done = out;
      return;
    }
    if (location.search.includes("horizon")) {
      // First another giant's table on the same renderer: the shader is kept between stills and refilled, so anything
      // left over from Saturn would put Neptune's cells in the wrong places below.
      const saturn = (fixture as unknown as { saturn: { table: CarryTable } }).saturn.table;
      // And one given up part way, as a slow device does (stir-pace.ts): it stops when told, and leaves the shader good.
      let turns = 0;
      const gaveUp = await carryOnGpu(r, packCarry(saturn), places, n, n, { budgetMs: 8, between: async () => (++turns >= 3 ? Promise.reject(new Error("enough")) : false) }).then(() => "finished", (e) => String((e as Error).message));
      if (gaveUp !== "enough" || turns !== 3) throw new Error(`a still told to stop at its third batch: ${gaveUp}, after ${turns}`);
      await carryOnGpu(r, packCarry(saturn), places, n, n, { budgetMs: 8 });
    }
    const t0 = performance.now();
    const gpu = await carryOnGpu(r, packed, places, n, n, {
      // In batches paced on the GPU's done signal, as the product runs (stirred-runner.ts).
      budgetMs: 8,
      stats: (s) => console.log(`${s.draws} draws in ${s.batches} batches, legs ${s.steps.join("+")}, built in ${(s.compileMs / 1000).toFixed(1)} s`),
    });
    out.ms = performance.now() - t0;
    const c = new Carrier(t);
    // The still laid from read places, against the processor's (composeStill): places dragged along the bands and
    // across them, so every level of the face is read.
    {
      const [width, height] = location.search.includes("big") ? [1024, 512] : [128, 64];
      const paint = (f: (i: number) => number[]) => ({ width, height, data: Uint8Array.from({ length: width * height * 4 }, (_, i) => f(i >> 2)[i % 4]!), mean: [90, 100, 110] as [number, number, number] });
      const face = paint((i) => [(i * 37) % 256, 128 + 100 * Math.sin(i / 90), (Math.floor(i / width) * 255) / height, 255]);
      const mixed = paint((i) => [60, (Math.floor(i / width) * 200) / height, 140, 255]);
      const from = placesFor(width, height);
      const reads = readsOf(t, 0).ages.length;
      const read = new Float32Array(width * height * reads * 2);
      for (let i = 0; i < width * height; i++)
        for (let g = 0; g < reads; g++) {
          const [la, lo] = [from[i * 2]!, from[i * 2 + 1]!];
          const x = lo + (g + 1) * (la + 30 * Math.sin(la / 7) + 5 * Math.sin(lo / 20));
          read.set([Math.max(-90, Math.min(90, la + g * 9 * Math.sin(lo / 11))), x - 360 * Math.round(x / 360)], (i * reads + g) * 2);
        }
      await stillPicture(r, face, t, read, levelSheet(face), mixed);
      const t1 = performance.now();
      const got = await stillPicture(r, face, t, read, levelSheet(face), mixed);
      const t2 = performance.now();
      const want = composeStill(face, t, read, { mixed });
      const diffs = got.data.map((v, i) => Math.abs(v - want.data[i]!));
      out.picture = { most: diffs.reduce((a, b) => Math.max(a, b), 0), off: diffs.filter((d) => d > 0).length / diffs.length, ms: t2 - t1, cpuMs: performance.now() - t2 };
    }
    out.cells = [];
    const m = packed.reads * 2;
    for (let k = 0; k < n * n; k++) {
      const [la, lo] = [places[k * 2]!, places[k * 2 + 1]!];
      const s = sourcePlaces(c, la, lo);
      // How far the processor's own map stretches a kilometre at each read: a start a kilometre north and east.
      const d = 1 / ((t.radius_m / 1000) * (Math.PI / 180));
      const sn = sourcePlaces(c, la + d, lo);
      const se = sourcePlaces(c, la, lo + d / Math.cos((la * Math.PI) / 180));
      const stretch = s.places.map((q, r) => Math.max(1, km(t.radius_m, q[0], q[1], sn.places[r]![0], sn.places[r]![1]), km(t.radius_m, q[0], q[1], se.places[r]![0], se.places[r]![1])));
      const g = Array.from(gpu.subarray(k * m, (k + 1) * m));
      const cpu = s.places.flat();
      out.cells.push({ k, gpu: g, cpu, km: s.places.map((q, r) => km(t.radius_m, g[r * 2]!, g[r * 2 + 1]!, q[0], q[1])), stretch });
    }
  } catch (e) {
    out.error = String((e as Error).stack ?? e);
  }
  out.longest = longest;
  w.__done = out;
})();
