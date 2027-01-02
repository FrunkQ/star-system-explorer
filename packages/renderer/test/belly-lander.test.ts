// The drop ship that comes down on its belly (JD4): its hull drawn from solids, its engines astern in the air and down for
// the ground, and the way it holds itself on the way down.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_LANDERS } from "../../ui-contract/src/index.ts";
import { Box3, Vector3, type BufferAttribute, type Mesh } from "three";
import { vec4 } from "three/tsl";
import { createLander, type LanderShip } from "../src/surface-lander.ts";
import { stencil } from "../src/livery.ts";
import { Library, readLooks, bellyShip, facePlaces, placeBuild, type FaceWear, bellNow, craftLight, craftUp, flipUp, flipTurn, filmView, onCraft, shipFooting, touchdown, touchdownWords, type BellyShip, type PosedShip } from "../src/index.ts";
import { spotClear } from "../src/index.ts";

const pack = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8"));
const design = pack.provides.other.designs.find((d: { id: string }) => d.id === "kittiwake");
const ship = bellyShip(design.made.build, design.states, pack.provides.other.palette) as BellyShip;

/** How far the nearest thing drawn at a height lies out from the middle, on each side of the ship. */
const halfWidth = (s: PosedShip): number => Math.max(Math.abs(s.bounds[0][1]), Math.abs(s.bounds[1][1]));

test("it stands on its feet: they are the lowest thing on it, and its nozzles are clear of the ground", () => {
  assert.equal(ship.feet.length, 4);
  assert.equal(ship.jets.length, 4);
  const floor = ship.landed.bounds[0][2];
  for (const f of ship.feet) assert.ok(Math.abs(f[2] - floor) < 1e-6);
  for (const j of ship.jets) assert.ok(j.at[2] - floor > 0.5, `a nozzle ${(j.at[2] - floor).toFixed(2)} m up`);
  const length = ship.landed.bounds[1][0] - ship.landed.bounds[0][0];
  assert.ok(length > 34 && length < 40, `${length} m long`);
  assert.ok(halfWidth(ship.landed) < 12, "it fits on a landing pad's tile");
});

test("in the air nothing hangs below its tiles: the feet are up and the engines lie astern", () => {
  let tiles = Infinity;
  for (let i = 0; i < ship.entry.hot.length; i++) if (ship.entry.hot[i]) tiles = Math.min(tiles, ship.entry.positions[3 * i + 2]!);
  assert.ok(Number.isFinite(tiles), "it has heat shield to glow");
  assert.ok(ship.entry.bounds[0][2] > tiles - 0.05, `${(tiles - ship.entry.bounds[0][2]).toFixed(2)} m below the tiles`);
  assert.ok(ship.entry.bounds[0][2] > ship.landed.bounds[0][2] + 1);
});

test("its engines and feet swing down in one movement, from where they fly to where they stand", () => {
  const { landed, entry } = ship;
  const posed = (k: number) => {
    const at = landed.positions.slice();
    const now = ship.onTheWay(k);
    for (const m of landed.moves) {
      const by = now.get(m.key);
      if (by) for (let i = 3 * m.from; i < 3 * m.to; i += 3) new Vector3().fromArray(at, i).applyMatrix4(by).toArray(at, i);
    }
    return at;
  };
  const far = (a: Float32Array, b: Float32Array) => a.reduce((most, x, i) => Math.max(most, Math.abs(x - b[i]!)), 0);
  assert.ok(far(landed.positions, entry.positions) > 1, "they move by metres");
  assert.ok(far(posed(0), entry.positions) < 1e-3 && far(posed(1), landed.positions) < 1e-3);
  assert.ok(far(posed(0.5), entry.positions) > 0.5 && far(posed(0.5), landed.positions) > 0.5, "half way is neither");
});

test("its feet hold up its middle", () => {
  const f = shipFooting({ surfaces: {}, bounds: [[0, 0, 0], [1, 1, 1]] } as never, ship);
  assert.equal(f.feet.length, 4);
  assert.ok(f.com > 0.2 && f.com < 0.8);
  const xs = f.feet.map((p) => p[0]);
  assert.ok(Math.min(...xs) < -0.5 && Math.max(...xs) > 0.5);
});

test("fast, it leans back by its lift; slow, it stands level", () => {
  // Level flight east at 5 km/s, half as much lift as drag: the belly's own way is 27 degrees off the wind.
  const up = craftUp([5000, 0, 0], [0, 0, 1], 0.5);
  assert.ok(Math.abs(up[0] + Math.cos(Math.atan(0.5))) < 1e-6 && Math.abs(up[2] - Math.sin(Math.atan(0.5))) < 1e-6, `${up}`);
  assert.deepEqual(craftUp([5000, 0, 0], [0, 0, 1]).map((x) => Math.round(x * 1e6) + 0), [-1e6, 0, 0], "a capsule faces straight on");
  assert.ok(craftUp([0, 0, -1], [0, 0, 1], 0.5)[2] > 0.999);
});

test("its window looks out past its own nose, however it leans", () => {
  const at: [number, number, number] = [-9000, 0, 40000];
  const top = craftUp([5000, 0, -200], [0, 0, 1], 0.5);
  const eye = filmView("window", { at, height_m: 22, windscreen: onCraft(at, [1, 0, 0], top, ...ship.bow), heading: [1, 0, 0], radius_m: 6.1e6, stand: [0, 0, 2], ground: () => 0 }, 0).eye;
  const off = eye.map((x, k) => x - at[k]!);
  const up = off[0]! * top[0] + off[1]! * top[1] + off[2]! * top[2];
  assert.ok(Math.abs(up - ship.bow[1]) < 1e-6, "level with its deck");
  assert.ok(Math.sqrt(off.reduce((a, x) => a + x * x, 0) - up * up) > 19, "ahead of the hull");
});

test("hydrogen's flame is blue and far dimmer than a sooty one", () => {
  const star = { t_k: 5772, r_m: 6.957e8, d_m: 1.496e11 };
  const h = craftLight(0, 1, star, "hydrogen").flame;
  const s = craftLight(0, 1, star).flame;
  assert.ok(h[2] > h[0] && s[0] > s[2]);
  assert.ok(h[1] < 0.5 * s[1] && h[1] > 0);
});

test("its livery is drawn from the library's own materials, and its number reads the right way up", () => {
  const ships = JSON.parse(readFileSync(new URL("../../../packs/base-ships/pack.json", import.meta.url), "utf8"));
  const library = new Library(readLooks(ships.provides.other));
  assert.deepEqual(library.refused, []);
  for (const id of [design.look.plate, design.look.tiles]) assert.ok(library.material(id), id);
  const n = ship.landed.faces;
  for (const k of ["plate", "tiles", "frames", "glass"] as const) assert.ok(n[k].length && n[k].length === ship.entry.faces[k].length, k);
  const s = stencil("7");
  const row = (y: number) => [...s.data.slice(y * s.w, (y + 1) * s.w)].filter((x) => x).length;
  assert.ok(row(s.h - 12) > 2 * row(12), "a seven is wide at the top");
});

test("a craft with a flip falls on its belly and turns onto its tail as its engines light", () => {
  const deg = (v: readonly number[], w: readonly number[]) => (Math.acos(v.reduce((a, x, i) => a + x * w[i]!, 0)) * 180) / Math.PI;
  // Fast and level: its length across the wind, its nose raised to 90 less the lift's lean (atan 0.35 = 19 degrees).
  const fast = flipUp([7000, 0, 0], [0, 0, 1], [1, 0, 0], 0.35, 0);
  assert.ok(Math.abs(deg(fast, [1, 0, 0]) - 70.7) < 0.1, String(fast));
  assert.ok(fast[2] > 0);
  // Falling straight down: flat, nose the way it was going.
  const flat = flipUp([0, 0, -90], [0, 0, 1], [1, 0, 0], 0.35, 0);
  assert.ok(flat[0] > 0.999, String(flat));
  // Half way through the turn it is half way round, and then upright.
  assert.ok(Math.abs(deg(flipUp([0, 0, -90], [0, 0, 1], [1, 0, 0], 0.35, 0.5), [0, 0, 1]) - 45) < 0.1);
  assert.ok(flipUp([0, 0, -90], [0, 0, 1], [1, 0, 0], 0.35, 1)[2] > 0.999);
  assert.equal(flipTurn(100, null, 6), 0);
  assert.equal(flipTurn(100, 100, 6), 0);
  assert.equal(flipTurn(103, 100, 6), 0.5);
  assert.equal(flipTurn(106, 100, 6), 1);
});

test("only its bells are marked to glow, hotter toward the throat, and once the flame is out they only cool", () => {
  for (const s of [ship.landed, ship.entry]) {
    const lit = [...s.bells].filter((b) => b > 0);
    assert.ok(lit.length > 0 && lit.length < 0.4 * s.bells.length, `${lit.length} of ${s.bells.length}`);
    assert.ok(Math.min(...lit) > 0.8 && Math.max(...lit) > 1.2 * Math.min(...lit));
  }
  // They stand under the nacelles, at the nozzles: every marked point is near a jet's mouth.
  for (let i = 0; i < ship.landed.bells.length; i++) {
    if (!ship.landed.bells[i]) continue;
    const p = [0, 1, 2].map((k) => ship.landed.positions[3 * i + k]!);
    assert.ok(ship.jets.some((j) => Math.hypot(...p.map((x, k) => x - j.at[k]!)) < 2.6), `${p}`);
  }
  const hot = bellNow(0.87, 9, 0);
  assert.ok(hot > 1200 && hot < 1300, `${hot} K as the flame goes out`);
  const later = [4, 10, 16, 60].map((t) => bellNow(0.87, 9, t));
  assert.ok(later.every((k, i) => k < (later[i - 1] ?? hot)));
  assert.ok(later[2]! > 900 && later[2]! < 1050 && later[3]! < 800, `${later}: red for a while, dark within the minute`);
  assert.equal(bellNow(0, 9, 0), 0);
  assert.equal(bellNow(0.9, -1, 0), 0, "cold until it is lit");
});

test("the craft suggested on each kind of world is one of the app's own and can be flown down", () => {
  for (const id of Object.values(DEFAULT_LANDERS)) {
    const d = pack.provides.other.designs.find((x: { id: string }) => x.id === id);
    assert.ok(d?.lander?.engine && d.lander.belly_down, id);
    assert.ok(bellyShip(d.made.build, d.states, pack.provides.other.palette), `${id} is drawn from its own parts`);
  }
});

test("the open lander stands on four feet, its engines clear of the ground and its middle between them", () => {
  const d = pack.provides.other.designs.find((x: { id: string }) => x.id === "turnstone");
  const open = bellyShip(d.made.build, d.states, pack.provides.other.palette) as BellyShip;
  assert.equal(open.feet.length, 4);
  assert.equal(open.jets.length, 4);
  const floor = open.landed.bounds[0][2];
  for (const f of open.feet) assert.ok(Math.abs(f[2] - floor) < 1e-6);
  for (const j of open.jets) assert.ok(j.at[2] - floor > 0.5, `a nozzle ${(j.at[2] - floor).toFixed(2)} m up`);
  assert.equal(open.landed.faces.tiles.length, 0, "nothing to shield it from: it meets no air");
  const f = shipFooting({ surfaces: {}, bounds: [[0, 0, 0], [1, 1, 1]] } as never, open);
  const slope = touchdown(f, 5.35, 0, [0, 0], (x) => 0.35 * x, { tilt_share: 0.4, reach_heights: 8 });
  assert.match(touchdownWords(slope), /on its feet/);
});

test("a face on it is on each side of its nose, and on its belly while that glows (SF1)", () => {
  const faces = JSON.parse(readFileSync(new URL("../../../store-packs/ships-with-faces/pack.json", import.meta.url), "utf8")).provides.other.faces;
  const looks = JSON.parse(readFileSync(new URL("../../../packs/base-ships/pack.json", import.meta.url), "utf8")).provides.other;
  const wear = faces.wears.kittiwake as FaceWear;
  const places = facePlaces(placeBuild(design.made.build, pack.provides.other.palette).placed, wear)!;
  const l = createLander({ lit: (a: never) => vec4(a, 1), glow: (r: never) => vec4(r, 1), lamp: (r: never) => vec4(r, 1), ink: vec4(0, 0, 0, 1), wire: { ink: vec4(0, 0, 0, 1), flat: vec4(1, 1, 1, 1), lit: vec4(1, 1, 1, 1) } } as unknown as Parameters<typeof createLander>[0]);
  const flight = { up: [0, 0, 1] as [number, number, number], legs_out: false, chute_m: 0, face: [1, 0.3, 0.1] as [number, number, number], sheath: [0, 0, 0] as [number, number, number], flame: [0, 0, 0] as [number, number, number], t_s: 1 };
  const at = { at_m: [0, 0] as [number, number], ground_m: 0, heading_deg: 0, height_m: 1, lights: false, face: { wear, places }, ship: { mesh: { surfaces: {}, bounds: [[0, 0, 0], [1, 1, 1]] }, belly: ship, library: new Library(readLooks(looks)), livery: {}, albedo: {} } as unknown as LanderShip };
  l.set({ ...at, flight });
  l.place([0, 0, 0], "true");
  const sheets = l.group.children.filter((o) => (o as Mesh).geometry?.getAttribute("face")) as Mesh[];
  assert.equal(sheets.length, 3);
  const heights = sheets.map((m) => new Box3().setFromBufferAttribute(m.geometry.getAttribute("position") as BufferAttribute));
  assert.deepEqual(sheets.map((m) => m.visible), [false, false, true]);
  assert.ok(heights[0]!.min.x > 1 && heights[1]!.min.x > 1 && heights[0]!.max.y < heights[1]!.min.y && heights[2]!.min.z < heights[0]!.min.z, "one each side of its nose, one under it");
  l.set({ ...at, flight: { ...flight, face: [0, 0, 0] } });
  assert.deepEqual(sheets.map((m) => m.visible), [true, true, false]);
  l.dispose();
});

test("a kept spot is chosen again only when something came to stand on it", () => {
  const base = { x: 0, y: 0, r: 20 };
  // Clear of everything: kept, whatever came or went.
  assert.equal(spotClear([29, 0], 5, [base], 0), true);
  // A building that came after the craft was down, over its spot.
  assert.equal(spotClear([10, 0], 5, [base], 0), false);
  // The best to be had when it was chosen, with the same things here: kept, not chosen again every frame.
  assert.equal(spotClear([10, 0], 5, [base], 1), true);
  assert.equal(spotClear(undefined, 5, [base], 0), true);
});
