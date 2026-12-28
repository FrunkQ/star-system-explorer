// Two craft on one line (AT2), drawn from what the kernel says: the golden answers are the kernel's own, so a picture
// that stands them anywhere else fails here.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stackPalette } from "../../ui-contract/src/index.ts";
import { usualPlace, dockPlaces } from "../src/berth.ts";
import { lineEnd, pairNow, type HeldLine } from "../src/pair.ts";
import { drawnShares, spaceModel } from "../src/space-built.ts";
import { headed, stood, type Berth, type Heading, type V3 } from "../src/space-stand.ts";
import type { BuildRecipe } from "../src/ship-build.ts";

const text = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");
interface Ship { construct: string; near: { r_m: V3; v_m_s: V3 }; heading?: Heading; held?: { on: string; berth: Berth; line?: HeldLine & { figures: { line_m: number; rpm: number } } } }
const reads = text("tests/golden/areas/compound.jsonl").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { type: string; at_s: number; ships: Ship[] }).filter((r) => r.type === "ships_are");
const at = (s: number) => reads.find((r) => r.at_s === s)!.ships;
const [early, late, gone] = [at(63115206000), at(63115206130), at(63115206600)];
const lineOf = (ships: Ship[]) => ships.find((s) => s.held?.line)!.held!.line!;
const less = (a: readonly number[], b: readonly number[]) => a.map((x, i) => x - b[i]!) as V3;
const len = (a: readonly number[]) => Math.hypot(...a);
const near = (a: readonly number[], b: readonly number[], e: number) => assert.ok(a.every((x, i) => Math.abs(x - b[i]!) <= e), `${a} is not ${b}`);

test("between two reads the picture has them where the kernel does, while the turn is still growing", () => {
  const [a, b] = [lineOf(early), lineOf(late)];
  assert.ok(b.motion[0]!.turns - a.motion[0]!.turns > 0.2, "far enough round that standing still would show");
  const [drawn, told] = [pairNow(a, 130)!, pairNow(b, 0)!];
  for (const who of ["on", "held"] as const) {
    near(drawn[who].at_m, told[who].at_m, 0.05);
    drawn[who].axes.forEach((x, i) => near(x, told[who].axes[i]!, 1e-3));
  }
  assert.ok(Math.abs(drawn.hz * 60 - b.figures.rpm) < 1e-3);
});

test("the line drawn is as long as the line let out, and its middle of mass does not move", () => {
  const l = lineOf(early);
  // What the record knows of their weights: the carrier's with the lander it also holds, and the rover's.
  const mass = { on: 28770 + 15100, held: 30 };
  const own = { on: [-0.5, 0, 0.2], held: [0, 0.2, 0] } as const;
  for (const t of [0, 77, 200, 401, 900]) {
    const p = pairNow(l, t)!;
    assert.ok(Math.abs(len(less(p.ends[0], p.ends[1])) - 100) < 0.02, `at ${t} s`);
    const m = [0, 1, 2].map((i) => (["on", "held"] as const).reduce((n, w) => n + mass[w] * (p[w].at_m[i]! + p[w].axes.reduce((q, x, j) => q + x[i]! * own[w][j]!, 0)), 0) / (mass.on + mass.held));
    near(m, l.centre_m, 0.01);
  }
});

test("both swing in the picture, the line runs door to door, and a clock too fast to follow turns them as fast as can be seen", () => {
  const crafts = early.map((s) => ({ id: s.construct, sun: [1, 0, 0] as V3, near: s.near, heading: s.heading, held: s.held, after_s: 0 }));
  const pair = (turns?: number) => stood(crafts, () => [[1, 0, 0], [0, 1, 0], [0, 0, 1]], () => null, () => turns);
  const [a, b] = [pair(0), pair(0.25)];
  const line = early.find((s) => s.held?.line)!;
  for (const id of [line.construct, line.held!.on]) {
    const [p, q] = [a.get(id)!, b.get(id)!];
    assert.ok(Math.abs(len(less(p.r_m, q.r_m)) - Math.SQRT2 * len(less(p.r_m, a.get(line.construct)!.line!.about))) < 0.5, "a quarter turn about the point they share");
  }
  const ends = a.get(line.construct)!.line!.ends;
  assert.ok(Math.abs(len(less(ends[0], ends[1])) - 100) < 0.02);
});

test("let go while turning, each keeps turning and they draw apart", () => {
  const [csm, lrr] = ["csm", "lrr"].map((n) => gone.find((s) => s.construct.endsWith(`ship:${n}`))!);
  for (const s of [csm!, lrr!]) assert.ok(Math.abs(s.heading!.turn!.hz * 60 - 1) < 1e-6, "still once a minute");
  // The radius between them times the rate of the turn, for the hundred seconds since: never the line's own length.
  assert.ok(len(less(csm!.near.r_m, lrr!.near.r_m)) > 1000);
  const c = { ...lrr!.near, heading: lrr!.heading! };
  const [x, y] = [headed(c.heading, c.r_m, c.v_m_s, [1, 0, 0], 0)!, headed(c.heading, c.r_m, c.v_m_s, [1, 0, 0], 0.5)!];
  assert.ok(x.some((v, i) => len(less(v, y[i]!)) > 1.9), "half a turn turns it about");
});

test("two on one line share the depth, so the line hides just what it should", () => {
  const far = (tie?: string) => drawnShares([{ rel: [0, 0, 100], radius: 5, tie }, { rel: [0, 0, 300], radius: 5, tie }], 0.1);
  assert.notEqual(far()[0], far()[1]);
  assert.equal(far("a")[0], far("a")[1]);
});

test("a build's weight is measured where its parts are", () => {
  const [base, mary] = ["packs/base-parts/pack.json", "store-packs/hail-mary/pack.json"].map((p) => JSON.parse(text(p)));
  const parts = JSON.parse(text("store-packs/starship-parts/pack.json"));
  const palette = stackPalette(base.provides.other.palette, [parts, mary]);
  const d = mary.provides.other.designs.find((x: { id: string }) => x.id === "fan.hail-mary.hail-mary");
  const m = spaceModel(d.made.build as BuildRecipe, palette, { surfaces: {} } as never)!;
  const door = usualPlace(dockPlaces(m));
  const even = Object.fromEntries(m.placed.map((q) => [q.key, { kg: 1000 }]));
  const e = lineEnd(m, { mass_from: even, held_kg: {} } as never, door.at, door.facing);
  assert.equal(e.mass_kg, 1000 * m.placed.length);
  assert.ok(len(e.mass_at_m) < m.radius_m && e.gyration_m > 0 && e.gyration_m < m.radius_m);
  // Her crew rooms are told, so what is felt is told where they live and not at her middle.
  assert.equal(e.rooms_m?.length, m.placed.filter((q) => q.part.kind === "habitat").length);
  assert.ok(e.rooms_m!.length > 0 && e.rooms_m!.every((r) => len(r) < m.radius_m));
  // All of it in one part: the weight is there.
  const one = m.placed[0]!.key;
  const f = lineEnd(m, { mass_from: { ...even, [one]: { kg: 1e12 } }, held_kg: {} } as never, door.at, door.facing);
  assert.ok(len(less(f.mass_at_m, e.mass_at_m)) > 1, "a heavy part moves it");
});
