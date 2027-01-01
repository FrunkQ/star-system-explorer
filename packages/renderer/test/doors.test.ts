// Doors a craft can go through: the opening is really open, the leaves close it and clear it, and what fits is told from
// the two builds' own sizes.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stackPalette, type Part } from "../../ui-contract/src/index.ts";
import { Vector3 } from "three";
import { inBay, litBays } from "../src/bay-light.ts";
import { dockPlaces, skinOf, usualPlace } from "../src/berth.ts";
import { doorAsBuilt, doorLimits, doorStates, leafOf, takesDoor, usualDoor, withoutDoors, type BuiltDoor, type DoorSide } from "../src/doors.ts";
import { movingHits } from "../src/moving-hits.ts";
import { doorPlaces, insideOf, insidePort } from "../src/inside.ts";
import { placeBuild, type BuildRecipe, type BuiltPart } from "../src/ship-build.ts";
import { spaceModel, type SpaceModel } from "../src/space-built.ts";
import type { V3 } from "../src/space-stand.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const [base, ...packs] = ["packs/base-parts/pack.json", "store-packs/starship-parts/pack.json"].map(read);
const palette = stackPalette(base.provides.other.palette, packs);
const build = (parts: BuiltPart[]) => ({ format: "sse.build/1", parts }) as unknown as BuildRecipe;
const model = (parts: BuiltPart[], poses?: Record<string, string>): SpaceModel =>
  spaceModel(build(parts), palette, { surfaces: {} } as never, [], poses ? { state: { id: "s", name: "s", poses } as never } : null)!;
const SIDES: DoorSide[] = ["nose", "stern", "top", "underside", "starboard", "port-side"];
const HOSTS: Record<string, Partial<BuiltPart>> = { bay: {}, "pod-4m": {}, "command-block": {}, "command-module": {}, "hangar-closed": {}, "hull-section-six": {} };

/** How often a straight line through a build's skin meets it, between two points. */
function hits(m: SpaceModel, a: V3, b: V3, only?: (key: string) => boolean): number {
  const at = only ? { ...m, placed: m.placed.filter((q) => only(q.key)) } : m;
  const t = skinOf(at).tri;
  const d = b.map((x, i) => x - a[i]!) as V3;
  let n = 0;
  for (let i = 0; i < t.length; i += 9) {
    const [p, q, r] = [0, 3, 6].map((k) => [t[i + k]!, t[i + k + 1]!, t[i + k + 2]!] as V3) as [V3, V3, V3];
    const [e, f, s] = [q.map((x, k) => x - p[k]!), r.map((x, k) => x - p[k]!), a.map((x, k) => x - p[k]!)] as [V3, V3, V3];
    const x = (u: V3, v: V3): V3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const dot = (u: V3, v: V3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    const h = x(d, f);
    const det = dot(e, h);
    if (Math.abs(det) < 1e-12) continue;
    const [u, w, k] = [dot(s, h) / det, dot(d, x(s, e)) / det, dot(f, x(s, e)) / det];
    if (u >= 0 && w >= 0 && u + w <= 1 && k > 0 && k < 1) n++;
  }
  return n;
}
/** A line from the room's middle straight out through each of a few places in the opening. */
function lines(p: Part, d: BuiltDoor): [V3, V3][] {
  const { length_m: L, radius_m: R } = p.shape;
  const out: Record<DoorSide, V3> = { nose: [1, 0, 0], stern: [-1, 0, 0], top: [0, 0, 1], underside: [0, 0, -1], starboard: [0, 1, 0], "port-side": [0, -1, 0] };
  const o = out[d.side];
  const u: V3 = o[0] ? [0, 1, 0] : [1, 0, 0];
  const v: V3 = o[2] ? [0, 1, 0] : [0, 0, 1];
  const mid = d.floor ? Math.min(0.5, Math.max(0.05, 0.035 * R)) + d.long_m / 2 : L / 2;
  return [[0.013, 0.017], [0.35, 0.22], [-0.35, 0.22], [0.31, -0.2]].map(([a, b]) => {
    const from = [0, 1, 2].map((i) => (i ? 0 : mid) + u[i]! * a! * d.long_m + v[i]! * b! * d.across_m) as V3;
    return [from, from.map((x, i) => x + o[i]! * (o[0] ? L : 3 * R)) as V3];
  });
}

test("open, the way in is clear on every side and with every kind of leaf; shut, it is closed; and a state moves it", () => {
  for (const [part, floor] of Object.keys(HOSTS).flatMap((h) => [[h, false], [h, true]] as [string, boolean][])) {
    const p = palette.parts.find((x) => x.id === part)!;
    assert.ok(takesDoor(p), part);
    for (const side of floor ? SIDES.slice(2) : SIDES)
      for (const opens of ["leaves", "slide", "ramp", "up"] as const) {
        const door = doorAsBuilt(p, { ...usualDoor(p, side), opens, ...(floor ? { floor: "stern" as const } : {}) });
        const say = `${part} ${side} ${opens}${floor ? " standing" : ""}`;
        const [open, shut] = [false, true].map((s) => model([{ key: "a", part, door, ...(s ? { shut: true } : {}) }]));
        const [closed, opened] = [model([{ key: "a", part, door }], { a: "shut" }), model([{ key: "a", part, door, shut: true }], { a: "open" })];
        const x0 = open!.placed.find((q) => q.key === "a")!.x0;
        for (const [a, b] of lines(p, door)) {
          const [f, t] = [a, b].map((c) => [c[0] + x0, c[1], c[2]] as V3) as [V3, V3];
          const s0 = shut!.placed.find((q) => q.key === "a")!.x0 - x0;
          const [g, u] = [f, t].map((c) => [c[0] + s0, c[1], c[2]] as V3) as [V3, V3];
          // A ramp lies out level with the way in, so only the wall itself is asked of it there.
          assert.equal(hits(open!, f, t), 0, `${say}: open`);
          assert.ok(hits(shut!, g, u) > 0, `${say}: shut`);
          assert.ok(hits(closed, f, t) > 0, `${say}: shut by its state`);
          assert.equal(hits(opened, g, u), 0, `${say}: opened by its state`);
        }
      }
  }
});

test("its pieces are convex and wound one way, and a door asked for bigger than the wall is made to fit", () => {
  for (const part of Object.keys(HOSTS))
    for (const side of SIDES) {
      const p = palette.parts.find((x) => x.id === part)!;
      const door: BuiltDoor = { side, long_m: 900, across_m: 900, opens: "leaves" };
      const most = doorLimits(p, side);
      assert.deepEqual([doorAsBuilt(p, door).long_m, doorAsBuilt(p, door).across_m], [most.long_m, most.across_m]);
      for (const q of placeBuild(build([{ key: "a", part, door }]), palette).placed)
        for (const s of q.part.shape.solids!)
          for (const { corners: c } of s.stations)
            c.forEach((a, i) => {
              const [b, d] = [c[(i + 1) % c.length]!, c[(i + 2) % c.length]!];
              const turn = (b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]);
              assert.ok(turn > -1e-7, `${part} ${side} ${q.key}: ${turn}`);
            });
    }
});

test("a part with no door is laid out just as it was, and the leaves are nobody's parts", () => {
  const plain = placeBuild(build([{ key: "a", part: "bay" }]), palette).placed;
  assert.deepEqual(plain.map((q) => [q.key, q.whole, q.part.shape.solids]), [["a", undefined, undefined]]);
  const r = build([{ key: "a", part: "bay", door: usualDoor(palette.parts.find((x) => x.id === "bay")!, "top") }]);
  assert.deepEqual(placeBuild(r, palette).placed.map((q) => leafOf(q.key)), [null, "a", "a"]);
  assert.equal(r.parts.length, 1);
});

const bay = (side: DoorSide, long_m: number, across_m: number, radius_m = 6, length_m = 20): SpaceModel => model([{ key: "h", part: "bay", radius_m, length_m, door: { side, long_m, across_m, opens: "leaves" } }]);
const small = model([{ key: "a", part: "pod-2m" }]);

test("a craft goes in where its own size fits the opening and the room, and all of it is then inside", () => {
  for (const side of SIDES) {
    const on = bay(side, side === "nose" || side === "stern" ? 6 : 12, 6);
    const [at] = doorPlaces(on);
    assert.ok(at && !at.shut);
    const got = insideOf(on, at, small);
    assert.equal(got.fits, "in", side);
    assert.equal(got.out_m, 0);
    const z = [got.berth.x[1] * got.berth.y[2] - got.berth.x[2] * got.berth.y[1], got.berth.x[2] * got.berth.y[0] - got.berth.x[0] * got.berth.y[2], got.berth.x[0] * got.berth.y[1] - got.berth.x[1] * got.berth.y[0]];
    const t = skinOf(small).tri;
    for (let i = 0; i < t.length; i += 3) {
      const r = [0, 1, 2].map((k) => t[i + k]! - small.centre_m[k]!);
      const p = [0, 1, 2].map((k) => on.centre_m[k]! + got.berth.at_m[k]! + got.berth.x[k]! * r[0]! + got.berth.y[k]! * r[1]! + z[k]! * r[2]!);
      const x0 = on.placed.find((q) => q.key === "h")!.x0;
      assert.ok(Math.hypot(p[1]!, p[2]!) < 6 && p[0]! > x0 && p[0]! < x0 + 20, `${side}: ${p}`);
    }
  }
});

test("in a building, which stands on its end, it stands on the floor, upright", () => {
  const on = model([{ key: "h", part: "bay-square", length_m: 6, radius_m: 5, door: { side: "starboard", long_m: 4, across_m: 6, opens: "ramp", floor: "stern" } }]);
  const got = insideOf(on, doorPlaces(on)[0]!, small);
  assert.equal(got.fits, "in");
  // Its nose to the door, its own up the building's.
  assert.deepEqual([got.berth.x, got.berth.out], [[0, 1, 0], [0, 1, 0]]);
  assert.deepEqual(got.berth.y.map((v) => v + 0), [0, 0, 1]);
  const wall = 0.035 * 5;
  const low = on.placed.find((q) => q.key === "h")!.x0 + wall;
  assert.ok(Math.abs(on.centre_m[0] + got.berth.at_m[0] - small.across_m[2] / 2 - low) < 1e-6);
});

test("too deep stands out of the door by what is left over; too big for the door says what it wants", () => {
  const long = model([{ key: "a", part: "bay", radius_m: 1, length_m: 30 }]);
  const on = bay("nose", 6, 6);
  const out = insideOf(on, doorPlaces(on)[0]!, long);
  assert.equal(out.fits, "part");
  // 30 m long in a room of 20 m less one end wall (0.21 m) and what is left clear of it.
  assert.ok(Math.abs(out.out_m - (30 - 20 + 0.21 + 0.05)) < 1e-6, `${out.out_m}`);
  const narrow = bay("nose", 1.5, 6);
  const no = insideOf(narrow, doorPlaces(narrow)[0]!, small);
  assert.equal(no.fits, "no");
  assert.ok(no.wants_m[0] > 1.5 && no.wants_m[0] < 2.2, `${no.wants_m}`);
  // The same craft goes in once the door is wide enough for it: nothing else was changed.
  const wider = bay("nose", no.wants_m[0] + 0.01, 6);
  assert.notEqual(insideOf(wider, doorPlaces(wider)[0]!, small).fits, "no");
});

test("a room takes more until it is full, each clear of the others, and each at a name of its own", () => {
  const on = bay("top", 14, 6);
  const [at] = doorPlaces(on);
  const within: { model: SpaceModel; berth: ReturnType<typeof insideOf>["berth"] }[] = [];
  const ids: string[] = [];
  for (let i = 0; i < 40; i++) {
    const got = insideOf(on, at!, small, within);
    if (got.full || got.fits !== "in") break;
    for (const w of within) assert.ok(Math.hypot(...w.berth.at_m.map((x, k) => x - got.berth.at_m[k]!)) > 1.9);
    ids.push(insidePort(at!, (id) => ids.includes(id)));
    within.push({ model: small, berth: got.berth });
  }
  assert.ok(ids.length >= 3 && ids.length < 40, `${ids.length}`);
  assert.equal(new Set(ids).size, ids.length);
  assert.match(ids[0]!, /^h-door-1$/);
});

test("a door says whether it stands shut, and docking at the ports and sides is as it was", () => {
  const door: BuiltDoor = { side: "top", long_m: 6, across_m: 3, opens: "leaves" };
  assert.equal(doorPlaces(model([{ key: "a", part: "bay", door, shut: true }]))[0]!.shut, true);
  assert.equal(doorPlaces(model([{ key: "a", part: "bay", door, shut: true }], { a: "open" }))[0]!.shut, false);
  assert.equal(doorPlaces(model([{ key: "a", part: "bay", door }], { a: "shut" }))[0]!.shut, true);
  const on = bay("top", 12, 6);
  assert.ok(dockPlaces(on).every((p) => p.place !== "inside"));
  assert.equal(usualPlace(dockPlaces(on)).id, "top");
});

test("a first door gives a ship its two states, a second joins them, and they go with the last", () => {
  const one = doorStates([], ["a"], null);
  assert.deepEqual(one.states.map((s) => [s.id, s.poses, s.to]), [["doors-open", { a: "open" }, [{ state: "doors-shut", s: 60 }]], ["doors-shut", { a: "shut" }, [{ state: "doors-open", s: 60 }]]]);
  const two = doorStates(one.states, ["b"], "doors-shut").states;
  assert.deepEqual(two.map((s) => s.poses), [{ a: "open", b: "open" }, { a: "shut", b: "shut" }]);
  assert.deepEqual(withoutDoors(two, ["b"], true).map((s) => s.poses), [{ a: "open" }, { a: "shut" }]);
  assert.deepEqual(withoutDoors(one.states, ["a"], false), []);
  // A ship with states of its own keeps them, with one more like the one shown.
  const own = [{ id: "burn", name: "Burn", poses: { r: "stowed" } }, { id: "coast", name: "Coast" }] as never;
  const with_ = doorStates(own, ["a"], "burn");
  assert.deepEqual(with_.states.map((s) => [s.id, s.poses]), [["burn", { r: "stowed", a: "open" }], ["coast", { a: "open" }], ["doors-shut", { r: "stowed", a: "shut" }]]);
  assert.deepEqual(withoutDoors(with_.states, ["a"], false).map((s) => [s.id, s.poses, s.to]), [["burn", { r: "stowed" }, []], ["coast", undefined, undefined]]);
});

test("no door strikes the ship as it opens or shuts", () => {
  for (const part of Object.keys(HOSTS))
    for (const side of SIDES)
      for (const opens of ["leaves", "slide", "ramp", "up"] as const) {
        const p = palette.parts.find((x) => x.id === part)!;
        const m = placeBuild(build([{ key: "a", part, door: { ...usualDoor(p, side), opens } }]), palette).placed;
        assert.deepEqual(movingHits(m, doorStates([], ["a"], null).states), [], `${part} ${side} ${opens}`);
      }
});

test("the ready examples: nothing strikes anything as their doors move, and the skiff that comes with the hangar fits it", () => {
  const { examples, designs } = base.provides.other as { examples: { id: string; build: BuildRecipe; states?: never[] }[]; designs: { id: string; made: { build: BuildRecipe } }[] };
  for (const id of ["gannet", "eider", "garage"]) {
    const e = examples.find((x) => x.id === id)!;
    const { placed, notes } = placeBuild(e.build, palette);
    assert.deepEqual([notes, movingHits(placed, e.states!)], [[], []], id);
    assert.ok(designs.some((d) => d.id === id), id);
  }
  const m = (id: string) => spaceModel(designs.find((d) => d.id === id)!.made.build, palette, { surfaces: {} } as never)!;
  const on = m("gannet");
  assert.equal(insideOf(on, doorPlaces(on)[0]!, m("dunnock")).fits, "in");
  assert.equal(insideOf(on, doorPlaces(on)[0]!, m("kittiwake")).fits, "no");
});

test("a garage's own gate is a door: shut until somebody opens it, clear when it is up, and room for a rover behind it", () => {
  const styles = [undefined, ...base.provides.other.palette.room_styles.filter((s: { masses?: unknown }) => !s.masses).map((s: { id: string }) => s.id)] as (string | undefined)[];
  for (const style of styles)
    for (const turn_deg of [0, 90, 180, 270]) {
      const room: BuiltPart = { key: "g", part: "room-garage", turn_deg, ...(style ? { style } : {}) } as BuiltPart;
      const say = `${style ?? "plain"} turned ${turn_deg}`;
      const [shut, open] = [model([room]), model([{ ...room, shut: false }])];
      const [opened, closed] = [model([room], { g: "open" }), model([{ ...room, shut: false }], { g: "shut" })];
      const [d] = doorPlaces(open);
      assert.ok(d && !d.shut && doorPlaces(shut)[0]!.shut && !doorPlaces(opened)[0]!.shut && doorPlaces(closed)[0]!.shut, say);
      // Out through the gate from the middle of the room, at a few places across it and up it.
      const o = d.facing;
      const across: V3 = [0, o[2], -o[1]];
      for (const [a, b] of [[0.013, 0.01], [0.42, 0.3], [-0.42, 0.3], [0.4, -0.35]] as const) {
        const at = (out: number): V3 => d.at.map((x, i) => x + o[i]! * out + across[i]! * a * d.clear_m[0] + (i ? 0 : b * d.clear_m[1])) as V3;
        assert.equal(hits(open, at(-4), at(8)), 0, `${say}: open`);
        assert.equal(hits(opened, at(-4), at(8)), 0, `${say}: opened by its state`);
        assert.ok(hits(shut, at(-4), at(8)) > 0 && hits(closed, at(-4), at(8)) > 0, `${say}: shut`);
      }
      assert.ok(d.clear_m[0] > 2.5 && d.clear_m[1] > 2.2, `${say}: ${d.clear_m}`);
      const buggy = base.provides.other.examples.find((e: { id: string }) => e.id === "garage").build.parts.filter((b: BuiltPart) => b.key.startsWith("buggy"));
      const root = buggy[0];
      const { on: _o, place: _p, point: _q, across: _a, sink_m: _s, flip: _f, ...own } = root;
      const rover = insideOf(open, d, model([own, ...buggy.slice(1)]));
      // A dome leans in so far that its gate is too narrow for one.
      assert.equal(rover.fits, style === "dome" ? "no" : "in", `${say}: ${rover.wants_m} by ${d.clear_m}`);
    }
  // The indoor lights find its room too.
  const [bay] = litBays(model([{ key: "g", part: "room-garage", turn_deg: 90 } as BuiltPart]).placed);
  assert.ok(bay && inBay(bay.room, new Vector3(1.5, 0, 0)) && !inBay(bay.room, new Vector3(1.5, 0, 9)));
  // None under soil, or grown and not built.
  assert.equal(doorPlaces(model([{ key: "g", part: "room-garage", cover_m: 2 } as BuiltPart])).length, 0);
});
