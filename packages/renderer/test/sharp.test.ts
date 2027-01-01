// The drawing size every 3D view shares (stage/sharp.ts): one pixel a point while moving, the screen's own at rest, and
// while moving too at a chosen Full, where it is the first thing slow frames take away.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LIBRARY } from "../src/passes.ts";
import type { RecipeDoc } from "../src/recipe.ts";
import { HeatWatch, type Capabilities, type ProbeResult, type QualityChoice } from "../src/probe.ts";
import { EDGE_LOOKS, MOST_PIXELS, ratioSteps, restRatio, sharpest } from "../src/stage/sharp.ts";
import { TrueRun, type TrueDevice } from "../src/true-run.ts";
import type { Tier } from "../../ui-contract/src/index.ts";

const LAND: RecipeDoc = JSON.parse(readFileSync(new URL("../src/recipes/land-true.json", import.meta.url), "utf8"));
const PIXELS = 1920 * 1080;
const caps: Capabilities = { backend: "webgpu", compute: true, half_float: true, textures_3d: true, max_texture: 8192, timestamps: true, memory_gb: 8, screen_px: PIXELS, pixel_ratio: 2, reduced_motion: false, save_data: false, adapter: "test" };

function device(speed: number | null, q: QualityChoice = "auto") {
  const heat = new HeatWatch();
  const d: TrueDevice = {
    caps: async () => caps,
    speed: async (): Promise<ProbeResult | null> => (speed === null ? null : { schema: "sse.render-probe/1", key: "k", backend: "webgpu", method: "timestamp", scenes_ms: { fill: 1, march: 1, geometry: 1 }, factors: { fill: speed, march: speed, geometry: speed }, steady: true }),
    quality: () => q,
    heatCeiling: () => heat.ceiling,
    heatDown: (now: number, t: Tier) => heat.down(now, t),
    onChange: () => () => {},
  };
  return { d, heat };
}
async function run(speed: number | null, q: QualityChoice = "auto", top = 2, memory_gb = 8) {
  const { d, heat } = device(speed, q);
  d.caps = async () => ({ ...caps, memory_gb });
  const r = new TrueRun({ recipe: LAND, library: LIBRARY, pixels: PIXELS, sharpest: top, backend: "webgpu", source: "render.land", device: d });
  await r.place();
  return { r, heat };
}
/** Frames of one length, one after another, from `t`. Returns the clock after them. */
function frames(r: TrueRun, ms: number, n: number, t = 0): number {
  for (let i = 0; i < n; i++) r.frame(ms, (t += ms));
  return t;
}

test("the sharpest ratio is the screen's own, at most 2, never under 1, and within the largest picture", () => {
  assert.equal(sharpest(1280, 720, 1.5, "webgpu"), 1.5);
  assert.equal(sharpest(390, 844, 3, "webgl2"), 2);
  assert.equal(sharpest(1280, 720, 0.8, "webgpu"), 1, "a page zoomed out is drawn as it was");
  assert.equal(sharpest(960, 540, 4, "webgpu", true), 4, "a film of a small page fills a 4K picture");
  assert.equal(sharpest(960, 540, 4, "webgpu"), 2, "and only a film does");
  assert.equal(sharpest(1920, 1080, 4, "webgpu", true), 2, "never a larger picture than 4K");
  assert.equal(sharpest(1280, 720, Number.NaN, "webgpu"), 1);
  const r = sharpest(2560, 1440, 2, "webgpu");
  assert.ok(Math.abs(2560 * 1440 * r * r - MOST_PIXELS.webgpu) < 1);
  assert.equal(sharpest(3840, 2160, 2, "webgl2"), 1, "a view already past the limit in points is not made smaller");
});

test("the steps fall to 1 by about 30% of the pixels each, and rest takes the sharpest that is not a slow frame", () => {
  const s = ratioSteps(2);
  assert.equal(s[0], 2);
  assert.equal(s.at(-1), 1);
  for (let i = 1; i < s.length; i++) assert.ok(s[i]! < s[i - 1]!);
  assert.deepEqual(ratioSteps(1), [1]);
  assert.equal(restRatio(s, 1, 10), 2, "10 ms at one, 40 at two");
  assert.ok(restRatio(s, 1, 60) < 1.3 && restRatio(s, 1, 60) > 1);
  assert.equal(restRatio(s, 1, 400), 1, "a software GPU stays as it was");
});

test("Auto moves at one pixel a point and rests at the screen's own; its placement never hears of the ratio", async () => {
  for (const speed of [0.2, 0.5, 1, 2]) {
    const a = (await run(speed, "auto", 1)).r;
    const b = (await run(speed, "auto", 2)).r;
    assert.equal(b.settings().tier, a.settings().tier, `speed ${speed}: the same tier on a sharper screen`);
    assert.equal(b.status().max, a.status().max);
    assert.equal(b.ratio(), 1);
    assert.equal(a.ratio(true), 1);
  }
  const { r } = await run(0.2);
  frames(r, 6, 40);
  assert.equal(r.ratio(true), 2);
});

test("a device whose frames are slow, or that nothing is known of, rests as it moves", async () => {
  const slow = (await run(4)).r;
  frames(slow, 700, 60);
  assert.equal(slow.ratio(true), 1);
  const unknown = (await run(null)).r;
  assert.equal(unknown.ratio(true), 1);
});

test("frames that come slowly under a hand's drag still rest sharp, where the card says it drew them quickly", async () => {
  const { r } = await run(0.2);
  let t = 0;
  for (let i = 0; i < 8; i++) r.frame(44, (t += 44), 3.5);
  assert.equal(r.ratio(true), 2);
  for (let i = 0; i < 8; i++) r.frame(270, (t += 270), 260);
  assert.equal(r.ratio(true), 1, "a card that is slow itself stays as it moves");
});

test("a step down on slow frames does not forget they were slow: the rest straight after it stays as it moves", async () => {
  const { r } = await run(0.2); // Its measured speed says quick; the frames say 270 ms.
  let t = 0;
  let steps = 0;
  let was = r.status().level;
  while (t < 60_000 && r.status().level < r.status().max) {
    t = frames(r, 270, 1, t);
    if (r.status().level === was) continue;
    (was = r.status().level), steps++;
    assert.equal(r.ratio(true), 1, `sharp at rest straight after step ${steps}`);
  }
  assert.ok(steps >= 1);
});

test("Full moves at the screen's own ratio on a quick device, and gives that up before anything else", async () => {
  const { r, heat } = await run(0.1, "full");
  assert.equal(r.ratio(), 2);
  assert.deepEqual(r.status().badge.reduced, false);
  let t = 0;
  while (r.ratio() > 1) {
    const s = r.settings();
    assert.equal(s.tier, "gpu-high");
    assert.equal(s.render_scale, 1, "nothing of the recipe's goes while the ratio can");
    t = frames(r, 60, 1, t);
    assert.ok(t < 60_000, "it steps down on slow frames");
  }
  assert.match(r.status().badge.detail[0]!, /sharpness/);
  // Then the recipe's own steps, the tier kept.
  frames(r, 60, 400, t);
  assert.equal(r.settings().tier, "gpu-high");
  assert.equal(r.settings().render_scale, 0.5);
  assert.equal(r.status().level, r.status().max);
  assert.equal(heat.ceiling, null);
});

test("a drag that starts after a pause is not left at a ratio the card is far too slow for", async () => {
  const { r } = await run(0.1, "full");
  assert.equal(r.ratio(), 2);
  r.frame(10, 1000, 10);
  let t = 6000; // The pause.
  for (let i = 0; i < 8; i++) r.frame(100, (t += 100), 100 * (r.ratio() / 2) ** 2);
  assert.equal(r.ratio(), 1, "0.8 s in");
  assert.equal(r.settings().tier, "gpu-high");
  assert.equal(r.settings().render_scale, 1);
});

test("a change of ratio is no change of tier: the next slow frames are judged at once, and it is not heat", async () => {
  const { r, heat } = await run(0.1, "full");
  // Warm, so heat would be heard of; then slow until every ratio step is taken.
  let t = 0;
  while (t < 62_000) t = frames(r, 12, 1, t);
  const at: number[] = [];
  let was = r.ratio();
  while (r.ratio() > 1 && t < 200_000) {
    t = frames(r, 60, 1, t);
    if (r.ratio() !== was) (at.push(t), (was = r.ratio()));
  }
  assert.ok(at.length >= 3);
  for (let i = 1; i < at.length; i++) assert.ok(at[i]! - at[i - 1]! < 4000, `step ${i} waited ${at[i]! - at[i - 1]!} ms`);
  assert.equal(heat.ceiling, null);
});

test("Full on a device its measured speed says cannot keep the ratio up starts at one, as before; Light never moves sharper", async () => {
  assert.equal((await run(3, "full")).r.ratio(), 1);
  const light = (await run(0.1, "light")).r;
  assert.equal(light.ratio(), 1);
  assert.equal(light.ratio(true), 2);
});

test("on Auto a picture that keeps moving turns sharp where the card has time to spare, and only there", async () => {
  // A running clock at 60 frames a second, `ms` of the card's time at one pixel a point.
  const play = (r: TrueRun, ms: number, n: number, t = 0) => {
    for (let i = 0; i < n; i++) {
      const card = ms * r.ratio() ** 2;
      r.frame(card, (t += 16.7), card);
    }
    return t;
  };
  const quick = (await run(0.1)).r;
  play(quick, 1.5, 60);
  assert.equal(quick.ratio(), 1, "not at once");
  const t = play(quick, 1.5, 60, 1002);
  assert.equal(quick.ratio(), 2);
  assert.equal(quick.status().badge.reduced, false);
  // The scene grows heavier: given up within a few frames, before anything of the recipe's.
  play(quick, 9, 8, t);
  assert.equal(quick.ratio(), 1);
  assert.equal(quick.status().level, 0);
  const some = (await run(0.1)).r;
  play(some, 3.5, 200);
  assert.ok(some.ratio() > 1 && some.ratio() < 2, "part of the way");
  const busy = (await run(0.1)).r;
  play(busy, 8, 400);
  assert.equal(busy.ratio(), 1);
  // A device that cannot say what its card spends moves as before.
  const mute = (await run(0.1)).r;
  frames(mute, 2, 400);
  assert.equal(mute.ratio(), 1);
});

test("a craft's smoothed edges go before any pixels and before the recipe's steps, and are never drawn where memory is short", async () => {
  const full = (await run(0.1, "full")).r;
  full.smooths = true;
  let t = 0;
  for (let i = 0; i < 6; i++) full.frame(100, (t += 100), 100);
  assert.equal(full.plainEdges, true);
  assert.equal(full.ratio(), 2, "the pixels are still there");
  for (let i = 0; i < 6; i++) full.frame(100, (t += 100), 100);
  assert.equal(full.ratio(), 1);
  const auto = (await run(0.1, "auto", 1)).r;
  auto.smooths = true;
  t = 0;
  while (!auto.plainEdges && t < 60_000) t = frames(auto, 40, 1, t);
  assert.equal(auto.status().level, 0, "nothing of the recipe's went first");
  while (auto.status().level === 0 && t < 60_000) t = frames(auto, 40, 1, t);
  assert.equal(auto.status().level, 1);
  const none = (await run(0.1, "auto", 1)).r;
  t = 0;
  while (none.status().level === 0 && t < 60_000) t = frames(none, 40, 1, t);
  assert.equal(none.plainEdges, false, "with no craft in the picture there is nothing to give");
  assert.equal((await run(0.1, "full", 2, 4)).r.plainEdges, true);
});

test("a device whose frames at rest turn out slow rests as it moves from then on, until they are quick again", async () => {
  const { r } = await run(0.1);
  let t = 1000;
  /** One rest: moved, then refining frames `ms` apart at one pixel a point. */
  const rest = (ms: number) => {
    r.moved(t);
    t += 600;
    for (let i = 0; i < 3; i++) {
      const own = ms * r.ratio(true) ** 2;
      if (r.rest.next(t)) r.rest.done(t, 1);
      t += own;
    }
    r.rest.next(t);
  };
  rest(150);
  assert.equal(r.ratio(true), 2, "foreseen quick, and one slow rest is not enough");
  rest(150);
  rest(150);
  r.moved(t);
  assert.equal(r.ratio(true), 1);
  rest(5);
  rest(5);
  r.moved(t);
  assert.equal(r.ratio(true), 2);
});

test("thin built parts have their edges smoothed on a quick device, until slow frames take that; never on a slow one", async () => {
  const { r } = await run(0.1);
  assert.equal(r.settings().samples, 1, "nothing thin in the picture");
  r.smooths = true;
  assert.equal(r.settings().samples, EDGE_LOOKS);
  assert.equal(r.settings(true).samples, EDGE_LOOKS, "at rest too: another number would build every shader again");
  frames(r, 90, 200);
  assert.equal(r.settings().samples, 1);
  const { r: slow } = await run(null);
  slow.smooths = true;
  assert.equal(slow.settings().samples, 1);
});

test("a card's time not known just now is the last one known, never the pauses that go with it", async () => {
  const { r } = await run(0.2);
  let t = 0;
  for (let i = 0; i < 6; i++) r.frame(12, (t += 16), 4);
  const sharp = r.ratio(true);
  assert.ok(sharp > 1.4);
  for (let i = 0; i < 6; i++) r.frame(180, (t += 180), null);
  assert.equal(r.ratio(true), sharp);
  // None yet, but the device will say: its measured speed stands in for it.
  const { r: fresh } = await run(0.2);
  fresh.timed = true;
  for (let i = 0; i < 6; i++) fresh.frame(180, 180 * (i + 1), null);
  assert.ok(fresh.ratio(true) > 1.4);
});

test("at Light on Auto, a card far quicker than its measured speed is measured again, once it has shown so", async () => {
  const tell = async (speed: number, card: number, q: QualityChoice = "auto") => {
    const { d } = device(speed, q);
    let asked = 0;
    d.doubt = () => void asked++;
    const r = new TrueRun({ recipe: LAND, library: LIBRARY, pixels: PIXELS, sharpest: 1, backend: "webgpu", source: "render.land", device: d });
    await r.place();
    for (let i = 0; i < 100; i++) r.frame(16, 16 * (i + 1), card);
    return asked;
  };
  assert.equal(await tell(2, 3), 1, "foretold 12 ms and more, took 3");
  assert.equal(await tell(2, 12), 0, "as slow as it was measured");
  assert.equal(await tell(0.2, 0.2), 0, "not at Light");
  assert.equal(await tell(2, 3, "light"), 0, "the person chose Light");
});

test("a page that pauses while the picture rests does not make the next rest soft, where the card tells its own time", async () => {
  const rests = async (card: number | null) => {
    const { r } = await run(0.2);
    let t = 0;
    for (let i = 0; i < 6; i++) r.frame(16, (t += 16), card);
    for (let n = 0; n < 3; n++) {
      t += 600;
      for (let k = 0; k < 4; k++) (r.rest.next(t), r.rest.done(1), (t += 900));
      r.moved(t);
    }
    return r.ratio(true);
  };
  assert.ok((await rests(4)) > 1.4);
  assert.equal(await rests(null), 1, "with no such time the pauses are all there is to go by");
});

test("smoothed edges go where the card stays over budget with them, and nothing else does while the page keeps up", async () => {
  const { r } = await run(0.1);
  r.smooths = true;
  let t = 0;
  for (let i = 0; i < 600; i++) r.frame(6, (t += 30), 30);
  assert.equal(r.settings().samples, 1);
  assert.equal(r.settings().tier, "gpu-ultra", "the trees stay");
  assert.equal(r.status().level, 0);
  const { r: quick } = await run(0.1);
  quick.smooths = true;
  for (let i = 0; i < 600; i++) quick.frame(6, 16 * (i + 1), 9);
  assert.equal(quick.settings().samples, EDGE_LOOKS);
});

test("a film, stepped picture by picture, keeps a chosen Full at the screen's own ratio however slow each picture is", async () => {
  const { r } = await run(1, "full");
  const t = frames(r, 90, 200);
  assert.ok(r.ratio() < 2, "moving, slow frames take it away");
  assert.equal(r.filmed(), true);
  assert.equal(r.ratio(), 2);
  assert.equal(r.settings().render_scale, 1);
  frames(r, 90, 200, t);
  assert.ok(r.ratio() < 2, "and running again it is judged as before");
});

test("a film on Auto changes nothing", async () => {
  const { r } = await run(1, "auto");
  frames(r, 90, 200);
  const was = [r.ratio(), r.settings().tier, r.settings().render_scale];
  assert.equal(r.filmed(), false);
  assert.deepEqual([r.ratio(), r.settings().tier, r.settings().render_scale], was);
});

test("the rest after the smoothed edges went is not foretold from what the card took with them", async () => {
  const { r } = await run(0.2);
  r.smooths = r.timed = true;
  let t = 0;
  while (!r.plainEdges && t < 60_000) r.frame(6, (t += 30), 60);
  assert.equal(r.plainEdges, true);
  assert.equal(r.ratio(true), 2, "none known yet: the measured speed stands in");
  for (let i = 0; i < 3; i++) r.frame(6, (t += 30), 60);
  assert.equal(r.ratio(true), 2, "times read late are an older picture's");
  for (let i = 0; i < 10; i++) r.frame(6, (t += 30), 60);
  assert.ok(r.ratio(true) < 2, "but a card still that slow is believed");
});

/** A view standing still: one rest after another change at `t`, as the stage draws it, until it is sharp. The card takes
 * `cost` ms at one pixel a point for a whole picture (its share for a smaller one); `told`: it says so. */
function stand(r: TrueRun, t: number, cost: number, told = true): { t: number; begun: number; ratio: number; scale: number } {
  r.moved(t);
  t += 600;
  let begun = 1;
  while (begun < 20) {
    const step = r.rest.next(t);
    if (!step) break;
    const ms = cost * (r.ratio(true) * r.settings(true).render_scale) ** 2;
    t += Math.max(16.7, ms);
    r.rest.done(t, 1);
    if (r.rested(told ? ms : null)) (r.rest.held(), begun++);
  }
  return { t, begun, ratio: r.ratio(true), scale: r.settings(true).render_scale };
}

test("a view that stops after a slow spell finds out at rest that the device is quick, and is drawn whole", async () => {
  for (const told of [true, false]) {
    const { r } = await run(0.2);
    // The page is held up: frames 90 ms apart, whatever the card does, until the quality has gone down.
    let t = 0;
    while (r.settings().render_scale > 0.5 && t < 120_000) r.frame(90, (t += 90), null);
    assert.equal(r.settings().render_scale, 0.5, "the spell took it to half");
    const level = r.status().level;
    const s = stand(r, t, 5, told);
    assert.equal(s.scale, 1, `told ${told}: whole again`);
    assert.equal(s.ratio, 2, `told ${told}: and at the screen's own sharpness`);
    assert.equal(r.rest.state, "sharp", "it comes to an end");
    assert.ok(s.begun <= 4);
    assert.equal(r.status().level, level, "what it draws moving is the governor's alone");
    // A lone change redraws it as sharp, and the next rest starts so.
    assert.equal(stand(r, s.t, 5, told).begun, 1);
  }
});

test("a rest foretold too dear is drawn again at what its own frames allow (AMD 890M: 22.5 ms moving, 28 at full rest)", async () => {
  const { r } = await run(1, "auto", 1.5);
  let t = 0;
  for (let i = 0; i < 20; i++) r.frame(22.5, (t += 30), 45);
  assert.ok(r.ratio(true) < 1.5, "foretold near 100 ms");
  const s = stand(r, t, 12.4);
  assert.equal(s.ratio, 1.5);
  assert.equal(s.begun, 2);
  for (let i = 0; i < 20; i++) r.frame(22.5, (t = Math.max(t, s.t) + 30), 45);
  assert.equal(r.ratio(true), 1.5, "and after the next drag at once");
});

test("slow rests seen before the card first told its time do not hold it soft once it tells", async () => {
  const { r } = await run(0.2);
  let t = 1000;
  for (let n = 0; n < 3; n++) {
    t += 600;
    for (let k = 0; k < 4; k++) (r.rest.next(t), r.rest.done(t, 1), (t += 900));
    r.moved(t);
  }
  assert.equal(r.ratio(true), 1);
  for (let i = 0; i < 6; i++) r.frame(16, (t += 16), 4);
  assert.equal(r.ratio(true), 2);
});

test("a device slow in itself is not drawn sharper at rest than it moves", async () => {
  for (const [speed, cost, told] of [[0.2, 700, true], [4, 700, false], [null, 60, false]] as const) {
    const { r } = await run(speed);
    let t = 0;
    for (let i = 0; i < 200; i++) r.frame(cost, (t += cost), told ? cost : null);
    const [scale, ratio] = [r.settings(true).render_scale, r.ratio(true)];
    const s = stand(r, t, cost, told);
    assert.deepEqual([s.begun, s.scale, s.ratio], [1, scale, ratio], `${speed} ${cost}`);
  }
});
