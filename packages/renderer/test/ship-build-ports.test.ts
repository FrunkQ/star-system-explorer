// Side ports, nose to nose and turned parts (historic craft, HC1): a part at a port stands out along the port's facing
// with its stern at the port; parts clipped onto a turned part follow its axes; a flipped part meets nose to nose; the
// plans and the model draw a body across the ship at its length side on; a many-sided body and a wing draw.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildLayout, buildPieces, frameOf, freePoints, placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { partShapes } from "../src/builder-shapes.ts";
import { shipMesh } from "../src/ship-mesh.ts";
import { shipKernel } from "./ship-kernel.ts";
import { type PartsPalette } from "../../ui-contract/src/index.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const BASE = json("../../../packs/base-parts/pack.json").provides.other.palette as PartsPalette;
const lay = async (r: BuildRecipe) => {
  const k = await shipKernel();
  return k.sums({ build: r }).then((s) => buildLayout(r, PALETTE, s, 2026)).finally(() => k.close());
};
// Test fixtures only: an octagonal bus and a tapered wing, as a historic pack would give them.
const PALETTE: PartsPalette = {
  ...BASE,
  parts: [
    ...BASE.parts,
    { id: "t-bus", name: "octagonal bus", kind: "habitat", alone: true, figures: {}, points: [], shape: { hint: "lathe", length_m: 1, radius_m: 1, sides: 8 }, scale: { law: "fixed", stretch: false, widen: false, src: "test" } },
    { id: "t-wing", name: "delta wing", kind: "wing", alone: false, figures: {}, points: [], shape: { hint: "panel", length_m: 10, radius_m: 0.3, span_m: 6, taper: 0.2, sweep_m: 6 }, scale: { law: "fixed", stretch: false, widen: false, src: "test" } },
  ],
} as PartsPalette;

const near = (a: readonly number[], b: readonly number[], tol = 1e-9) => a.every((v, i) => Math.abs(v - b[i]!) < tol);

const station: BuildRecipe = {
  format: "sse.build/1",
  name: "Test station",
  parts: [
    { key: "node", part: "node-4" },
    { key: "lab", part: "habitat-4m", on: "node", place: "port", point: "port1" },
    { key: "truss", part: "truss", on: "node", place: "port", point: "port2" },
    { key: "end", part: "habitat-4m", on: "truss", place: "front" },
    { key: "wing", part: "solar-panel", on: "truss", place: "hull", along: 0.5, clock_deg: 0 },
    { key: "free", part: "node-4", on: "node", place: "port" },
  ],
};

test("a part at a port stands out along the port's facing, its stern at the port", () => {
  const { placed, notes } = placeBuild(station, PALETTE);
  assert.deepEqual(notes, []);
  const at = Object.fromEntries(placed.map((q) => [q.key, q]));
  const node = frameOf(at.node!).c;
  // port1 faces up (+z) from 1 m above the node's middle: the 8 m lab's centre is 4 m further up, its axis along +z.
  assert.ok(near(at.lab!.c!, [node[0], 0, 1 + 4]), `${at.lab!.c}`);
  assert.ok(near(at.lab!.m!.slice(0, 3), [0, 0, 1]));
  // port2 faces +y: the 10 m truss runs across, and what clips in front of it carries on along +y.
  assert.ok(near(at.truss!.m!.slice(0, 3), [0, 1, 0]));
  assert.ok(near(at.end!.c!, [node[0], 1 + 10 + 4, 0]), `${at.end!.c}`);
  assert.ok(near(at.end!.m!.slice(0, 3), [0, 1, 0]));
  // On the turned truss's hull, at its top: the wing sits 0.5 m (its radius) above the truss's middle.
  assert.ok(near(at.wing!.c!, [node[0], 1 + 5, 0.5]), `${at.wing!.c}`);
  // With no point named, a part takes the first port nobody has: port3, facing down.
  assert.ok(near(at.free!.m!.slice(0, 3), [0, 0, -1]));
});

test("across a port, a truss lies centred on it and rests on it", () => {
  const r: BuildRecipe = { format: "sse.build/1", name: "Lab and truss", parts: [{ key: "lab", part: "habitat-4m" }, { key: "s0", part: "truss", on: "lab", place: "port", point: "port1", across: true }, { key: "s1", part: "truss", on: "s0", place: "front" }, { key: "wing", part: "solar-panel", on: "s1", place: "hull", along: 0.5, clock_deg: 90 }] };
  const { placed, notes } = placeBuild(r, PALETTE);
  assert.deepEqual(notes, []);
  const at = Object.fromEntries(placed.map((q) => [q.key, q]));
  // port1 is up, 2 m above the lab's middle; the 0.5 m truss rests on it, running along +y.
  const x = frameOf(at.lab!).c[0];
  assert.ok(near(at.s0!.c!, [x, 0, 2.5]), `${at.s0!.c}`);
  assert.ok(near(at.s0!.m!.slice(0, 3), [0, 1, 0]));
  assert.ok(near(at.s1!.c!, [x, 10, 2.5]));
  // A wing at clock 90 on the truss reaches aft (-x), as an array on a station's truss does.
  const p = buildPieces(placed).find((q) => q.member === "wing")!;
  // Its root is on the truss's aft face, half a metre back from the middle.
  assert.ok(Math.abs(p.x1 - p.x0 - 10) < 1e-9 && Math.abs(p.x1 - (x - 0.5)) < 1e-9, `${p.x0}..${p.x1} x ${x}`);
});

test("a port asked for twice, or on a part with none, is left out and said so", () => {
  const r: BuildRecipe = { ...station, parts: [...station.parts, { key: "x", part: "tank-2m", on: "lab", place: "port", point: "port9" }] };
  const { notes } = placeBuild(r, PALETTE);
  assert.ok(notes.some((n) => n.startsWith("x wants the port port9")), notes.join(" | "));
});

test("flipped, a part meets nose to nose", () => {
  const r: BuildRecipe = { format: "sse.build/1", name: "Docked pair", parts: [{ key: "a", part: "crew-capsule" }, { key: "b", part: "crew-capsule", on: "a", place: "front", flip: true }] };
  const { placed } = placeBuild(r, PALETTE);
  const [a, b] = placed;
  assert.ok(near(b!.m!.slice(0, 3), [-1, 0, 0]), "b points back at a");
  assert.ok(Math.abs(b!.c![0] - (a!.x0 + 3.5 + 1.75)) < 1e-9);
  // Its first free front faces away from a now, and is offered by the nose-to-nose clip too.
  const free = freePoints(r, placed);
  // b's own front is its nose, which faces a: it is taken by the join, so b offers only its stern, on the far side.
  const bStern = free.find((f) => f.key === "b" && f.place === "behind");
  assert.ok(bStern && bStern.at[0] > b!.c![0], `${bStern?.at}`);
  assert.ok(free.some((f) => f.key === "a" && f.flip === true) === false, "a's front is taken");
});

test("free points include each open side port, placed by the part's frame", () => {
  const { placed } = placeBuild(station, PALETTE);
  const free = freePoints(station, placed);
  // The node used port1, port2 and port3 (the free node); port4 is open.
  const ports = free.filter((f) => f.key === "node" && f.place === "port").map((f) => f.point);
  assert.deepEqual(ports, ["port4"]);
  // The lab stands up from the node: its own port1 (+z of the lab) points along -x of the build.
  const lab = free.find((f) => f.key === "lab" && f.point === "port1")!;
  const c = placed.find((q) => q.key === "lab")!.c!;
  assert.ok(near(lab.at, [c[0] - 2, c[1], c[2]]), `${lab.at}`);
});

test("the model draws a body across the ship at its length side on, and as its round end in the other view", async () => {
  const l = await lay(station);
  const truss = l.pieces.filter((p) => p.member === "truss");
  assert.ok(truss.length >= 1 && truss.every((p) => p.axis === "y"));
  const lab = l.pieces.filter((p) => p.member === "lab");
  assert.ok(lab.every((p) => p.axis === "z"));
  const m = shipMesh(l, { segments: 12, panel_m: 2 });
  // The model reaches the end habitat, 1 + 10 + 8 m out along +y, and the solar wing on the truss 0.5 + 10 m up.
  assert.ok(m.bounds[1][1] > 18.9 && m.bounds[1][1] < 19.1, `${m.bounds[1][1]}`);
  assert.ok(m.bounds[1][2] > 10.4 && m.bounds[1][2] < 10.6, `${m.bounds[1][2]}`);
});

test("the builder's shapes turn with the part", () => {
  const { placed } = placeBuild(station, PALETTE);
  const lab = placed.find((q) => q.key === "lab")!;
  const g = partShapes(lab, 12)[0]!.geometry;
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  assert.ok(Math.abs(bb.max.z - 9) < 0.05 && Math.abs(bb.min.z - 1) < 0.05, `${bb.min.z}..${bb.max.z}`);
});

test("a many-sided body draws with its sides, and a wing tapers and sweeps", () => {
  const r: BuildRecipe = { format: "sse.build/1", name: "Probe", parts: [{ key: "bus", part: "t-bus" }, { key: "w", part: "t-wing", on: "bus", place: "hull", clock_deg: 90 }] };
  const { placed } = placeBuild(r, PALETTE);
  const bus = partShapes(placed[0]!, 32)[0]!.geometry;
  // Eight sides: every point off the axis stands on one of eight clocks round it.
  const pos = bus.attributes.position!;
  const clocks = new Set<number>();
  for (let i = 0; i < pos.count; i++) {
    const [y, z] = [pos.getY(i), pos.getZ(i)];
    if (Math.hypot(y, z) > 1e-3) clocks.add(((Math.round((Math.atan2(z, y) * 1800) / Math.PI) % 3600) + 3600) % 3600);
  }
  assert.equal(clocks.size, 8);
  const w = partShapes(placed[1]!, 12)[0]!.geometry;
  w.computeBoundingBox();
  // Reaching out along +y from the bus's side, 6 m.
  assert.ok(Math.abs(w.boundingBox!.max.y - 7) < 1e-6, `${w.boundingBox!.max.y}`);
  const pieces = buildPieces(placed);
  assert.ok(pieces.some((p) => p.shape === "panel" && p.sweep === 6));
});

test("a build with no turned parts lays out exactly as before", () => {
  const r: BuildRecipe = { format: "sse.build/1", name: "Stack", parts: [{ key: "hab", part: "habitat-4m" }, { key: "tank", part: "tank-4m", on: "hab", place: "behind" }] };
  const { placed } = placeBuild(r, PALETTE);
  assert.ok(placed.every((q) => q.m === undefined && q.c === undefined));
});

test("across counts a part standing out at a side port to its far end", async () => {
  const r: BuildRecipe = { format: "sse.build/1", name: "Arm", parts: [{ key: "node", part: "node-4" }, { key: "lab", part: "habitat-4m", on: "node", place: "port", point: "port1" }] };
  const t = (await lay(r)).totals;
  // The lab's stern is at the port 1 m above the axis and it runs 8 m upward: the rim of its far end is 9 m up and 2 m
  // to the side, hypot(9, 2) = 9.22 m from the ship's axis, so the ship is 18.44 m across (not the lab's 4 m width).
  assert.ok(Math.abs(t.across_m - 2 * Math.hypot(9, 2)) < 1e-9, `${t.across_m}`);
});
