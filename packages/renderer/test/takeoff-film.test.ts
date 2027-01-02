// The film of a takeoff (LP3): a build read as a rocket in stages, the climb cut into shots on its own marks, where each
// piece of it is at every second, and the fire and cloud as functions of the second alone.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { AscentPlan, AscentSample, Part, PartsPalette } from "../../ui-contract/src/index.ts";
import { exhaustOf, flameAt, padCloud } from "../src/launch-fire.ts";
import { PAD_LOOKS } from "../src/launch-pad.ts";
import { launchScene, launchStands, turnedTo } from "../src/launch-scene.ts";
import { filmTime, playOn } from "../src/landing-film.ts";
import { stagedRocket } from "../src/rocket-stages.ts";
import { placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { ascentAt, bodiesAt, cutTakeoff, padCleared, padMoves, placeOver, rocketAt, takeoffClock, takeoffView, TAKEOFF_CAMERAS, TAKEOFF_FILM } from "../src/takeoff-film.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const base = read("packs/base-parts/pack.json").provides.other.palette as PartsPalette;
const parts = ["parts", "rockets", "craft-parts", "studies"].flatMap((f) => read(`store-packs/spaceflight-parts/builds/${f}.json`).parts as Part[]);
const palette: PartsPalette = { ...base, parts: [...base.parts, ...parts] };
const stack = (id: string): BuildRecipe => {
  const s = (read("scripts/for-all-mankind/rocket-stacks.json") as { id: string; parts: BuildRecipe["parts"] }[]).find((x) => x.id === id)!;
  return { format: "sse.build/1", name: id, parts: s.parts } as BuildRecipe;
};
const design = (id: string): BuildRecipe | undefined => (read("store-packs/spaceflight-parts/pack.json").provides.other.designs as { id: string; made: { build: BuildRecipe } }[]).find((d) => d.id === id)?.made.build;
const saturn = design("saturn-v-apollo") ?? stack("saturn-v-apollo");
const rocket = stagedRocket(saturn, palette)!;

/** An invented climb: straight up, then over, its first stage dropped at 160 s. */
function climb(more: Partial<AscentPlan> = {}): AscentPlan {
  const telemetry: AscentSample[] = [];
  for (let t = -6.4; t <= 400; t += t < 30 ? 0.8 : 2) {
    const s = Math.max(0, t);
    const [v, a] = [2.2 * s + 0.05 * s * s, 1.1 * s * s + (0.05 * s ** 3) / 3];
    const pitch = Math.max(12, 90 - Math.max(0, s - 10) * 0.4);
    telemetry.push({ t_s: t, altitude_m: 0.8 * a, speed_m_s: v, vertical_m_s: 0.8 * v, downrange_km: (0.6 * a) / 1000, orbit_speed_m_s: v, accel_g: 1, pitch_deg: pitch, mass_kg: 1e6, q_pa: 0, mach: v / 340, air_pa: 101325 * Math.exp((-0.8 * a) / 7500), stage: t < 160 ? 0 : 1, engines: t < -5.9 ? 0 : 5, thrust: t < -5.9 ? 0 : 1, jet_m: t < 60 ? 3.6 : 40, jet_deg: t < 60 ? 1 : 60, phase: "climb" });
  }
  const at = (kind: string, t_s: number, text = kind) => ({ kind, t_s, text });
  const drop = ascentAt(telemetry, 160);
  return {
    verdict: "orbit", heading_deg: 72, radius_m: 6.371e6, gravity_m_s2: 9.8, rocket: rocket.flown, air_at_pad: { density_kg_m3: 1.2, pressure_pa: 101325, sound_m_s: 340 },
    ascent: {
      telemetry, outcome: {} as AscentPlan["ascent"]["outcome"],
      events: [at("ignition", -6.4), at("release", 0), at("clear", 11), at("mach-1", 65), at("max-q", 80), at("staging", 160)],
      dropped: [{ stage: 0, name: "first", t_s: 160, track: Array.from({ length: 40 }, (_, i): [number, number, number] => [160 + 5 * i, drop.altitude_m + 5 * i * drop.vertical_m_s - 4.9 * (5 * i) ** 2, drop.downrange_km + (5 * i * 0.6 * drop.speed_m_s) / 1000]) }],
    },
    ...more,
  } as AscentPlan;
}
const plan = climb();
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

test("a build is read as the stages it burns in, whatever it is called", () => {
  assert.deepEqual(rocket.flown.stages.map((s) => s.engines.reduce((a, e) => a + e.count, 0)), [5, 5, 1], "the spacecraft's own engine is not the third stage's");
  assert.deepEqual(rocket.flown.stages.map(exhaustOf), ["sooty", "hydrogen", "hydrogen"]);
  assert.ok(rocket.flown.length_m > 100 && rocket.flown.length_m < 120);
  assert.ok(rocket.widths_m.every(([x, w]) => x > 100 || w > 3), "a ring with no size on record is no waist");
  const all = rocket.bodies.flatMap((b) => b.parts);
  assert.equal(new Set(all).size, saturn.parts.reduce((a, p) => a + Math.max(1, (p as { count?: number }).count ?? 1), 0), "every part is in one body");
  assert.equal(all.length, new Set(all).size);
  const soyuz = stagedRocket(stack("soyuz-rocket"), palette)!;
  assert.ok(soyuz.flown.stages[0]!.beside && !soyuz.flown.stages[1]!.beside, "its four strap-ons burn beside its core");
  assert.equal(soyuz.flown.stages[0]!.engines[0]!.count, 4);
  assert.equal(stagedRocket({ format: "sse.build/1", name: "a slab", parts: [{ part: "slab", key: "a" }] } as BuildRecipe, palette), null);
});

test("the film is every shot end to end, life's own speed at the pad, and only forward", () => {
  // Flown to orbit on three stages, every shot is in it; on this one, those of a second parting are not.
  const whole = climb();
  whole.ascent.events.push({ kind: "staging", t_s: 300, text: "" }, { kind: "orbit", t_s: 390, text: "" });
  assert.deepEqual(cutTakeoff(TAKEOFF_FILM, whole).map((c) => c.shot.id), TAKEOFF_FILM.map((s) => s.id));
  assert.equal(cutTakeoff(TAKEOFF_FILM, whole).at(-1)!.to_s, 397);
  const cuts = cutTakeoff(TAKEOFF_FILM, plan);
  assert.deepEqual(TAKEOFF_FILM.map((s) => s.id).filter((id) => !cuts.some((c) => c.shot.id === id)), ["away", "thin", "parting-2", "staging-2", "last-burn"]);
  for (let i = 1; i < cuts.length; i++) assert.equal(cuts[i]!.from_s, cuts[i - 1]!.to_s);
  const clock = takeoffClock(cuts);
  assert.ok(clock.length_s > 45 && clock.length_s < 110, `${clock.length_s} s`);
  // Through the lift-off a second of the film is a second.
  const u = playOn(clock, 10 / clock.length_s, 1, clock.length_s, 1);
  assert.ok(Math.abs(filmTime(clock, u) - filmTime(clock, 10 / clock.length_s) - 1) < 0.02);
  // One that stays holds, shuts down, and has no shots of a climb it never made.
  const stays = climb({ verdict: "stays-on-the-pad" });
  stays.ascent.events = stays.ascent.events.slice(0, 1);
  stays.ascent.telemetry = stays.ascent.telemetry.filter((s) => s.t_s <= 0);
  const short = cutTakeoff(TAKEOFF_FILM, stays);
  assert.ok(short.length >= 1 && !short.some((c) => c.shot.id === "staging"));
  assert.deepEqual(padMoves(3, stays, 0), { arms: [0, 0, 0], clamps: 0 });
});

test("it leaves the pad without a jerk, and every piece goes on from where it was let go", () => {
  for (const t of [-20, -3, 0]) assert.ok(dist(rocketAt(plan, 40, t).at, [0, 0, 40]) < 1e-3 && rocketAt(plan, 40, t).nose[2] > 0.9999);
  let was = rocketAt(plan, 40, 0).at;
  for (let t = 0.1; t < 300; t += 0.1) {
    const s = rocketAt(plan, 40, t);
    assert.ok(dist(s.at, was) < 1.4 * Math.max(3, s.s.speed_m_s) * 0.1, `at ${t}: ${dist(s.at, was)}`);
    was = s.at;
  }
  const [before, after] = [159.99, 160.01].map((t) => bodiesAt(plan, rocket, 40, t));
  before!.forEach((b, i) => assert.ok(dist(b.at, after![i]!.at) < 60, `${b.key} jumped ${dist(b.at, after![i]!.at)} m`));
  const later = bodiesAt(plan, rocket, 40, 166);
  assert.ok(later[0]!.loose && !later[1]!.loose && later[1]!.lit);
  assert.ok(dist(later[0]!.at, later[1]!.at) > 5, "and draws clear");
  // Far round the world it is still over the ground it is over.
  const far = placeOver(1000, 2000, 90, 0, 6.371e6);
  assert.ok(Math.abs(Math.hypot(far.at[0], far.at[1], far.at[2] + 6.371e6) - 6.371e6 - 1000) < 1e-3);
});

test("an escape tower flies off ahead and to one side, and never through the rocket", () => {
  const p = climb();
  p.ascent.events.push({ kind: "shed", t_s: 192, text: "escape tower let go" } as (typeof p.ascent.events)[number]);
  const tower = rocket.bodies.find((b) => b.kind === "shed" && b.name === "escape tower")!;
  const top = Math.max(...rocket.bodies.filter((b) => b !== tower).map((b) => b.to_m));
  const at = (t: number) => bodiesAt(p, rocket, 20, t).find((b) => b.key === tower.key)!;
  assert.ok(dist(at(191.999).at, at(192.001).at) < 5, "it goes from where it stood");
  let [led, passed] = [false, false];
  for (let t = 192.05; t < 240; t += 0.05) {
    const w = rocketAt(p, 20, t);
    const b = at(t);
    for (const x of [tower.from_m, tower.to_m]) {
      const q = [0, 1, 2].map((k) => b.at[k]! + b.nose[k]! * x - w.at[k]!);
      const along = q.reduce((a, v, k) => a + v * w.nose[k]!, 0);
      const aside = Math.hypot(...q.map((v, k) => v - along * w.nose[k]!));
      if (along > top + 20) led = true;
      if (along < top) (passed = true), assert.ok(aside > 15, `${(t - 192).toFixed(2)} s after it is ${aside.toFixed(1)} m off the rocket's side, ${along.toFixed(0)} m up it`);
    }
  }
  assert.ok(led && passed, "it goes ahead, and then the rocket goes past it");
});

test("nothing jumps as the stages part: the camera goes over to what is left, and the flame goes out as wide as it burnt", () => {
  const place = { plan, rocket, foot_z: 20, ground_z: 0, clear_m: 120, pad_m: 130, ground: () => 0 };
  for (const camera of ["beside", "behind", "track"] as const) {
    // Where the rocket's middle is in the picture, a sixtieth of a second apart, over the parting.
    const seen = (t: number) => {
      const v = takeoffView(camera, place, t, 0.3);
      const r = rocketAt(plan, 20, t);
      const d = [0, 1, 2].map((k) => r.at[k]! + r.nose[k]! * 60 - v.eye[k]!);
      const far = d.reduce((a, x, k) => a + x * v.forward[k]!, 0);
      return d.map((x, k) => (x / far - v.forward[k]!) / Math.tan((v.fov_deg * Math.PI) / 360));
    };
    for (let t = 159; t < 168; t += 1 / 60) assert.ok(dist(seen(t), seen(t + 1 / 60)) < 0.02, `${camera}: no jump at ${t.toFixed(2)} s`);
  }
  const [on, out] = [{ ...ascentAt(plan.ascent.telemetry, 100), t_s: 100 }, { ...ascentAt(plan.ascent.telemetry, 100), t_s: 102, engines: 0, thrust: 0, jet_m: 0, jet_deg: 0 }];
  let was = flameAt(plan, rocket.jets, ascentAt([on, out], 100.01))!;
  for (let t = 100.02; t < 101.99; t += 1 / 60) {
    const f = flameAt(plan, rocket.jets, ascentAt([on, out], t))!;
    assert.ok(Math.abs(f.length_m / was.length_m - 1) < 0.05 && Math.abs(f.open / was.open - 1) < 0.05, `the flame is as long and wide at ${t.toFixed(2)} s`);
    assert.ok(f.thrust < was.thrust && f.thick < was.thick, "and dims, and thins with it");
    was = f;
  }
  assert.ok(was.thick < 0.05, "to nothing: no shadow is left where it was");
  // Its last sample may be past the parting: it is out by then, and not in one picture.
  const near = (t: number) => flameAt(plan, rocket.jets, ascentAt(plan.ascent.telemetry, t))?.thick ?? 0;
  assert.ok(near(159) > 2 && near(159.98) < 0.1 && near(159.6) > near(159.8), `${near(159)}, ${near(159.6)}, ${near(159.8)}, ${near(159.98)}`);
});

test("every camera sees the rocket at every moment it is used", () => {
  const p = { plan, rocket, foot_z: 40, ground_z: 10, clear_m: 125, pad_m: 122, ground: () => 10 };
  for (const camera of TAKEOFF_CAMERAS)
    for (const t of camera === "pad" ? [-6, 0, 8, 15] : camera === "mount" ? [-6, 0, 1] : camera === "tower" ? [0, 4, 6] : camera === "track" ? [16, 60] : [30, 100, 158, 170, 230]) {
      const v = takeoffView(camera, p, t, 0.5);
      const all = [...v.eye, ...v.forward, ...v.up, v.fov_deg];
      assert.ok(all.every(Number.isFinite), camera);
      assert.ok(Math.abs(Math.hypot(...v.forward) - 1) < 1e-6 && v.fov_deg > 1 && v.fov_deg < 90);
      const r = rocketAt(plan, 40, t);
      const L = rocket.flown.length_m;
      // Some of it is inside the picture: a point along it within the lens's half angle.
      const seen = Array.from({ length: 41 }, (_, i) => r.at.map((x, k) => x + r.nose[k]! * L * (i / 40 - (camera === "aboard" ? 0.6 : 0)))).some((q) => {
        const d = q.map((x, k) => x - v.eye[k]!);
        return (d[0]! * v.forward[0] + d[1]! * v.forward[1] + d[2]! * v.forward[2]) / Math.hypot(...d) > Math.cos((v.fov_deg * Math.PI) / 360);
      });
      assert.ok(seen, `${camera} at ${t} s looks past it`);
      assert.ok(v.eye[2] > 0 || t > 30, `${camera} at ${t} s is under the ground`);
    }
});

test("in a wood, the ground round the pad is clear past where you stand to watch, and the far camera is over the tops", () => {
  assert.ok(Math.abs(padCleared(110.6) - 453) < 2, "a Saturn V's is Launch Complex 39A's");
  assert.ok(padCleared(110.6) > 1.5 * 2.7 * 110.6, "the walker's stand is well inside it");
  const p = { plan, rocket, foot_z: 40, ground_z: 10, clear_m: 125, pad_m: 122, ground: () => 10 };
  const up = (tops_m?: number) => takeoffView("track", { ...p, ...(tops_m ? { tops_m } : {}) }, 20, 0.5).eye[2] - 10;
  assert.ok(Math.abs(up() - 2.2) < 1e-9);
  assert.ok(up(25) > 1.2 * 25 + 2);
  for (const camera of ["pad", "mount", "tower"] as const) assert.ok(Math.hypot(...takeoffView(camera, p, 0, 0.5).eye.slice(0, 2)) < 0.6 * padCleared(rocket.flown.length_m), `${camera} looks out of the wood`);
});

test("no camera hangs upside down", () => {
  const p = { plan, rocket, foot_z: 40, ground_z: 10, clear_m: 125, pad_m: 122, ground: () => 10 };
  for (const camera of TAKEOFF_CAMERAS)
    for (const t of [30, 100, 158, 230]) {
      const v = takeoffView(camera, p, t, 0.5);
      const { up } = rocketAt(plan, 40, t);
      assert.ok(v.up[0] * up[0] + v.up[1] * up[1] + v.up[2] * up[2] > -1e-6, `${camera} at ${t} s has the ground over it`);
    }
});

test("the pad and the rocket's pieces are things of their own, and turn as one frame", () => {
  const s = launchScene(rocket, saturn, "apollo", palette, {}, { hi: 10, lo: 9 })!;
  assert.equal(s.things[0]!.id, "pad");
  assert.equal(s.things.length, 1 + s.pad.moves.arms.length + s.pad.moves.clamps.length + rocket.bodies.length);
  for (const t of [-10, 3, 100, 170, 260])
    for (const [i, b] of launchStands(s, plan, t).entries()) {
      const [x, y, z] = b.axes;
      for (const v of b.axes) assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-6, `${s.things[i]!.id} at ${t}`);
      const right = x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0]);
      assert.ok(Math.abs(right - 1) < 1e-6, `${s.things[i]!.id} is turned inside out`);
    }
  assert.deepEqual(turnedTo([0, 0, 1]), [[0, 0, 1], [1, 0, 0], [0, 1, 0]]);
  // An arm swung back has left the rocket's way: its reach is past the tower's face.
  const arm = s.things.findIndex((t) => t.id === `pad/${s.pad.moves.arms[1]!.key}`);
  const reach = (t: number) => {
    const st = launchStands(s, plan, t)[arm]!;
    const p = s.things[arm]!.model.positions;
    let least = Infinity;
    for (let i = 0; i < p.length; i += 3) least = Math.min(least, Math.hypot(...[0, 1].map((k) => st.origin[k]! + st.axes[0][k]! * p[i]! + st.axes[1][k]! * p[i + 1]! + st.axes[2][k]! * p[i + 2]!)));
    return least;
  };
  assert.ok(reach(6) > reach(-10) + 3, `${reach(-10)} m, then ${reach(6)} m from the middle`);
});

test("a tower's arms stay on the tower as they swing, and end up along its face", () => {
  for (const look of PAD_LOOKS) {
    const s = launchScene(rocket, saturn, look, palette, {}, { hi: 10, lo: 9 })!;
    const tower = placeBuild(s.pad.build, palette).placed.find((q) => q.key === "tower")!;
    const [half, face] = [tower.part.shape.radius_m, tower.z - tower.part.shape.radius_m];
    for (const { key } of s.pad.moves.arms) {
      const i = s.things.findIndex((t) => t.id === `pad/${key}`);
      const p = s.things[i]!.model.positions;
      const at = (t: number) => {
        const st = launchStands(s, plan, t)[i]!;
        return Array.from({ length: p.length / 3 }, (_, k) => [0, 1].map((c) => st.origin[c]! + st.axes[0][c]! * p[3 * k]! + st.axes[1][c]! * p[3 * k + 1]! + st.axes[2][c]! * p[3 * k + 2]!) as [number, number]);
      };
      const still = at(-1000);
      const [root, tip] = [still.map((q, k) => [q, k] as const).filter(([q]) => q[1] > face - 0.4).map(([, k]) => k), still.map((q, k) => [q, k] as const).filter(([q]) => q[1] < Math.min(...still.map((v) => v[1])) + 0.3).map(([, k]) => k)];
      for (let t = -100; t < 8; t += 0.5) {
        const now = at(t);
        const near = Math.min(...root.map((k) => Math.hypot(Math.max(0, Math.abs(now[k]![0]) - half), now[k]![1] - face)));
        assert.ok(near < 0.6, `${look} ${key} at ${t} s: ${near} m off the tower`);
        assert.ok(Math.max(...now.map((q) => q[1])) < face + 0.3, `${look} ${key} at ${t} s is in the tower`);
      }
      const back = at(8);
      assert.ok(tip.every((k) => back[k]![1] > face - 5), `${look} ${key} lies along the face`);
    }
  }
});

test("fire and cloud are functions of the second, and there is no cloud where there is no air", () => {
  assert.equal(flameAt(plan, rocket.jets, ascentAt(plan.ascent.telemetry, -10)), null);
  const [low, high] = [5, 150].map((t) => flameAt(plan, rocket.jets, ascentAt(plan.ascent.telemetry, t))!);
  assert.equal(low!.jets.length, 5);
  assert.ok(high!.wide_m > 3 * low!.wide_m, "it opens as the air thins");
  const fire = { ground_z: 0, foot_z: 30, mouth_m: 40, ways: [[0, 1], [0, -1]] as [number, number][], length_m: 110, foot_m: 10, wind: [3, 0] as const };
  const cloud = padCloud(plan, fire, "a");
  assert.deepEqual(cloud(-7), []);
  assert.ok(cloud(8).length > 60);
  assert.deepEqual(cloud(8), padCloud(plan, fire, "a")(8), "the same on every screen");
  assert.ok(cloud(8).every((p) => p.at.every(Number.isFinite) && p.hides <= 1 && p.r_m > 0));
  assert.deepEqual(padCloud(climb({ air_at_pad: { density_kg_m3: 0, pressure_pa: 0, sound_m_s: 0 } }), fire, "a")(8), []);
});

test("a rocket can leave from a pad of any look, a catch tower's arms standing open", () => {
  for (const look of PAD_LOOKS) {
    const s = launchScene(rocket, saturn, look, palette, {}, { hi: 10, lo: 9 })!;
    assert.ok(s.things.length > 5, look);
    assert.equal(launchStands(s, plan, 3).length, s.things.length);
    if (s.pad.moves.catch) for (const a of s.pad.moves.catch.arms) assert.equal(a.now_deg, s.pad.moves.catch.open_deg);
  }
});

test("a rocket lit under a liquid climbs from as deep as it floats, with no jump at the start or at the surface", () => {
  const at = (t: number) => ({ ...plan.ascent.telemetry[0]!, t_s: t, altitude_m: t < 0 ? -90 : 5 * t * t - 90, vertical_m_s: Math.max(0, 10 * t), speed_m_s: Math.max(0, 10 * t) });
  const tel = Array.from({ length: 12 }, (_, i) => at(i - 2));
  assert.equal(ascentAt(tel, -1.5).altitude_m, -90);
  assert.equal(ascentAt(tel, 0).altitude_m, -90);
  for (let t = 0.1; t < 9; t += 0.1) assert.ok(Math.abs(ascentAt(tel, t).altitude_m - (5 * t * t - 90)) < 0.01, `${t.toFixed(1)} s: ${ascentAt(tel, t).altitude_m}`);
});

test("once its engines are out in orbit it goes on as it went", () => {
  const tel = plan.ascent.telemetry;
  const [end, on] = [tel.at(-1)!, ascentAt(tel, tel.at(-1)!.t_s + 5)];
  assert.equal(on.engines, 0);
  assert.ok(Math.abs((on.downrange_km - end.downrange_km) * 1000 - 5 * Math.hypot(end.speed_m_s, 0) * 0.6) < 0.01 * 5 * end.speed_m_s);
});

test("from the stage above, the one let go is in the picture as it draws back, and the camera stays where it is bolted", () => {
  const p = { plan, rocket, foot_z: 40, ground_z: 10, clear_m: 125, pad_m: 122, ground: () => 10 };
  const second = rocket.bodies.find((b) => b.kind === "stage" && b.stage === 1)!;
  for (const t of [156, 159.9, 160.1, 163]) {
    const v = takeoffView("parting", p, t, 0);
    const r = rocketAt(plan, 40, t);
    const along = v.eye.reduce((a, x, k) => a + (x - r.at[k]!) * r.nose[k]!, 0);
    assert.ok(along > second.from_m && along < second.to_m, `${along} m up it at ${t}`);
    const first = bodiesAt(plan, rocket, 40, t).find((b) => b.key === rocket.bodies.find((x) => x.stage === 0 && x.kind === "stage")!.key)!;
    const top = first.at.map((x, k) => x + first.nose[k]! * second.from_m * 0.5 - v.eye[k]!);
    assert.ok(top.reduce((a, x, k) => a + x * v.forward[k]!, 0) / Math.hypot(...top) > Math.cos((v.fov_deg * Math.PI) / 360), `in the picture at ${t}`);
  }
});
