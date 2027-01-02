// One ship held by another (AT1): doors meet face to face, hulls never pass through each other, and what is drawn is
// where the kernel lets it go from.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stackPalette } from "../../ui-contract/src/index.ts";
import { berthOf, dockPlaces, meetingWay, steadiestWay, usualBerth, usualPlace } from "../src/berth.ts";
import { drawnShares, hangingHeading, hangs, spaceModel, type SpaceModel } from "../src/space-built.ts";
import { berthed, headed, headingId, HEADINGS, stood, type Berth, type Triad, type V3 } from "../src/space-stand.ts";
import type { BuildRecipe } from "../src/ship-build.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const [base, ...packs] = ["packs/base-parts/pack.json", "store-packs/starship-parts/pack.json", "store-packs/mothership-ships/pack.json", "store-packs/hail-mary/pack.json"].map(read);
const palette = stackPalette(base.provides.other.palette, packs);
const model = (id: string): SpaceModel => {
  const d = [base, ...packs].flatMap((p) => p.provides.other.designs ?? []).find((x: { id: string }) => x.id === id);
  return spaceModel(d.made.build as BuildRecipe, palette, { surfaces: {} } as never)!;
};
const near = (a: readonly number[], b: readonly number[], e = 1e-6) => assert.ok(a.every((x, i) => Math.abs(x - b[i]!) <= e), `${a} is not ${b}`);
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const carrier = model("fan.mothership-ships.metamorphosis");
const drop = model("sse.starship-parts.dunlin");
const [blip, mary] = [model("fan.hail-mary.blip-a"), model("fan.hail-mary.hail-mary")];

/** Where a place on the held build is, from the carrier's stern. */
const placeIn = (b: Berth, held: SpaceModel, on: SpaceModel, p: V3): V3 => {
  const s = berthed({ r_m: on.centre_m, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }, b);
  const q = p.map((x, i) => x - held.centre_m[i]!) as V3;
  return [0, 1, 2].map((i) => s.r_m[i]! + s.axes[0][i]! * q[0] + s.axes[1][i]! * q[1] + s.axes[2][i]! * q[2]) as V3;
};

test("two doors meet, centre to centre and face to face", () => {
  const [at, by] = [dockPlaces(blip).find((p) => p.door_m)!, dockPlaces(mary).find((p) => p.door_m)!];
  assert.ok(at && by, "both of the film's ships have a door");
  const { berth, gap_m } = berthOf(blip, at, mary, by);
  near(berth.out, at.facing);
  const door = placeIn(berth, mary, blip, by.at);
  near(door, at.at.map((x, i) => x + at.facing[i]! * gap_m), 1e-6);
  const s = berthed({ r_m: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }, berth);
  const faces = [0, 1, 2].map((i) => s.axes[0][i]! * by.facing[0] + s.axes[1][i]! * by.facing[1] + s.axes[2][i]! * by.facing[2]) as V3;
  near([dot(faces, at.facing)], [-1]);
});

test("the drop ship rides on its carrier's airlock by the docking port on its back, turned so that the two doors meet", () => {
  const at = usualPlace(dockPlaces(carrier));
  const by = usualPlace(dockPlaces(drop));
  assert.match(at.label, /airlock, on top/i);
  assert.deepEqual([by.id.startsWith("dock-top"), by.door_m! > 0], [true, true], "it is held by the docking port on its own roof");
  // Nose forward its stern would lie on the carrier's round hull and hold the two doors four metres apart; nose to tail they meet.
  assert.ok(berthOf(carrier, at, drop, by).gap_m > 1);
  assert.equal(meetingWay(carrier, at, drop, by), 180);
  const { berth, gap_m } = berthOf(carrier, at, drop, by, 180);
  assert.equal(gap_m, 0);
  near(berth.x, [-1, 0, 0]);
  near(berth.y, [0, 1, 0]);
  near(placeIn(berth, drop, carrier, by.at), at.at);
  const mid = placeIn(berth, drop, carrier, drop.centre_m);
  assert.ok(mid[2] > at.at[2] && mid[2] < carrier.centre_m[2] + carrier.across_m[2] / 2 + drop.across_m[2], `${mid[2]}`);
  assert.deepEqual(usualBerth(carrier, drop), berth);
  const elegant = model("sse.starship-parts.avocet");
  const own = usualPlace(dockPlaces(elegant));
  assert.equal(berthOf(carrier, at, elegant, own, meetingWay(carrier, at, elegant, own)).gap_m, 0, "and so does the Avocet");
});

test("hulls with no door just touch, and at every place one is held no further off than its size needs", () => {
  // Back to back with its own twin, the two highest points meet: their middles are one whole height apart.
  const back = dockPlaces(drop).find((p) => p.id === "top")!;
  near(berthOf(drop, back, drop, back).berth.at_m, [0, 0, drop.across_m[2]], 0.02);
  for (const at of dockPlaces(carrier))
    for (const by of dockPlaces(drop)) {
      const { berth } = berthOf(carrier, at, drop, by);
      const t: Triad = [berth.x, berth.y, [berth.x[1] * berth.y[2] - berth.x[2] * berth.y[1], berth.x[2] * berth.y[0] - berth.x[0] * berth.y[2], berth.x[0] * berth.y[1] - berth.x[1] * berth.y[0]]];
      near([dot(t[0], t[1]), dot(t[0], t[0]), dot(t[2], t[2])], [0, 1, 1]);
      // Two boxes that do not meet cannot touch; it is held no further off than its box needs.
      const reach = (m: SpaceModel, along: V3) => (Math.abs(along[0]) * m.across_m[0] + Math.abs(along[1]) * m.across_m[1] + Math.abs(along[2]) * m.across_m[2]) / 2;
      const own = t.map((a) => dot(a, berth.out)) as V3;
      const off = dot(berth.at_m, berth.out);
      assert.ok(off > 0 && off <= reach(carrier, berth.out) + reach(drop, own) + 1e-3, `${at.id} ${by.id}: ${off}`);
    }
});

test("headings turn as the kernel's do, and hanging is one of them", () => {
  const [r, v]: V3[] = [[3e6, 5e6, 1e6], [-6e3, 3e3, 2e3]];
  const across: V3 = [90, 22, 14];
  headed(hangingHeading(across), r!, v!, [1, 0, 0])!.forEach((a, i) => near(a, hangs(across, r!, v!)[i]!, 1e-9));
  // Nose along the flight, top away from the world: the third axis is straight out.
  const flight = HEADINGS.find((h) => h.id === "flight")!.heading;
  const axes = headed(flight, [7e6, 0, 0], [0, 7e3, 0], [0, 0, 1])!;
  near(axes[0], [0, 1, 0]);
  near(axes[2], [1, 0, 0]);
  assert.equal(headingId(flight), "flight");
  assert.equal(headingId({ of: "sky", x: [1, 0, 0], y: [0, 1, 0] }), null);
});

test("a held craft is where the kernel lets it go from (crates/sse-trigger/src/stand.rs has the same case)", () => {
  const own: Berth = { at_m: [10, 0, 5], x: [0, 0, -2], y: [0, 1, 0], out: [0, 0, 3] };
  const mid: Berth = { at_m: [0, 7, 0], x: [0, 1, 0], y: [-1, 0, 0], out: [0, 1, 0] };
  // In orbit where the frame is the drawing's own.
  const nearby = { r_m: [100, 0, 0] as V3, v_m_s: [0, 1, 0] as V3 };
  const at = (id: string, more: object) => ({ id, near: nearby, sun: [1, 0, 0] as V3, ...more });
  const by = stood([at("c", { held: { on: "b", berth: own } }), at("b", { held: { on: "a", berth: mid } }), at("a", { heading: { of: "orbit", x: [0, 1, 0], y: [0, 0, 1] } })], () => assert.fail("none hangs"), () => null);
  near(by.get("c")!.r_m, [105, 0, 17]);
  near(by.get("c")!.axes[0], [-1, 0, 0]);
  near(by.get("c")!.axes[1], [0, -1, 0]);
});

test("ships that touch are drawn at one share, and those apart behind one another", () => {
  const n = 1e-3;
  const [a, b, c] = drawnShares([{ rel: [1, 0, 0], radius: 0.2 }, { rel: [1.3, 0, 0], radius: 0.2 }, { rel: [5, 0, 0], radius: 0.1 }], n) as number[];
  assert.equal(a, b);
  assert.ok(a! * (1 - 0.2) > n);
  assert.ok(c! * 4.9 >= b! * 1.5 - 1e-12, "the far one starts where the near ones end");
});

test("beside a carrier that turns, one is held the way round that puts its middle on the axle", () => {
  // One door well ahead of a middle, the other as far behind: only half round do the two middles line up.
  const door = (m: SpaceModel, along: number, y: 1 | -1) => ({ id: "d", label: "d", at: [m.centre_m[0] + along, m.centre_m[1], m.centre_m[2]] as V3, facing: [0, y, 0] as V3, door_m: 1, place: "outside" as const });
  const [at, by] = [door(mary, 40, 1), door(blip, -40, -1)];
  assert.equal(steadiestWay(mary, at, blip, by, [0, 1, 0]), 180);
  const { at_m } = berthOf(mary, at, blip, by, 180).berth;
  assert.ok(Math.hypot(at_m[0], at_m[2]) < 1e-6 && at_m[1] > 0, `${at_m} is on the line it turns about`);
  assert.ok(Math.hypot(...[0, 2].map((i) => berthOf(mary, at, blip, by).berth.at_m[i]!)) > 79, "as it comes it is eighty metres off it");
  // A berth that faces across the turn has nothing to gain from it.
  assert.equal(steadiestWay(mary, at, blip, by, [0, 0, 1]), 0);
});
