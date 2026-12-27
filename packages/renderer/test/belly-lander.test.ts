// The drop ship that comes down on its belly (JD4): its hull drawn from solids, its engines astern in the air and down for
// the ground, and the way it holds itself on the way down.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Box3, type BufferAttribute, type Mesh } from "three";
import { vec4 } from "three/tsl";
import { createLander, type LanderShip } from "../src/surface-lander.ts";
import { stencil } from "../src/livery.ts";
import { Library, readLooks, bellyShip, facePlaces, placeBuild, type FaceWear, craftLight, craftUp, filmView, onCraft, shipFooting, type BellyShip, type PosedShip } from "../src/index.ts";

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

test("a face on it is by its windscreen, and on its belly while that glows (SF1)", () => {
  const faces = JSON.parse(readFileSync(new URL("../../../store-packs/ships-with-faces/pack.json", import.meta.url), "utf8")).provides.other.faces;
  const looks = JSON.parse(readFileSync(new URL("../../../packs/base-ships/pack.json", import.meta.url), "utf8")).provides.other;
  const wear = faces.wears.kittiwake as FaceWear;
  const places = facePlaces(placeBuild(design.made.build, pack.provides.other.palette).placed, wear)!;
  const l = createLander({ lit: (a: never) => vec4(a, 1), glow: (r: never) => vec4(r, 1), ink: vec4(0, 0, 0, 1) } as unknown as Parameters<typeof createLander>[0]);
  const flight = { up: [0, 0, 1] as [number, number, number], legs_out: false, chute_m: 0, face: [1, 0.3, 0.1] as [number, number, number], sheath: [0, 0, 0] as [number, number, number], flame: [0, 0, 0] as [number, number, number], t_s: 1 };
  const at = { at_m: [0, 0] as [number, number], ground_m: 0, heading_deg: 0, height_m: 1, lights: false, face: { wear, places }, ship: { mesh: { surfaces: {}, bounds: [[0, 0, 0], [1, 1, 1]] }, belly: ship, library: new Library(readLooks(looks)), livery: {}, albedo: {} } as unknown as LanderShip };
  l.set({ ...at, flight });
  l.place([0, 0, 0], "true");
  const sheets = l.group.children.filter((o) => (o as Mesh).geometry?.getAttribute("face")) as Mesh[];
  assert.equal(sheets.length, 2);
  const heights = sheets.map((m) => new Box3().setFromBufferAttribute(m.geometry.getAttribute("position") as BufferAttribute));
  assert.deepEqual(sheets.map((m) => m.visible), [false, true]);
  assert.ok(heights[0]!.min.x > 1 && heights[1]!.max.z < heights[0]!.min.z, "one on its nose, one under it");
  l.set({ ...at, flight: { ...flight, face: [0, 0, 0] } });
  assert.deepEqual(sheets.map((m) => m.visible), [true, false]);
  l.dispose();
});
