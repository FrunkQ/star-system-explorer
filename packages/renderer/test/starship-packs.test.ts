// The starship parts pack and the ships built from it (the Mothership fan pack): every ship lays out whole, with nothing
// left out, sticking out of its bay or refusing its size, and is as long as the book says; a radiator vane narrows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Box3, Matrix4, Vector3, type BufferAttribute } from "three";
import { buildSize, partToBuild, placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { partShapes } from "../src/builder-shapes.ts";
import { bellyShip } from "../src/belly-lander.ts";
import { dockPlaces, skinOf } from "../src/berth.ts";
import { nozzlesAft } from "../src/drive-light.ts";
import { shipPose, type ShipPose } from "../src/ship-states.ts";
import { solidPieces } from "../src/solid-pieces.ts";
import { spaceModel } from "../src/space-built.ts";
import type { PartsPalette, ShipState } from "../../ui-contract/src/index.ts";

const other = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}/pack.json`, import.meta.url), "utf8")).provides.other;
const base = other("packs/base-parts").palette as PartsPalette;
const PALETTE: PartsPalette = { ...base, parts: [...base.parts, ...other("store-packs/starship-parts").palette.parts] };
const DESIGNS = other("store-packs/mothership-ships").designs as { id: string; made: { build: BuildRecipe } }[];

/** Overall lengths in metres, from the Shipbreaker's Toolkit; the fighter's with its sail out. */
const LONG: Record<string, number> = {
  "aava-s5": 99, "sato-gs-grail-vi": 90, metamorphosis: 90, "valecore-t9lc-platypus": 119, "arma-type-19": 130, "sebaco-ras-62": 140, "gauss-fac-grendel": 135,
  "bas-lehman-contessa": 160, "tannhauser-hosho": 260, "northstar-paragon": 260, "boarding-skiff": 15.5, fighter: 127, "utility-pod": 5.5,
  "escape-pod": 3.5, "heavy-drop-pod": 6.5, "coffin-lander": 5.5, "comoco-sawtooth": 8,
};

test("every ship of the fan pack lays out whole, at the book's length", () => {
  assert.equal(DESIGNS.length, Object.keys(LONG).length);
  for (const d of DESIGNS) {
    const { placed, notes } = placeBuild(d.made.build, PALETTE);
    assert.deepEqual(notes, [], d.id);
    assert.equal(placed.length, d.made.build.parts.length, d.id);
    const want = LONG[d.id.split(".").pop()!]!;
    const long = buildSize(placed).length_m;
    assert.ok(Math.abs(long - want) <= Math.max(0.35, 0.02 * want), `${d.id}: ${long} m, the book says ${want}`);
  }
});

test("a drop ship's tiles lie flat under it, in the Kittiwake and in its little sister", () => {
  const builds = [other("packs/base-parts").designs.find((d: { id: string }) => d.id === "kittiwake"), other("store-packs/starship-parts").designs[0]];
  for (const d of builds) {
    const { placed, notes } = placeBuild(d.made.build, PALETTE);
    assert.deepEqual(notes, [], d.id);
    const tiles = placed.filter((q) => q.part.kind === "shield");
    assert.equal(tiles.length, 5, d.id);
    for (const q of tiles) {
      const box = new Box3();
      for (const p of partShapes(q, 16)) box.union(new Box3().setFromBufferAttribute(p.geometry.attributes.position as BufferAttribute));
      const size = box.getSize(new Vector3());
      assert.ok(size.y > 2 * size.z, `${d.id} ${q.key}: ${size.y} m across, ${size.z} m high`);
    }
  }
  assert.ok(Math.abs(buildSize(placeBuild(builds[1].made.build, PALETTE).placed).length_m - 17) < 0.35);
});

test("a radiator that gives a taper narrows to its tip", () => {
  const widthAt = (part: string, from: number, to: number) => {
    const [q] = placeBuild({ format: "sse.build/1", name: "one", parts: [{ key: "a", part }] }, PALETTE).placed;
    let [lo, hi] = [Infinity, -Infinity];
    const span = q!.part.shape.span_m!;
    for (const p of partShapes(q!, 16)) {
      const pos = p.geometry.attributes.position!;
      for (let i = 0; i < pos.count; i++) {
        const out = Math.hypot(pos.getY(i), pos.getZ(i)) / span;
        if (out >= from && out <= to) (lo = Math.min(lo, pos.getX(i))), (hi = Math.max(hi, pos.getX(i)));
      }
    }
    return hi - lo;
  };
  assert.ok(Math.abs(widthAt("radiator-vane", 0.9, 1.1) / widthAt("radiator-vane", 0, 0.1) - 0.4) < 0.01);
  assert.ok(Math.abs(widthAt("radiator-panel", 0.9, 1.1) / widthAt("radiator-panel", 0, 0.1) - 1) < 0.01);
});

/** The drop ships: the app's own, and the one built at its smaller size. */
const DROP_SHIPS = [other("packs/base-parts").designs.find((d: { id: string }) => d.id === "kittiwake"), ...other("store-packs/starship-parts").designs] as { id: string; states: ShipState[]; made: { build: BuildRecipe } }[];

test("a drop ship's engines are held: each pod turns in its arm's knuckle, folded back, down, leaning and all the way between", () => {
  assert.equal(DROP_SHIPS.length, 3);
  for (const d of DROP_SHIPS) {
    const { placed } = placeBuild(d.made.build, PALETTE);
    const entry = d.states.find((s) => s.id === "entry")!;
    const boxes = (key: string) => solidPieces({ key, shape: placed.find((q) => q.key === key)!.part.shape, x0: placed.find((q) => q.key === key)!.x0, y: placed.find((q) => q.key === key)!.y, z: placed.find((q) => q.key === key)!.z }, "drive", key);
    for (const q of placed.filter((x) => x.part.kind === "engine")) {
      // The Avocet's wings are what hold its pods.
      const arm = (placed.some((x) => x.key === "wings") ? boxes("wings") : boxes(q.key.includes("aft") ? "arms-aft" : "arms-fore")).filter((p) => Math.sign(p.prism!.foot[0]![0]) === Math.sign(q.y));
      for (const to of d.states) for (const k of [0, 0.25, 0.5, 0.75, 1]) {
        const back = (shipPose(placed, entry, to, k).moved.get(q.key) ?? new Matrix4()).clone().invert();
        // The knuckle's own points that lie inside the pod, where the pod now is.
        const pod = boxes(q.key).map((p) => ({ p, lo: [p.x0, Math.min(...p.prism!.foot.map((c) => c[0])) + q.y, Math.min(...p.prism!.foot.map((c) => c[1])) + q.z], hi: [p.x1, Math.max(...p.prism!.foot.map((c) => c[0])) + q.y, Math.max(...p.prism!.foot.map((c) => c[1])) + q.z] }));
        const held = arm.flatMap((p) => p.prism!.foot.map((c) => new Vector3(p.x0, c[0], c[1]).applyMatrix4(back))).filter((v) => pod.some(({ lo, hi }) => v.toArray().every((x, i) => x >= lo[i]! && x <= hi[i]!)));
        assert.ok(held.length > 0, `${d.id} ${q.key} hangs loose ${k} of the way to ${to.id}`);
      }
    }
  }
});

test("a drop ship has a docking port on its back and one underneath, which draws in behind the tiles for the air", () => {
  for (const d of DROP_SHIPS) {
    const model = (state: string) => spaceModel(d.made.build, PALETTE, { surfaces: {} } as never, [], { state: d.states.find((s) => s.id === state)! } as never)!;
    const doors = dockPlaces(model("space")).filter((p) => p.door_m);
    assert.deepEqual(doors.map((p) => p.facing.map((x) => Math.round(x) + 0)), [[0, 0, 1], [0, 0, -1]], d.id);
    const skin = skinOf(model("space")).tri;
    const over = (sign: number) => Math.max(...Array.from({ length: skin.length / 3 }, (_, i) => i).filter((i) => Math.abs(skin[3 * i]! - doors[0]!.at[0]) < 1.5 && Math.abs(skin[3 * i + 1]!) < 1).map((i) => sign * skin[3 * i + 2]!));
    for (const [p, sign] of [[doors[0]!, 1], [doors[1]!, -1]] as const) assert.ok(Math.abs(over(sign) - sign * p.at[2]) < 0.12, `${d.id}: a port stands clear of the hull round it`);
    const tiles = (s: string) => dockPlaces(model(s)).find((p) => p.door_m && p.facing[2] < -0.5)!.at[2];
    assert.ok(tiles("entry") - tiles("space") > 0.5, `${d.id}: it draws in`);
  }
});

test("in space a drop ship's four engines push it straight on: what leans cancels, and no flame meets the engine behind", () => {
  for (const d of DROP_SHIPS) {
    const { placed } = placeBuild(d.made.build, PALETTE);
    const space = d.states[0]!;
    assert.equal(space.id, "space", "a craft never put in a state is in its first");
    const { moved } = shipPose(placed, space, space, 1);
    const pods = placed.filter((q) => q.part.kind === "engine").map((q) => {
      const { length_m: L, radius_m: R } = q.part.shape;
      const m = moved.get(q.key) ?? new Matrix4();
      const at = (x: number) => new Vector3(q.x0 + x, q.y, q.z).applyMatrix4(m);
      return { key: q.key, mouth: at(0), nose: at(L), push: at(L).sub(at(0)).normalize(), R };
    });
    assert.equal(pods.length, 4);
    assert.equal(nozzlesAft(placed, { moved } as ShipPose).length, 4, "all four are lit");
    const sum = pods.reduce((a, p) => a.add(p.push), new Vector3());
    const turn = pods.reduce((a, p) => a.add(p.mouth.clone().cross(p.push)), new Vector3());
    assert.ok(Math.hypot(sum.y, sum.z) < 1e-9 && turn.length() < 1e-9, `${d.id}: ${sum.toArray()} ${turn.toArray()}`);
    assert.ok(sum.x > 0.93 * 4, `${d.id} keeps most of its push: ${sum.x / 4}`);
    for (const fore of pods.filter((p) => p.key.includes("fore"))) {
      const aft = pods.find((p) => p.key === fore.key.replace("fore", "aft"))!;
      // The flame's own width and five degrees more, past every point of the engine behind, its case and all.
      for (const k of [0, 0.25, 0.5, 0.75, 1]) {
        const p = aft.mouth.clone().lerp(aft.nose, k);
        const along = fore.mouth.clone().sub(p).dot(fore.push);
        const off = fore.mouth.clone().addScaledVector(fore.push, -along).distanceTo(p);
        assert.ok(off > 0.85 * fore.R + along * Math.tan((5 * Math.PI) / 180) + aft.R, `${d.id} ${fore.key}: ${off.toFixed(2)} m`);
      }
    }
  }
});

test("what is fixed to a drop ship's frame is in its hold's weight, not weighed again as a shell of its own", () => {
  const known = [...other("packs/base-parts").palette.parts, ...other("store-packs/starship-parts").palette.parts] as { id: string; figures: { mass_t?: { v: number } } }[];
  for (const d of DROP_SHIPS) {
    const parts = d.made.build.parts as { key: string; part: string; mass_in?: string }[];
    const hold = parts.find((q) => q.key === "hold")!;
    assert.ok(known.find((q) => q.id === hold.part)!.figures.mass_t!.v > 0, `${d.id}: the hold says what it weighs`);
    const fixed = parts.filter((q) => /^(armour-plates|armour-works|engine-arms|docking-port)/.test(q.part));
    assert.equal(fixed.length, d.id.endsWith("avocet") ? 2 : 6, d.id);
    for (const q of fixed) assert.equal(q.mass_in, "hold", `${d.id}: ${q.key}`);
  }
});

test("a drop ship stands on the legs its engines carry, a shoe each side of every nozzle and none through its belly", () => {
  for (const d of DROP_SHIPS) {
    const { placed } = placeBuild(d.made.build, PALETTE);
    const legs = placed.filter((q) => q.part.kind === "legs");
    assert.deepEqual(legs.map((q) => q.built.on), placed.filter((q) => q.part.kind === "engine").map((q) => q.key));
    const s = bellyShip(d.made.build, d.states, PALETTE)!;
    const floor = s.landed.bounds[0][2];
    const on = new Map<string, [number, number][]>();
    for (const m of s.landed.moves) for (let i = m.from; i < m.to; i++) if (s.landed.positions[3 * i + 2]! < floor + 1e-3) on.set(m.key, [...(on.get(m.key) ?? []), [s.landed.positions[3 * i]!, s.landed.positions[3 * i + 1]!]]);
    assert.deepEqual([...on.keys()].sort(), legs.map((q) => q.key).sort(), "only the legs touch the ground");
    for (const q of legs) {
      const jet = s.jets[placed.filter((x) => x.part.kind === "engine").findIndex((x) => x.key === q.built.on)]!;
      const shoes = on.get(q.key)!.map(([x, y]) => [x - jet.at[0], y - jet.at[1]] as const);
      assert.ok(shoes.every(([x, y]) => Math.hypot(x, y) > jet.r_m) && shoes.some(([, y]) => y > 0) && shoes.some(([, y]) => y < 0), `${q.key}: the flame goes out between its shoes`);
    }
  }
});

test("the drop ship's belly port stands out in space and is behind its tiles in the air and on the ground", () => {
  const d = other("store-packs/starship-parts").designs.find((q: { id: string }) => q.id === "sse.starship-parts.dunlin") as { made: { build: BuildRecipe }; states: ShipState[] };
  const { placed } = placeBuild(d.made.build, PALETTE);
  const reach = (key: string, state: string) => {
    const s = d.states.find((q) => q.id === state)!;
    const { moved } = shipPose(placed, s, s, 1);
    const q = placed.find((p) => p.key === key)!;
    return Math.min(...[0, q.part.shape.length_m].map((x) => new Vector3(...partToBuild(q, [x, 0, 0])).applyMatrix4(moved.get(key) ?? new Matrix4()).z));
  };
  // The tiles' own face under the cabin: the hull's floor and a quarter of a metre of tile at the Kittiwake's size.
  const tiles = -2.75 * (17 / 37);
  assert.ok(reach("dock-belly", "space") < tiles - 0.4, `${reach("dock-belly", "space")} against ${tiles}`);
  for (const s of ["entry", "landed", "unloading"]) assert.ok(reach("dock-belly", s) > tiles + 0.1, `${s}: ${reach("dock-belly", s)} against ${tiles}`);
});

test("a rounded skin keeps its edges: a wing's top faces up right to its edge, and a round hull has none", () => {
  const ring = (n: number, r: number) => Array.from({ length: n }, (_, i): [number, number] => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)]);
  const ways = (corners: [number, number][]) => solidPieces({ key: "w", shape: { length_m: 4, radius_m: 1, solids: [{ smooth: true, stations: [0, 1].map((at) => ({ at, corners })) }] } as never, x0: 0, y: 0, z: 0 }, "hull" as never, "w")[0]!.prism!.skin!.foot;
  const wing = ways([[-1, -0.1], [1, -0.1], [1, 0.1], [-1, 0.1]]);
  assert.deepEqual([wing.from[2]!.map((v) => +v.toFixed(6) + 0), wing.to[3]!.map((v) => +v.toFixed(6) + 0)], [[0, 0, 1], [0, 0, 1]]);
  const hull = ways(ring(20, 1));
  assert.deepEqual(hull.from, hull.to);
});
