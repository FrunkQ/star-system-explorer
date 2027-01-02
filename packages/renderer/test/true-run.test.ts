// VP4 part 2: one controller per True view. Placed by the device, stepped down by the governor on slow frames, the
// heat watch lowers the visit's ceiling, the person's choice re-places at once, and at rest it hands the still passes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TrueRun, type TrueDevice } from "../src/true-run.ts";
import { judgedBudget, refreshFrom } from "../src/display-refresh.ts";
import { readFileSync } from "node:fs";
import { LIBRARY } from "../src/passes.ts";
import { checkRecipe, estimateMs, plan, type RecipeDoc } from "../src/recipe.ts";
import type { Tier } from "../../ui-contract/src/index.ts";
import { HeatWatch, type Capabilities, type ProbeResult, type QualityChoice } from "../src/probe.ts";

const SYSTEM_TRUE: RecipeDoc = JSON.parse(readFileSync(new URL("../src/recipes/system-true.json", import.meta.url), "utf8"));
const GALAXY_TRUE: RecipeDoc = JSON.parse(readFileSync(new URL("../src/recipes/galaxy-true.json", import.meta.url), "utf8"));
const PIXELS = 1600 * 900;
const caps: Capabilities = { backend: "webgl2", compute: false, half_float: true, textures_3d: true, max_texture: 8192, timestamps: false, memory_gb: 8, screen_px: PIXELS, pixel_ratio: 1, reduced_motion: false, save_data: false, adapter: "test" };

function stub(f: number, q: QualityChoice = "auto") {
  const heat = new HeatWatch();
  const listeners = new Set<() => void>();
  const d: TrueDevice & { q: QualityChoice; fire(): void } = {
    q,
    caps: async () => caps,
    speed: async (): Promise<ProbeResult> => ({ schema: "sse.render-probe/1", key: "k", backend: "webgl2", method: "readback", scenes_ms: { fill: 1, march: 1, geometry: 1 }, factors: { fill: f, march: f, geometry: f }, steady: true }),
    quality: () => d.q,
    heatCeiling: () => heat.ceiling,
    heatDown: (now: number, t: Tier) => heat.down(now, t),
    heatCool: () => heat.cool(),
    onChange: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    fire: () => listeners.forEach((l) => l()),
  };
  return d;
}

/** A minute of frames in budget: a device cannot be hot before it has worked a while. Returns the clock after it. */
function warm(r: TrueRun): number {
  let t = 0;
  while (t < 62_000) r.frame(12, (t += 12));
  return t;
}

test("the system True recipe checks against the pass library", () => {
  assert.deepEqual(checkRecipe(SYSTEM_TRUE, LIBRARY).errors, []);
  // High has the full glare ladder at half size; Light three rungs at quarter size (the finish's tier knob).
  const h = plan(SYSTEM_TRUE, LIBRARY, "gpu-high").passes.find((p) => p.pass === "true-finish")!.params;
  const b = plan(SYSTEM_TRUE, LIBRARY, "gpu-basic").passes.find((p) => p.pass === "true-finish")!.params;
  assert.deepEqual([h.glare_rungs, h.glare_scale, b.glare_rungs, b.glare_scale], [6, 0.5, 3, 0.25]);
});

test("the Land True recipe checks too, and walks down to half size", () => {
  const LAND: RecipeDoc = JSON.parse(readFileSync(new URL("../src/recipes/land-true.json", import.meta.url), "utf8"));
  assert.deepEqual(checkRecipe(LAND, LIBRARY).errors, []);
  const floor = plan(LAND, LIBRARY, "gpu-high", 99);
  assert.equal(floor.tier, "gpu-basic");
  assert.equal(floor.render_scale, 0.5);
  // Ultra is Land's own tier (6 Dec 2026: it listed only High, so Ultra in Performance drew High): the ground at the
  // clipmap's ultra rung, and its first step down falls to High.
  assert.equal(plan(LAND, LIBRARY, "gpu-ultra").tier, "gpu-ultra");
  assert.equal(plan(LAND, LIBRARY, "gpu-ultra", 1).tier, "gpu-high");
  assert.equal(plan(LAND, LIBRARY, "gpu-ultra", 99).render_scale, 0.5);
});

test("Ultra chosen on a WebGPU device draws Land at Ultra, not High", async () => {
  const LAND: RecipeDoc = JSON.parse(readFileSync(new URL("../src/recipes/land-true.json", import.meta.url), "utf8"));
  const d = stub(0.5, "ultra");
  d.caps = async () => ({ ...caps, backend: "webgpu", compute: true });
  const r = new TrueRun({ recipe: LAND, library: LIBRARY, pixels: PIXELS, backend: "webgpu", source: "render.land", device: d });
  await r.place();
  assert.equal(r.settings().tier, "gpu-ultra");
});

const LAND: RecipeDoc = JSON.parse(readFileSync(new URL("../src/recipes/land-true.json", import.meta.url), "utf8"));

test("Full chosen on Land keeps its plants however slow the frames: only the drawn size goes", async () => {
  const { GROUND_MARCH, clipmapTier } = await import("../src/ground-clipmap.ts");
  for (const [choice, backend, tier] of [["full", "webgl2", "gpu-high"], ["ultra", "webgpu", "gpu-ultra"]] as const) {
    const d = stub(4, choice);
    d.caps = async () => ({ ...caps, backend, compute: backend === "webgpu" });
    const r = new TrueRun({ recipe: LAND, library: LIBRARY, pixels: PIXELS, backend, source: "render.land", device: d });
    await r.place();
    for (let i = 0; i < 200; i++) r.frame(900, i * 900);
    const s = r.settings();
    assert.equal(s.tier, tier);
    assert.equal(s.render_scale, 0.5);
    const plants = GROUND_MARCH[clipmapTier(s.tier)].plants;
    assert.ok(plants.cards > 0 && plants.shapes > 0 && plants.bush_m > 0);
    assert.equal(r.status().level, r.status().max, "and it knows it is at its floor");
    assert.equal(r.status().lowered, null, "nothing chosen was taken away");
    assert.equal(r.status().badge.reduced, true, "the smaller drawing is still said");
  }
});

test("Auto lowered to Light on Land says what is no longer drawn, for slow frames and after the heat watch", async () => {
  const d = stub(0.5);
  const r = new TrueRun({ recipe: LAND, library: LIBRARY, pixels: PIXELS, backend: "webgl2", source: "render.land", device: d });
  await r.place();
  assert.equal(r.settings().tier, "gpu-high");
  assert.equal(r.status().lowered, null);
  let t = warm(r);
  while (r.settings().tier === "gpu-high" && t < 120_000) r.frame(40, (t += 40));
  assert.match(r.status().lowered ?? "", /Dropped to Light: at most a few trees are drawn one by one/);
  // The third step inside a minute lowers the visit: Light is now where it is placed, and it still says so.
  await new Promise((res) => setTimeout(res, 0));
  await r.place();
  assert.equal(d.heatCeiling(), "gpu-basic");
  assert.match(r.status().lowered ?? "", /other plants and loose rocks/);
  // A device whose own speed earns Light had nothing taken away.
  const slow = new TrueRun({ recipe: LAND, library: LIBRARY, pixels: PIXELS, backend: "webgl2", source: "render.land", device: stub(4) });
  await slow.place();
  assert.equal(slow.settings().tier, "gpu-basic");
  assert.equal(slow.status().lowered, null);
});

test("hitches on a quick device (ground baked, a base set down) never cost Land its tier", async () => {
  const d = stub(0.5);
  const r = new TrueRun({ recipe: LAND, library: LIBRARY, pixels: PIXELS, backend: "webgl2", source: "render.land", device: d });
  await r.place();
  let t = 0;
  for (let i = 0; i < 1200; i++) r.frame(i % 60 === 30 ? 240 : 12, (t += 12));
  assert.equal(r.settings().tier, "gpu-high");
  assert.equal(r.status().level, 0);
  assert.equal(d.heatCeiling(), null);
});

test("slow spells of loading with easy frames between are not heat, and a step from Ultra to Full says nothing on the picture", async () => {
  const d = { ...stub(0.05), caps: async () => ({ backend: "webgpu", compute: true }) as Capabilities };
  const r = new TrueRun({ recipe: LAND, library: LIBRARY, pixels: PIXELS, backend: "webgpu", source: "render.land", device: d });
  await r.place();
  assert.equal(r.settings().tier, "gpu-ultra");
  let t = 0;
  const run = (ms: number, n: number) => {
    for (let i = 0; i < n; i++) r.frame(ms, (t += ms));
  };
  // The shape of the AMD 890M's landing: 24 frames of 100 to 250 ms, easy frames, a slow second, easy again, the base.
  run(180, 24);
  assert.equal(r.settings().tier, "gpu-high");
  assert.equal(r.status().lowered, null);
  run(14, 4500); // A minute in budget, so only the easy frames between the spells tell them from heat.
  for (let spell = 0; spell < 3; spell++) {
    run(8, 20);
    run(25, 45);
  }
  await new Promise((ok) => setTimeout(ok, 0));
  assert.ok(r.status().level > 1, "the spells did take steps");
  assert.equal(d.heatCeiling(), null);
});

test("Auto that lost its plants to a busy landing gets them back once frames are quick, and is not called hot", async () => {
  for (const f of [0.05, 0.1, 0.5]) {
    const d = { ...stub(f), caps: async () => ({ backend: "webgpu", compute: true }) as Capabilities };
    const r = new TrueRun({ recipe: LAND, library: LIBRARY, pixels: PIXELS, backend: "webgpu", source: "render.land", device: d });
    await r.place();
    let t = 0;
    while (r.settings().tier !== "gpu-basic" && t < 60_000) r.frame(40, (t += 40));
    assert.equal(r.settings().tier, "gpu-basic");
    assert.equal(d.heatCeiling(), null, "loading is not heat");
    // Both cards drew Light in about 5 ms once the ground was read.
    const calm = t;
    while (r.settings().tier === "gpu-basic" && t < calm + 30_000) r.frame(5, (t += 5));
    assert.equal(r.settings().tier, "gpu-high", `${f}: plants again`);
    assert.equal(r.status().lowered, null);
  }
});

/** A stand-in for Alex's cards, by the frames they took on 27 Dec 2026: every change of tier freezes the page, then frames
 * run slow for a while, then at what the tier really costs. */
async function played(cost: (tier: Tier) => number, seconds: number) {
  const d = { ...stub(0.1), caps: async () => ({ backend: "webgpu", compute: true }) as Capabilities };
  const r = new TrueRun({ recipe: LAND, library: LIBRARY, pixels: PIXELS, backend: "webgpu", source: "render.land", device: d });
  await r.place();
  let [t, tail, tier, changes] = [0, 0, r.settings().tier, [] as { at: number; to: Tier }[]];
  r.frame(6, 0);
  while (t < seconds * 1000) {
    // The landing: 12 s of stalls with slow frames between.
    if (t < 12_000 && tail === 0) (r.frame(6, (t += 1500)), (tail = 30));
    const ms = tail > 0 ? (t < 12_000 ? 40 : 20) : cost(tier);
    tail = Math.max(0, tail - 1);
    r.frame(ms, (t += Math.max(ms, 16.7)));
    const now = r.settings().tier;
    if (now === tier) continue;
    changes.push({ at: t, to: (tier = now) });
    r.frame(5, (t += 4300));
    tail = 60;
  }
  return { r, changes };
}

test("the frames after a freeze are not judged: a landing costs quick cards nothing, and a tier too dear is not tried for ever", async () => {
  const quick = await played(() => 5, 150);
  assert.deepEqual(quick.changes, [], "no change of tier at all");
  // The AMD 890M: Ultra at 23 ms is too dear, Full is easy. One try at Ultra, then the trees stay at Full.
  const amd = await played((t) => (t === "gpu-ultra" ? 23 : 5), 300);
  assert.equal(amd.r.settings().tier, "gpu-high");
  assert.deepEqual(amd.changes.map((c) => c.to), ["gpu-high", "gpu-ultra", "gpu-high"]);
  // Full truly too dear here: Light, after at most two climbs, and no see-saw of freezes after them.
  const slow = await played((t) => (t === "gpu-basic" ? 5 : 30), 600);
  assert.equal(slow.r.settings().tier, "gpu-basic");
  assert.ok(slow.changes.filter((c) => c.to === "gpu-high").length <= 3, JSON.stringify(slow.changes));
  assert.ok(slow.changes.every((c) => c.at < 200_000), JSON.stringify(slow.changes));
  assert.match(slow.r.status().lowered ?? "", /plants/);
});

test("placed by speed: a quick WebGL2 device at High, a slow one at Light", async () => {
  const fast = new TrueRun({ recipe: SYSTEM_TRUE, library: LIBRARY, pixels: PIXELS, backend: "webgl2", source: "render.system", device: stub(0.5) });
  await fast.place();
  assert.equal(fast.settings().tier, "gpu-high");
  assert.equal(fast.settings().params.finish!.glare_rungs, 6);
  const slow = new TrueRun({ recipe: SYSTEM_TRUE, library: LIBRARY, pixels: PIXELS, backend: "webgl2", source: "render.system", device: stub(4) });
  await slow.place();
  assert.equal(slow.settings().tier, "gpu-basic");
  assert.match(slow.status().note, /measured speed/);
});

test("slow frames walk the degrade order; the badge says what was reduced", async () => {
  const r = new TrueRun({ recipe: SYSTEM_TRUE, library: LIBRARY, pixels: PIXELS, backend: "webgl2", source: "render.system", device: stub(0.5) });
  await r.place();
  let changed = 0;
  for (let i = 0; i < 40; i++) if (r.frame(40, i * 40)) changed++;
  assert.ok(changed >= 1);
  assert.ok(r.settings().render_scale < 1 || r.status().level > 0);
  assert.equal(r.status().badge.reduced, true);
});

test("a hot device: steps down three times in a minute, the visit's ceiling drops", async () => {
  const d = stub(0.5);
  const r = new TrueRun({ recipe: SYSTEM_TRUE, library: LIBRARY, pixels: PIXELS, backend: "webgl2", source: "render.system", device: d });
  await r.place();
  let t = warm(r);
  for (let i = 0; i < 200 && d.heatCeiling() === null; i++) r.frame(60, (t += 60));
  assert.equal(d.heatCeiling(), "gpu-basic");
  await new Promise((res) => setTimeout(res, 0));
  await r.place();
  assert.equal(r.settings().tier, "gpu-basic");
});

test("the person's choice re-places at once", async () => {
  const d = stub(0.5);
  let told = 0;
  const r = new TrueRun({ recipe: SYSTEM_TRUE, library: LIBRARY, pixels: PIXELS, backend: "webgl2", source: "render.system", device: d, onChange: () => told++ });
  await r.place();
  d.q = "light";
  d.fire();
  await new Promise((res) => setTimeout(res, 0));
  assert.equal(r.settings().tier, "gpu-basic");
  assert.match(r.status().note, /by you/);
  assert.ok(told >= 2);
  r.dispose();
});

test("at rest: the still passes at full size, and the rest clock aims by tier", async () => {
  const r = new TrueRun({ recipe: SYSTEM_TRUE, library: LIBRARY, pixels: PIXELS, backend: "webgl2", source: "render.system", device: stub(4) });
  await r.place();
  const s = r.settings(true);
  assert.equal(s.render_scale, 1);
  assert.equal(s.params.bodies!.sphere_detail, 128);
  assert.equal(s.params.finish!.glare_scale, 1);
  r.frame(20, 1000);
  assert.equal(r.rest.state, "waiting");
  assert.ok(r.rest.next(1600));
});

test("at rest on a device far over its budget: sharpened on what it draws moving, not the full-size still passes", async () => {
  // CI's software GPU drew the Land view's still passes at 4 to 5 s a frame here (longer there) and the page answered
  // nothing meanwhile (9 Dec 2026, run-through e2e); its moving frames were already far over budget.
  const r = new TrueRun({ recipe: SYSTEM_TRUE, library: LIBRARY, pixels: PIXELS, backend: "webgl2", source: "render.system", device: stub(4) });
  await r.place();
  for (let i = 0; i < 40; i++) r.frame(900, i * 900);
  const moving = r.settings();
  const s = r.settings(true);
  assert.notEqual(s.render_scale, 1, "not drawn at full size");
  assert.deepEqual(s, moving, "the moving plan, sharpened by the running mean");
});

test("a forced tier stays, and says so", async () => {
  const r = new TrueRun({ recipe: SYSTEM_TRUE, library: LIBRARY, pixels: PIXELS, backend: "webgl2", tier: "gpu-high", source: "render.system", device: stub(9) });
  await r.place();
  assert.equal(r.settings().tier, "gpu-high");
  assert.match(r.status().note, /as set/);
  assert.ok(estimateMs(r.plan, LIBRARY, PIXELS) > 0);
});

test("a 55 Hz screen: frames paced by the screen are not over budget; missed refreshes still are", async () => {
  // The time between frames cannot fall below one refresh (18.2 ms here), so a fixed 16.7 ms budget would read every
  // moving frame as slow (the Land governor stepped down to Basic while walking on a 55 Hz panel, 6 Dec 2026).
  const screen = refreshFrom(Array.from({ length: 40 }, (_, i) => 18.18 + (i % 3) * 0.15))!;
  const d = Object.assign(stub(0.5), { refresh: () => screen });
  const r = new TrueRun({ recipe: SYSTEM_TRUE, library: LIBRARY, pixels: PIXELS, backend: "webgl2", source: "render.system", device: d });
  await r.place();
  const top = r.status().level;
  for (let i = 0; i < 200; i++) assert.equal(r.frame(18.18 + (i % 3) * 0.15, i * 18.2), false);
  assert.equal(r.status().level, top);
  // Every other refresh missed: really slow, stepped down as before.
  let changed = 0;
  for (let i = 0; i < 40; i++) if (r.frame(36.4, 200 * 18.2 + i * 36.4)) changed++;
  assert.ok(changed >= 1);
  // Without the screen measured, the same paced frames do step down (the old reading), so the test sees the fix.
  const old = new TrueRun({ recipe: SYSTEM_TRUE, library: LIBRARY, pixels: PIXELS, backend: "webgl2", source: "render.system", device: stub(0.5) });
  await old.place();
  let oldChanged = 0;
  for (let i = 0; i < 200; i++) if (old.frame(18.18, i * 18.2)) oldChanged++;
  assert.ok(oldChanged >= 1);
});

test("the screen's refresh from animation frames: the lower quartile and its spread; never under the tier's budget", () => {
  const r = refreshFrom([16.6, 16.7, 16.7, 16.8, 16.6, 33.4, 16.7, 16.7, 50, 16.7])!;
  assert.ok(Math.abs(r.interval_ms - 16.7) < 0.11);
  assert.ok(r.jitter_ms >= 0.3 && r.jitter_ms <= 2);
  assert.equal(refreshFrom([16.7, 16.7]), null);
  assert.equal(judgedBudget(16.7, { interval_ms: 8.3, jitter_ms: 0.3 }), 16.7);
  assert.ok(Math.abs(judgedBudget(16.7, { interval_ms: 18.18, jitter_ms: 0.3 }) - 18.48) < 1e-9);
  assert.equal(judgedBudget(16.7, null), 16.7);
});

test("a galaxy too heavy for the card is drawn smaller first, and keeps its glare and tier", () => {
  assert.deepEqual(checkRecipe(GALAXY_TRUE, LIBRARY).errors, []);
  const two = plan(GALAXY_TRUE, LIBRARY, "gpu-high", 2);
  assert.equal(two.render_scale, 0.7);
  assert.equal(two.tier, "gpu-high");
});

test("lowered for the visit by three steps down, a galaxy is drawn no larger than it was", async () => {
  const d = stub(0.5);
  const r = new TrueRun({ recipe: GALAXY_TRUE, library: LIBRARY, pixels: PIXELS, backend: "webgpu", source: "render.galaxy", device: d });
  await r.place();
  assert.equal(r.settings().tier, "gpu-high");
  let t = warm(r);
  for (let i = 0; i < 200 && d.heatCeiling() === null; i++) r.frame(22, (t += 22));
  const before = r.settings().render_scale;
  await new Promise((res) => setTimeout(res, 0));
  await r.place();
  assert.equal(r.settings().tier, "gpu-basic");
  assert.equal(before, 0.6);
  assert.equal(r.settings().render_scale, 0.6);
  assert.equal(r.budget_ms, 20, "Light gives up size to stay smooth here, not frames");
});

test("a busy page is not a hot device where the card keeps the budget by its own clock; a hot or slow card still is", async () => {
  const spell = async (card: number | null) => {
    const d = { ...stub(0.05), caps: async () => ({ backend: "webgpu", compute: true }) as Capabilities };
    const r = new TrueRun({ recipe: LAND, library: LIBRARY, pixels: PIXELS, backend: "webgpu", source: "render.land", device: d });
    await r.place();
    let t = warm(r);
    const until = t + 30_000;
    while (t < until) r.frame(96, (t += 96), card);
    await new Promise((ok) => setTimeout(ok, 0));
    assert.equal(r.settings().tier, "gpu-basic", "it steps down whatever the cause");
    const ceiling = d.heatCeiling();
    // The page is free again, and the card as it was.
    for (let i = 0; i < 6000; i++) r.frame(card !== null && card > 20 ? card : 6, (t += 16.7), card);
    await new Promise((ok) => setTimeout(ok, 0));
    return { ceiling, tier: r.settings().tier };
  };
  const page = await spell(8);
  assert.equal(page.ceiling, null);
  assert.equal(page.tier, "gpu-ultra", "the trees come back, and the finest ground");
  for (const card of [60, null]) {
    const hot = await spell(card);
    assert.notEqual(hot.ceiling, null, `card ${card}: counted as today`);
    assert.notEqual(hot.tier, "gpu-ultra", `card ${card}: and the finest is not tried again`);
  }
});

test("frames that stand in while shaders are built never lower a quick device's quality; slow frames once the picture is whole do", async () => {
  for (const tier of ["gpu-high", "gpu-basic"] as const) {
    const r = new TrueRun({ recipe: LAND, library: LIBRARY, pixels: PIXELS, backend: "webgl2", source: "render.land", tier, device: stub(0.05) });
    await r.place();
    const level = () => r.status().level;
    let t = 0;
    /** As the stage asks it (stage.ts `tick`). */
    const frames = (ms: number, standing: boolean, until: number) => {
      while (t < until) if ((t += ms) && !(standing && r.standsIn(t))) r.frame(ms, t, 3);
    };
    const start = level();
    frames(40, true, 24_000);
    if (tier === "gpu-basic") {
      assert.ok(level() > start, "a slow device still gives way at once");
      continue;
    }
    assert.equal(level(), start, "24 s of them, as on the RTX 4070");
    frames(40, false, 27_000);
    assert.equal(level(), start, "nor the tail of that work");
    frames(40, false, 90_000);
    assert.ok(level() > start, "a whole picture that stays slow is lowered as ever");
  }
});

test("the ground's quality climbs back after a busy spell though the page's own work is never well under the budget", async () => {
  /** A 25 s hold-up, then 90 s of frames whose work takes the page `work` ms at any level, the card `card` at the finest. */
  const visit = async (work: number, card: number) => {
    const d = { ...stub(0.3), caps: async () => ({ backend: "webgpu", compute: true }) as Capabilities };
    const r = new TrueRun({ recipe: LAND, library: LIBRARY, pixels: PIXELS, backend: "webgpu", source: "render.land", device: d });
    r.timed = true;
    await r.place();
    const top = r.status().estimate_ms;
    const took = () => (card * r.status().estimate_ms) / top;
    let t = warm(r);
    for (const end = t + 25_000; t < end; ) r.frame(96, (t += 96), took());
    await new Promise((ok) => setTimeout(ok, 0));
    assert.equal(r.settings().tier, "gpu-basic", "the spell took the trees");
    let trees = 0;
    let moves = 0;
    const from = t;
    for (const end = t + 90_000; t < end; ) {
      // As the stage tells it: the page's work, or the whole frame where it comes at more than twice the budget.
      const c = took();
      const gap = Math.max(16.7, work, c);
      if (r.frame(gap > 2 * r.budget_ms ? gap : work, (t += gap), c)) moves++;
      if (!trees && r.settings().tier !== "gpu-basic") trees = t - from;
    }
    return { tier: r.settings().tier, scale: r.settings().render_scale, trees, moves, ceiling: d.heatCeiling() };
  };
  // The RTX 4070 and the AMD 890M as measured at the Cape.
  for (const [work, card] of [[12, 6], [15, 9], [15, 26]] as const) {
    const v = await visit(work, card);
    // A card over the budget while the page was busy is still counted as hot, and loses the finest ground, never the trees.
    assert.equal(v.tier, card > 17 ? "gpu-high" : "gpu-ultra", `${work} and ${card} ms`);
    assert.equal(v.scale, 1);
    assert.ok(v.trees > 0 && v.trees < 30_000, `trees after ${v.trees} ms`);
  }
  // A card far too slow for the trees stays where it stepped down to, and does not go up and down.
  const slow = await visit(15, 90);
  assert.equal(slow.tier, "gpu-basic");
  assert.ok(slow.moves <= 4, `${slow.moves} moves`);
  // A page over its budget climbs nowhere, whatever the card.
  assert.equal((await visit(20, 6)).tier, "gpu-basic");
});
