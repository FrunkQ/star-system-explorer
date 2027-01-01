// A megastructure's hull on the graphics card (MY1, MY2; design SSE4-megastructure-shipyard-design.md 5 and 6.3). One small
// grid drawn once for each tile (hull-tiles.ts), and one box for each block wide enough to see; the skin of both is one rule
// worked out at the pixel: districts and blocks (hull-rule.ts), plates (materials/plating.ts), ports with a hall behind the
// door, windows and lamps. What is smaller than a pixel fades to its own mean, so the dark side glows as much from far off
// as its windows give close to, and does not flicker. No pictures. Two programs, whatever the dress: style, sliders, seed and
// districts are numbers.
//
// The eye is at the origin and all is in metres from it, in the structure's own frame, till the last step.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Matrix4, Mesh, Vector3, Vector4, type PerspectiveCamera } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Break, Discard, Fn, If, Loop, abs, atan, attribute, clamp, cos, cross, dFdx, dFdy,
  fwidth, dot, exp, exp2, float, floor, log2, fract, length, max, min, mix, normalize, positionGeometry, normalGeometry, pow, round, sign, sin, sqrt, step, select, uint, uniform, uniformArray, varying, vec2, vec3, vec4 } from "three/tsl";
import { GLOW, MAX_CARVED, MAX_DISTRICTS, type HullDress, type HullTables, wear } from "./hull-dress.ts";
import type { Cell, HullOps } from "./hull-ops.ts";
import { DRAW } from "./hull-ops.ts";
import { districtOf, hullPoint, PORT, STREET, toneOf, type DistrictRule } from "./hull-rule.ts";
import { hullOf, usualFeatures, type HullShape, type V3 } from "./hull-sheets.ts";
import { BLOCK_FLOATS, HULL_LIMITS, HullTiles, STEPS, TILE_FLOATS, type Drawn } from "./hull-tiles.ts";
import { TSL_T } from "./materials/gpu-material.ts";
import { BARE, platingAt } from "./materials/plating.ts";
import type { SpaceLight } from "./space-built.ts";
import { STAR_LIGHT } from "./star-light.ts";

type N = any;

/** Corners along a tile's side, and its skirt. */
const GRID = 16;
/** A middling plate, metres. */
const PLATE = { panel_m: 2.6, vary: 0.7, seam_m: 0.03 };

const mix32 = (Fn as N)(([k]: N[]) => {
  const x = k.toVar();
  x.assign(x.bitXor(x.shiftRight(uint(16))).mul(uint(0x7feb352d)));
  x.assign(x.bitXor(x.shiftRight(uint(15))).mul(uint(0x846ca68b)));
  return x.bitXor(x.shiftRight(uint(16)));
}).setLayout({ name: "hullMix", type: "uint", inputs: [{ name: "k", type: "uint" }] });
const cell = (v: N): Cell<N> => {
  const x = v.toVar();
  return { get: () => x, set: (to) => void x.assign(to) };
};
/** The hull's sums on the card (hull-ops.ts). */
export const CARD_H: HullOps<N, N, N> = {
  k: (v) => float(v),
  add: (a, b) => a.add(b),
  sub: (a, b) => a.sub(b),
  mul: (a, b) => a.mul(b),
  div: (a, b) => a.div(b),
  min: (a, b) => min(a, b),
  max: (a, b) => max(a, b),
  lt: (a, b) => a.lessThan(b),
  and: (a, b) => a.and(b),
  sel: (b, yes, no) => select(b, yes, no),
  draw: (key, n) => mix32(key.bitXor(uint(DRAW + n))),
  child: (key, right, up) => mix32(key.bitXor(uint(right.add(up.mul(2)).add(1)))),
  hi: (key) => float(key.shiftRight(uint(16))).mul(1 / 65536),
  lo: (key) => float(key.bitAnd(uint(0xffff))).mul(1 / 65536),
  hold: (v) => v.toVar(),
  cell,
  keyCell: cell,
  when: (b, then) => void If(b, then),
  loop: (n, on, body) =>
    void Loop(n, () => {
      If(on.get().lessThan(0.5), () => void Break());
      body();
    }),
};

interface Set {
  /** Three rows of four to a district. */
  rows: N;
  /** Four rows of four to a carved place, from the eye. */
  holes: N;
  sun: N;
  /** The star's place from the eye, and 1 where the structure stands round it. */
  mid: N;
  down: N;
  star: N;
  world: N;
  /** A pixel, radians. */
  pixel: N;
  colour: N;
  lamp: N;
  glow: N;
  heat: N;
  /** Light off a ring's floor onto its rim walls' inner sides, and its nights: how many, their share, their edge and where they start. */
  floor: N;
  nights: N;
  worn: N;
  windows: number;
}
const ruleOf = (u: Set, district: N): DistrictRule<N> & { tone: N; rough: N; metal: N; windows: N; lamps: N } => {
  const i = uint(district.add(0.5)).mul(uint(3)).toVar();
  const [a, b, c]: [N, N, N] = [u.rows.element(i).toVar(), u.rows.element(i.add(uint(1))).toVar(), u.rows.element(i.add(uint(2))).toVar()];
  return { raise: a.x, stop: a.y, port: a.z, relief: a.w, cap_m: b.x, street_m: b.y, tone: b.z, rough: b.w, metal: c.x, windows: c.y, lamps: c.z };
};
const unpack = (r: N): [N, N, N, N] => [r.x, r.y, r.z, r.w];

/**
 * What stands at a point of a plot on the sun's way: its height, and how far along `go` it goes on unchanged, in lengths of
 * `go`: to the side of the piece it is, or, on a way beside a block, as far as the block's nearest wall could be. So a ray
 * goes from piece to piece and passes over none, and a shadow's edge is a line and not steps.
 */
const standFn = (u: Set, name: string) =>
  (Fn as N)(([key, at, side, ranks, district, finest, go]: N[]) => {
    const q = hullPoint(CARD_H, key, at.x, at.y, side, unpack(ranks), ruleOf(u, district), finest);
    const speed: N = max(abs(go), 1e-6).toVar();
    const to = (x: N, w: N, g: N, v: N): N => select(g.greaterThan(0), w.sub(x), x).max(0).div(v);
    const across = min(to(q.x.get(), q.w.get(), go.x, speed.x), to(q.y.get(), q.h.get(), go.y, speed.y));
    return vec2(q.z.get(), select(q.kind.get().equal(STREET), q.edge.get().div(max(speed.x, speed.y)), across));
  }).setLayout({
    name,
    type: "vec2",
    inputs: [
      { name: "key", type: "uint" },
      { name: "at", type: "vec2" },
      { name: "side", type: "float" },
      { name: "ranks", type: "vec4" },
      { name: "district", type: "float" },
      { name: "finest", type: "float" },
      { name: "go", type: "vec2" },
    ],
  });

/** One pixel of hull: where it is, which plot it is on, and which way it faces. */
interface Spot {
  p: N;
  /** The ways along the plot in metres a metre of plot, the way out of the hull, and the way this face looks. */
  t: N;
  b: N;
  n: N;
  face: N;
  /** The ways along this face: the plot's own on a roof, along and down on a wall. */
  ft: N;
  fb: N;
  key: N;
  at: N;
  side: N;
  ranks: N;
  district: N;
  tone: N;
  /** How far under a roof it is on a wall, that wall's height and seed, and 1 on a wall; the roof's own height. */
  under: N;
  tall: N;
  seed: N;
  wall: N;
  top: N;
  along: N;
  horizon: N;
  part: N;
}

const sat = (v: N): N => clamp(v, 0, 1);
/** Softly from 0 at `from` to 1 at `to`, whichever is the larger. */
const ramp = (from: N | number, to: N | number, v: N): N => {
  const t = sat(v.sub(from).div(float(to).sub(from)));
  return t.mul(t).mul(float(3).sub(t.mul(2)));
};
/** How much of a mark `w` metres wide is seen in a pixel, for its light or its paint to keep their mean. */
const share = (w: N | number, px: N): N => sat(float(w).div(px));

/** Lamps in squares `every` metres wide: how bright here, and the same on the mean once they are under a pixel. */
function lamps(at: N, every: number, r: number, often: N, px: N, seed: N): N {
  const g = at.div(every);
  const c: N = floor(g);
  const h: N = mix32(uint(c.x.add(4096)).mul(uint(7919)).add(uint(c.y.add(4096)).mul(uint(104729))).bitXor(uint(seed.mul(65535))));
  const spot = vec2(CARD_H.hi(h), CARD_H.lo(h)).mul(0.7).add(0.15);
  const d = length(g.sub(c).sub(spot)).mul(every);
  // Never smaller than a pixel, and dimmer by as much as it is spread.
  const wide = max(float(r), px.mul(0.75));
  const lit = step(float(1).sub(often), CARD_H.hi(mix32(h)));
  const near = ramp(wide, wide.mul(0.35), d).mul(lit).mul(float(r * r).div(wide.mul(wide)));
  return mix(near, often.mul((Math.PI * r * r * 0.45) / (every * every)), ramp(every * 0.22, every * 0.6, px)).mul(5);
}

/** The light a pixel of hull sends to the eye. */
function skin(u: Set, standsAt: N, s: Spot): N {
  const eye: N = normalize(s.p).negate().toVar();
  const away: N = length(s.p).toVar();
  /** A pixel's side on the hull, wider where it is looked along. */
  const px: N = away.mul(u.pixel).div(sqrt(max(abs(dot(eye, s.face)), 0.06))).toVar();
  const rule = ruleOf(u, s.district);
  const finest = px.mul(3).toVar();
  // A wall is laid out as the hull is, in squares as wide as it is tall: its panels, its ledges and its own ports.
  const run = max(s.tall, 24).toVar();
  const which = floor(s.along.div(run)).toVar();
  const onWall = s.wall.greaterThan(0.5).toVar();
  const layKey: N = select(onWall, mix32(uint(s.seed.mul(65535)).mul(uint(613)).add(uint(which.add(1024)))), s.key).toVar();
  const layAt = select(onWall, vec2(s.along.sub(which.mul(run)), s.under), s.at).toVar();
  const q = hullPoint(CARD_H, layKey, layAt.x, layAt.y, select(onWall, run, s.side), unpack(select(onWall, vec4(0), s.ranks)), { ...rule, street_m: select(onWall, run.mul(0.012), rule.street_m) }, finest);
  const [kind, edge, wallh] = [q.kind.get(), q.edge.get(), q.wall.get()];
  const isStreet = step(abs(kind.sub(STREET)), 0.5).toVar();
  const isPort = step(abs(kind.sub(PORT)), 0.5).toVar();
  const nodeKey: N = q.key.get();
  const least = min(q.w.get(), q.h.get()).toVar();
  const seed = CARD_H.hi(CARD_H.draw(nodeKey, 11)).toVar();
  const kin = fract(seed.mul(37.7)).toVar();
  /** What a piece differs by is lost once the piece is. */
  const whole = float(1).sub(ramp(0.12, 0.45, px.div(least))).toVar();

  // Paint: the hull's one colour, shifted a little in tone square by square; machinery darker, some of it bare metal.
  const tone = rule.tone.mul(s.tone.mul(0.11).add(1)).mul(seed.sub(0.5).mul(whole).mul(0.16).add(1)).toVar();
  const machine = step(0.86, kin).mul(ramp(0.2, 0.06, px.div(least))).mul(step(least, 220)).mul(step(0.001, rule.raise)).toVar();
  tone.mulAssign(mix(float(1), float(0.55), machine));
  const metal = mix(rule.metal, float(0.75), machine).toVar();
  const rough = rule.rough.add(kin.sub(0.5).mul(0.24).mul(whole)).toVar();

  // Ways between blocks lie dark: conduits run along them.
  const ways = isStreet.mul(share(wallh.mul(0.2).add(6), px));
  tone.mulAssign(mix(float(1), float(0.66), ways));
  const seam = share(0.5, px).mul(ramp(max(px.mul(1.2), 0.5), max(px.mul(0.4), 0.18), q.seam.get()));
  tone.mulAssign(float(1).sub(seam.mul(0.5)));

  // Plates.
  const flat = vec2(q.x.get(), q.y.get()).toVar();
  const plates = platingAt(TSL_T, PLATE, flat.x, flat.y, px, { seed: floor(seed.mul(288)), wear: u.worn, fittings: float(1) }, u.windows === 0);
  tone.mulAssign(plates.tone);
  rough.addAssign(plates.rough);
  const colour: N = mix(u.colour.mul(tone).mul(vec3(plates.warmth.add(1), 1, float(1).sub(plates.warmth))), vec3(...BARE.colour).mul(0.8), plates.bare.mul(0.8)).toVar();

  // What is fitted on a piece, by its seed: runs of pipe, round tanks, fins, or a grating; most are left quiet. A shape in the
  // pixel's own light, and its mean darkness once it is too fine to see.
  const sort = floor(fract(seed.mul(173.3)).mul(9)).toVar();
  const inset = min(min(flat.x, q.w.get().sub(flat.x)), min(flat.y, q.h.get().sub(flat.y))).sub(least.mul(0.1).add(0.6)).toVar();
  const fits = step(0, inset).mul(step(9, least)).mul(step(least, 130)).mul(step(float(sort), 3.5)).mul(isPort.oneMinus()).mul(isStreet.oneMinus()).mul(step(0.001, rule.raise)).mul(ramp(0.3, 0.08, px.div(least))).toVar();
  const long = select(q.w.get().greaterThan(q.h.get()), flat.y, flat.x).toVar();
  const round = (v: N): N => sqrt(max(float(1).sub(v.mul(v)), 0));
  const pitch = select(sort.lessThan(0.5), float(2.6), select(sort.lessThan(1.5), max(least.mul(0.22), 6), select(sort.lessThan(2.5), float(4.4), float(1.7)))).toVar();
  const cellIn = fract(flat.div(pitch)).sub(0.5).mul(2).toVar();
  const lineIn = fract(long.div(pitch)).sub(0.5).mul(2).toVar();
  const shapeOf = select(sort.lessThan(0.5), round(lineIn.mul(1.12)), select(sort.lessThan(1.5), round(length(cellIn).mul(1.2)), select(sort.lessThan(2.5), step(abs(lineIn), 0.3), step(max(abs(cellIn.x), abs(cellIn.y)), 0.62)))).toVar();
  const fine = float(1).sub(ramp(0.18, 0.5, px.div(pitch))).toVar();
  const fitted_m = shapeOf.mul(pitch).mul(select(sort.lessThan(2.5), float(0.42), float(-0.12))).mul(fits).mul(fine).toVar();
  colour.mulAssign(float(1).sub(fits.mul(mix(float(0.24), select(sort.lessThan(2.5), step(shapeOf, 0.04).mul(0.7), shapeOf.mul(0.6)), fine))));

  // Wide quiet pieces are laid in great panels, each a shade off the next, with a trough between.
  const panelAt = flat.div(vec2(46, 31)).toVar();
  const panelIn = abs(fract(panelAt).sub(0.5)).toVar();
  const panelTo = min(float(0.5).sub(panelIn.x).mul(46), float(0.5).sub(panelIn.y).mul(31)).toVar();
  const broad = step(110, least).mul(isPort.oneMinus()).toVar();
  const shade = CARD_H.hi(mix32(uint(floor(panelAt.x).add(512)).mul(uint(7919)).add(uint(floor(panelAt.y).add(512)).mul(uint(104729))).bitXor(nodeKey))).sub(0.5);
  const trough = ramp(max(px.mul(1.2), 0.9), max(px.mul(0.4), 0.5), panelTo).mul(share(0.8, px)).mul(broad).toVar();
  colour.mulAssign(shade.mul(0.2).mul(broad).mul(float(1).sub(ramp(6, 18, px))).add(1).mul(float(1).sub(trough.mul(0.5))));

  // Windows: rows of them, a floor every 4.2 m, in runs that are lit together; on walls, and in bands on some roofs.
  const floorAt = q.y.get().div(4.2).toVar();
  const roomAt = q.x.get().div(3.1).toVar();
  const cellAt = vec2(floor(roomAt), floor(floorAt)).toVar();
  const runs: N = mix32(uint(floor(cellAt.x.div(6)).add(2048)).mul(uint(15731)).add(uint(cellAt.y.add(2048)).mul(uint(789221))).bitXor(uint(seed.mul(65535)))).toVar();
  const each: N = mix32(runs.add(uint(cellAt.x.add(4096)))).toVar();
  const often = rule.windows.mul(mix(step(0.72, kin).mul(0.35), float(1), s.wall)).toVar();
  const lit = step(float(1).sub(often), CARD_H.hi(runs)).mul(step(0.22, CARD_H.lo(each))).mul(CARD_H.hi(each).mul(0.9).add(0.35));
  const [wx, wy] = [abs(fract(roomAt).sub(0.5)), abs(fract(floorAt).sub(0.5))];
  const soft = px.div(3.1).mul(0.6).add(0.02);
  const pane = ramp(soft, soft.negate(), wx.sub(0.36)).mul(ramp(soft, soft.negate(), wy.sub(0.22))).toVar();
  const near = float(1).sub(ramp(0.7, 2.2, px)).toVar();
  // Rooms are lit from above, so a window is brightest at its top.
  const room = pane.mul(lit).mul(mix(float(1), fract(floorAt).mul(1.1).add(0.45), ramp(0.4, 0.05, px)));
  const has = step(0.001, often).mul(float(1).sub(isStreet)).mul(float(1).sub(isPort)).mul(step(1.5, s.tall.add(float(1).sub(s.wall).mul(9)))).toVar();
  const light: N = mix(often.mul(0.78 * 0.8 * 0.72 * 0.44), room, near).mul(has).toVar();
  colour.mulAssign(float(1).sub(pane.mul(near).mul(has).mul(step(0.4, CARD_H.hi(runs).add(often))).mul(0.8)));

  // A dish's bowl is ribbed from its rim to its feed, a ring and a spoke to each of its squares.
  const bowl = step(rule.raise, 0.001).mul(ramp(max(px.mul(1.5), 9), 0, min(min(s.at.x, s.side.sub(s.at.x)), min(s.at.y, s.side.sub(s.at.y))))).mul(share(9, px));
  colour.mulAssign(float(1).sub(bowl.mul(0.4)));

  // Lamps stand on roofs and along the ways, thickest where it is busy.
  const flatAt = s.at;
  const floodlit: N = lamps(flatAt, 31, 0.55, rule.lamps.mul(isStreet.mul(0.6).add(0.4)), px, s.tone.add(1).mul(0.3)).add(lamps(flatAt, 210, 1.8, rule.lamps.mul(0.7), px, s.tone.add(1).mul(0.17)).mul(1.4)).mul(float(1).sub(s.wall));
  light.addAssign(floodlit);
  // The ways are lit where it is busy, and what is cut into the hull is lit all along: harbours never sleep.
  const deepLit = step(-0.5, s.part).mul(rule.raise.greaterThan(0.001).select(float(1), float(0)));
  const busy = rule.lamps.mul(0.05).add(rule.windows.mul(0.09)).mul(deepLit.mul(2.2).add(1)).toVar();
  light.addAssign(isStreet.mul(rule.lamps).mul(deepLit.mul(1.2).add(1)).mul(0.07).mul(near.mul(0.6).add(0.4)));
  // From far off a town is points of light, not a glow: the same light on the mean, gathered into a few pixels, on squares
  // that double in size as the eye draws back, one size melting into the next.
  const octave: N = log2(max(px.mul(5), 24)).toVar();
  const low: N = floor(octave).toVar();
  const spark = (level: N): N => {
    const every = exp2(level);
    const g = layAt.div(every);
    const c: N = floor(g);
    const h: N = mix32(uint(c.x.add(64)).mul(uint(7919)).add(uint(c.y.add(64)).mul(uint(104729))).bitXor(layKey));
    const wide = px.mul(1.1).div(every);
    const put = vec2(CARD_H.hi(h), CARD_H.lo(h)).mul(float(1).sub(wide.mul(2))).add(wide);
    const g2 = CARD_H.hi(mix32(h.add(uint(5)))).toVar();
    // One in five squares, some much brighter than others; 0.3 is the mean of what this gives over a disc.
    const on = step(0.8, g2).mul(5).mul(CARD_H.lo(mix32(h.add(uint(9)))).pow(3).mul(4));
    return ramp(wide, wide.mul(0.2), length(g.sub(c).sub(put))).mul(on).div(wide.mul(wide).mul(Math.PI * 0.42));
  };
  light.addAssign(busy.mul(ramp(0.8, 5, px)).mul(mix(spark(low), spark(low.add(1)), fract(octave)).mul(0.8).add(0.2)));
  const shine: N = u.lamp.mul(light).toVar();

  const hollow = float(0).toVar();
  // A port: a lit frame round a door, and through an open one the hall behind it, worked out along the ray.
  If(isPort.greaterThan(0.5), () => {
    const box = vec2(q.w.get(), q.h.get()).toVar();
    const at = vec2(q.x.get(), q.y.get()).sub(box.mul(0.5)).toVar();
    const half = box.mul(0.42).toVar();
    const out = max(abs(at.x).sub(half.x), abs(at.y).sub(half.y)).toVar();
    const inside = ramp(px.mul(0.6), px.mul(-0.6), out).toVar();
    const deep = least.mul(0.75);
    const v = vec3(dot(eye, normalize(s.ft)).negate(), dot(eye, normalize(s.fb)).negate(), max(dot(eye, s.face), 0.03)).toVar();
    // How far along the ray each wall of the hall is.
    const go = min(min(half.x.sub(at.x.mul(sign(v.x))).div(max(abs(v.x), 1e-4)), half.y.sub(at.y.mul(sign(v.y))).div(max(abs(v.y), 1e-4))), deep.div(v.z)).toVar();
    const hit = vec3(at.add(v.xy.mul(go)), v.z.mul(go)).toVar();
    const back = step(deep.mul(0.995), hit.z);
    // A hall: strips of lamps round it, bays let into its sides, and lit decks across its back. Each fades to its mean as it
    // comes under a pixel.
    const strip = ramp(0.03, 0.0, abs(fract(hit.z.div(deep).mul(3)).sub(0.5)).sub(0.03)).mul(back.oneMinus());
    const sideOn = step(half.x.sub(0.02), abs(hit.x));
    const across = mix(hit.x, hit.y, sideOn).toVar();
    const far = ramp(2.5, 6, px).toVar();
    const pick = (x: N, y: N, k: number): N => CARD_H.hi(mix32(uint(floor(x).add(512)).mul(uint(7919)).add(uint(floor(y).add(512)).mul(uint(104729))).bitXor(uint(seed.mul(65535)).add(uint(k)))));
    const inBox = (x: N, y: N, ex: number, ey: number): N => step(abs(fract(x).sub(0.5)), ex).mul(step(abs(fract(y).sub(0.5)), ey));
    const [bx, by] = [across.div(17), hit.z.div(deep).mul(6)];
    const bay = inBox(bx, by, 0.36, 0.3).mul(mix(float(0.12), float(1.9), step(0.7, pick(bx, by, 1))));
    const sides = mix(mix(float(0.5), bay, inBox(bx, by, 0.36, 0.3)), float(0.55), far);
    const [cx, cy] = [hit.x.div(9), hit.y.div(6)];
    const shown = step(0.62, pick(cx, cy, 2)).mul(pick(cx, cy, 3).mul(3).add(1));
    const truss = step(0.9, fract(hit.x.div(54))).max(step(0.88, fract(hit.y.div(36))));
    const decks = mix(mix(float(0.3), shown.add(0.12), inBox(cx, cy, 0.42, 0.3)).mul(truss.mul(0.85).oneMinus()), float(0.75), far);
    const hall = float(0.13).mul(mix(sides, decks, back)).mul(float(1.25).sub(hit.z.div(deep).mul(0.5))).add(strip.mul(0.9));
    const open = step(0.35, kin);
    // Closed: two leaves of thick slats.
    const slat = ramp(0.42, 0.5, abs(fract(at.x.div(4)).sub(0.5))).mul(share(0.6, px)).max(ramp(px.max(0.6), 0, abs(at.y)));
    const mean = hall.mul(open);
    const onSill = step(px.negate(), out).mul(step(out, least.mul(0.05)));
    const frame = ramp(px.max(0.8), 0, abs(out.sub(least.mul(0.02).add(0.6)))).mul(share(1.2, px)).toVar();
    const stripes = step(0.5, fract(at.x.add(at.y).div(5))).mul(ramp(0, 0.5, out)).mul(step(out, least.mul(0.05)));
    // Sunlight stops at the door: nothing of the hull's own finish shows inside.
    hollow.assign(inside.mul(open));
    colour.assign(mix(colour, mix(vec3(0.05), vec3(0.62, 0.45, 0.1), stripes), onSill.mul(float(1).sub(ramp(0.6, 2.4, px)).mul(0.75).add(0.05))));
    colour.assign(mix(colour, mix(u.colour.mul(float(0.62).sub(slat.mul(0.35))), vec3(0), open), inside));
    const corner = lamps(at.add(1000), 1e5, 0.1, float(0), px, seed);
    shine.assign(mix(shine, u.lamp.mul(mean.mul(2)).add(corner), inside).add(vec3(1, 0.97, 0.9).mul(frame).mul(0.8)));
    // Four beacons, one of each port's own colour, never under a pixel.
    const post = length(abs(at).sub(half.add(least.mul(0.045))));
    const spread = max(float(0.9), px.mul(0.9));
    shine.addAssign(mix(vec3(0.25, 1, 0.55), vec3(1, 0.28, 0.12), step(0.62, kin)).mul(ramp(spread, 0, post)).mul(float(0.81).div(spread.mul(spread))).mul(16));
  });
  shine.mulAssign(u.glow);

  // Which way it looks: a plate's own lean, and the slope of what is let into it.
  const sx: N = dFdx(s.p).toVar();
  const sy: N = dFdy(s.p).toVar();
  const h = plates.height_m.sub(seam.mul(0.12).mul(ramp(0.3, 0.06, px))).add(fitted_m).toVar();
  const r1: N = cross(sy, s.face).toVar();
  const r2: N = cross(s.face, sx).toVar();
  const det = dot(sx, r1).toVar();
  // Four pixels share a slope. Where they stand on two pieces, or across a step, it is a jump and no slope, and would lie along
  // the edge as a dashed black line: no slope is taken between pieces, and the higher a step the less it leans.
  const most = px.mul(0.55).toVar();
  const slope = (v: N): N => clamp(v, most.negate(), most).mul(min(most.div(max(abs(v), 1e-6)), 1));
  const jump = fwidth(flat.x).add(fwidth(flat.y)).toVar();
  const grad = r1.mul(slope(dFdx(h))).add(r2.mul(slope(dFdy(h)))).mul(sign(det)).mul(step(jump, px.mul(5)));
  const tilt = normalize(abs(det).max(1e-12).mul(s.face).sub(grad.mul(near)));
  const side: N = normalize(s.ft);
  const n: N = normalize(tilt.add(side.mul(plates.lean[0])).add(cross(s.face, side).mul(plates.lean[1]))).toVar();

  // The sun: whether it is up here, what is carved round this place, then the blocks between.
  const sun: N = select(u.mid.w.greaterThan(0.5), normalize(u.mid.xyz.sub(s.p)), u.sun).toVar();
  const up = dot(sun, s.n).toVar();
  const z0 = mix(q.z.get(), s.top.sub(s.under), s.wall).toVar();
  const vis = float(1).toVar();
  If(s.horizon.greaterThan(1), () => {
    const dip = sqrt(max(z0, 0).mul(2).div(s.horizon));
    vis.mulAssign(ramp(dip.negate().sub(0.004), dip.negate().add(0.004), up));
  });
  If(s.part.greaterThan(-0.5), () => {
    const i = uint(s.part.add(0.5)).mul(uint(4)).toVar();
    const [a, b, d]: [N, N, N] = [u.holes.element(i).toVar(), u.holes.element(i.add(uint(1))).toVar(), u.holes.element(i.add(uint(3))).toVar()];
    const from = s.p.sub(a.xyz).toVar();
    If(b.w.lessThan(0.5), () => {
      const low = dot(from, b.xyz).negate().toVar();
      const rise = max(dot(sun, b.xyz), 1e-3);
      const t = low.div(rise);
      const past = length(from.add(sun.mul(t)).sub(b.xyz.mul(dot(from.add(sun.mul(t)), b.xyz)))).sub(a.w);
      vis.mulAssign(select(low.greaterThan(1), ramp(t.mul(0.005).add(px), t.mul(-0.005).sub(px), past), float(1)));
    }).Else(() => {
      const across = dot(from, b.xyz).toVar();
      const flatv = from.sub(b.xyz.mul(across)).toVar();
      const r = length(flatv).toVar();
      const low = d.x.sub(r).toVar();
      const rise = max(dot(sun, flatv.div(r)), 1e-3);
      const t = low.div(rise);
      const past = abs(across.add(dot(sun, b.xyz).mul(t))).sub(a.w);
      vis.mulAssign(select(low.greaterThan(1).and(abs(across).lessThan(a.w.add(1))), ramp(t.mul(0.005).add(px), t.mul(-0.005).sub(px), past), float(1)));
    });
  });
  const facing = max(dot(n, sun), 0).mul(hollow.oneMinus()).toVar();
  If(vis.mul(facing).greaterThan(0.002).and(up.greaterThan(-0.05)).and(rule.raise.greaterThan(0.001)).and(px.lessThan(s.side.mul(0.12))), () => {
    // How far this place could be shaded from: the tallest that may stand here, over how high the sun is.
    const go = vec2(dot(sun, s.t).div(dot(s.t, s.t)), dot(sun, s.b).div(dot(s.b, s.b))).toVar();
    const reach = min(rule.cap_m.mul(1.4).sub(z0).max(4).div(max(up, 0.02)), s.side.mul(0.5)).toVar();
    /** Metres along the hull to a length of the way. */
    const flatly = sqrt(max(float(1).sub(up.mul(up)), 1e-4)).toVar();
    const t = px.mul(0.6).add(0.25).toVar();
    /** The narrowest piece worth looking into, to a metre of way: a piece no taller than it is wide is under the sun's line past that. */
    const slight = max(up.mul(0.5), 0.06).toVar();
    /** How much of a pixel's width of sun has gone behind something. */
    const hid = float(0).toVar();
    Loop(u.windows === 0 ? 7 : 12, () => {
      const spot = s.at.add(go.mul(t)).toVar();
      If(t.greaterThan(reach).or(min(min(spot.x, spot.y), s.side.sub(max(spot.x, spot.y))).lessThan(0)), () => void Break());
      const stands = standsAt(s.key, spot, s.side, s.ranks, s.district, max(finest, t.mul(slight)), go).toVar();
      const on = max(stands.y, px.mul(0.3).add(0.05)).toVar();
      const over = stands.x.sub(z0.add(t.mul(up)).add(0.15));
      // A corner that is only just in the way hides only some of the sun.
      hid.addAssign(ramp(0, t.mul(0.008).add(px.mul(up.max(0.15)).mul(0.9)).add(0.05), over).mul(sat(on.mul(flatly).div(px.mul(0.9).add(t.mul(0.006))))));
      If(hid.greaterThan(0.99), () => void Break());
      t.addAssign(on.add(px.mul(0.05).add(0.01)));
    });
    vis.mulAssign(sat(hid.oneMinus()));
  });

  // A ring's rim walls stand square to its star: what lights their inner sides is the sunlit floor at their foot.
  const about = s.p.sub(u.mid.xyz).toVar();
  const inner = step(0.5, s.n.z.mul(sign(about.z)).negate()).mul(u.mid.w).toVar();
  const turn = fract(atan(about.y, about.x).div(2 * Math.PI).sub(u.nights.w).mul(u.nights.x).add(0.5)).sub(0.5);
  const day = select(u.nights.x.greaterThan(0.5), ramp(u.nights.y.sub(u.nights.z).div(2), u.nights.y.add(u.nights.z).div(2), abs(turn)), float(1));
  const floorlit = u.floor.mul(inner).mul(day).mul(dot(n, sun).mul(-0.4).add(0.6)).toVar();

  // Lamps are put out where the sun is on them.
  shine.mulAssign(float(1).sub(ramp(0.02, 0.1, floorlit.y).mul(0.9)));
  shine.mulAssign(float(1).sub(ramp(0.02, 0.2, vis.mul(max(dot(s.face, sun), 0))).mul(0.85).mul(isPort.oneMinus())));

  // Little sky is seen from the foot of a wall; a roof's edge is worn bright.
  const deepIn = isStreet.mul(exp(edge.div(wallh.mul(0.7).add(0.6)).negate())).add(s.wall.mul(exp(s.tall.sub(s.under).div(s.tall.mul(0.4).add(0.5)).negate()).mul(0.7))).toVar();
  const open = float(1).sub(deepIn.mul(0.55));
  const lip = float(1).sub(isStreet).mul(float(1).sub(s.wall)).mul(step(0.1, wallh)).mul(ramp(max(px.mul(1.3), 0.5), 0, edge)).mul(share(0.5, px).mul(0.5).add(0.12));
  colour.mulAssign(lip.mul(0.5).add(1));

  // Light: the star, then its world's from below; a rough surface's gloss (Walter 2007, GGX) with Schlick's rise.
  const gloss = clamp(rough, 0.16, 1).toVar();
  const a2 = gloss.mul(gloss).mul(gloss).mul(gloss);
  const half = normalize(sun.add(eye));
  const nh = max(dot(n, half), 0);
  const d = nh.mul(nh).mul(a2.sub(1)).add(1);
  const f0 = mix(vec3(0.04), colour, metal);
  const fres = f0.add(vec3(1).sub(f0).mul(pow(float(1).sub(max(dot(eye, half), 0)), 5)));
  const k = gloss.mul(gloss).mul(0.5);
  const nv = max(dot(n, eye), 0.05);
  const spec = fres.mul(a2.div(d.mul(d).mul(4))).div(facing.mul(k.oneMinus()).add(k).mul(nv.mul(k.oneMinus()).add(k)));
  const dull = colour.mul(metal.mul(0.8).oneMinus());
  // Sunlit hull lights what stands over it and what lies in its shade.
  const bounce = dull.mul(u.colour).mul(clamp(up, 0, 1)).mul(vis.oneMinus().mul(0.12).add(s.wall.mul(0.22)));
  const star = dull.add(spec).mul(facing).mul(vis).mul(u.star);
  const below = dot(n, u.down).mul(0.5).add(0.5);
  return star.add(dull.mul(floorlit).mul(u.star)).add(bounce.mul(u.star).mul(open)).add(dull.add(f0.mul(metal)).mul(u.world).mul(below)).mul(open).add(shine).mul(STAR_LIGHT / Math.PI).add(u.heat);
}

const flat = (v: N): N => varying(v).setInterpolation("flat");
const keyOf = (hi: N, lo: N): N => uint(round(hi)).mul(uint(65536)).add(uint(round(lo)));

function rows(name: string, floats: number, room: number): { data: InstancedInterleavedBuffer; put(g: InstancedBufferGeometry): void } {
  const data = new InstancedInterleavedBuffer(new Float32Array(floats * room), floats);
  data.setUsage(DynamicDrawUsage);
  return { data, put: (g) => Array.from({ length: floats / 4 }, (_, i) => g.setAttribute(`${name}${i}`, new InterleavedBufferAttribute(data, 4, 4 * i))) };
}
const row = (name: string, i: number): N => attribute(`${name}${i}`, "vec4");

function tileGrid(): BufferGeometry {
  const [at, index]: [number[], number[]] = [[], []];
  const m = GRID + 3;
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const [a, b] = [Math.min(GRID, Math.max(0, i - 1)), Math.min(GRID, Math.max(0, j - 1))];
      at.push(a / GRID, b / GRID, i === 0 || j === 0 || i === m - 1 || j === m - 1 ? 1 : 0);
      if (i + 1 < m && j + 1 < m) index.push(j * m + i, j * m + i + 1, (j + 1) * m + i + 1, j * m + i, (j + 1) * m + i + 1, (j + 1) * m + i);
    }
  return new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(at), 3)).setIndex(index);
}

/**
 * A pixel of hull is dear and blocks stand on blocks, so where everything is comes first, by depth alone, and then only what
 * is seen is worked out. The first is drawn a hair further off, for the two programs' sums to differ in their last figure.
 */
function depthOnly(at: N): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ side: 2, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 0.5, polygonOffsetUnits: 2 });
  m.positionNode = at;
  return m;
}

/**
 * The sine of an angle however small. A graphics card may be wrong by a fixed amount (WebGPU allows 1/2048), which is
 * nothing on a ball and everything on a ringworld: a tile of its rim wall turns through a hundred-thousandth of a radian,
 * and came out narrower than its place, with sky between it and the next.
 */
const fineSin = (x: N): N => select(abs(x).lessThan(0.1), x.mul(x.mul(x).mul(x.mul(x).div(20).oneMinus()).div(6).oneMinus()), sin(x));

function tileMaterial(u: Set): [MeshBasicNodeMaterial, MeshBasicNodeMaterial] {
  const a = Array.from({ length: TILE_FLOATS / 4 }, (_, i) => row("tile", i)) as N[];
  const g: N = positionGeometry;
  // From the tile's middle: how far round and along, by angles between, so nothing large is ever subtracted.
  const place = (Fn as N)(() => {
    const turn = g.x.sub(0.5).mul(a[0].w);
    const run = g.y.sub(0.5).mul(a[2].w);
    const arc = a[3].x.greaterThan(0);
    const s2 = fineSin(run.mul(0.5));
    const less = s2.mul(s2).mul(-2);
    const dr = select(arc, a[3].x.mul(a[3].y.mul(less).sub(a[3].z.mul(fineSin(run)))), a[3].y.mul(run)).toVar();
    const dz = select(arc, a[3].x.mul(a[3].z.mul(less).add(a[3].y.mul(fineSin(run)))), a[3].z.mul(run)).toVar();
    const that: N = cross(a[2].xyz, a[1].xyz).toVar();
    const t2 = fineSin(turn.mul(0.5));
    const back = t2.mul(t2).mul(-2);
    const r = a[1].w.add(dr);
    const flatp = a[0].xyz.add(a[1].xyz.mul(back.mul(r).add(dr))).add(that.mul(fineSin(turn).mul(r))).add(a[2].xyz.mul(dz)).toVar();
    // A skirt under each edge hides the hair's breadth between a tile and a finer one beside it.
    // The inside's is only as deep as its flat pieces need: any deeper it comes out through a thin shell and shows as bright dashes.
    const turns = max(a[0].w, select(arc, abs(a[2].w), 0));
    return flatp.sub(ways().n.mul(g.z).mul(a[6].x.mul(select(a[3].w.lessThan(0), turns.mul(0.001).min(0.02), 0.02))));
  });
  const ways = () => {
    const turn = g.x.sub(0.5).mul(a[0].w);
    const run = g.y.sub(0.5).mul(a[2].w);
    const arc = a[3].x.greaterThan(0);
    const that: N = cross(a[2].xyz, a[1].xyz);
    const rh = a[1].xyz.mul(cos(turn)).add(that.mul(fineSin(turn)));
    const th: N = that.mul(cos(turn)).sub(a[1].xyz.mul(fineSin(turn)));
    const [c, s]: [N, N] = [a[3].y.mul(cos(run)).sub(a[3].z.mul(fineSin(run))), a[3].z.mul(cos(run)).add(a[3].y.mul(fineSin(run)))];
    const b: N = select(arc, rh.mul(s.negate()).add(a[2].xyz.mul(c)), rh.mul(a[3].y).add(a[2].xyz.mul(a[3].z)));
    const r = a[1].w.add(select(arc, a[3].x.mul(c.sub(a[3].y)), a[3].y.mul(run)));
    // Metres of hull to a metre of plot: squares narrow towards a pole.
    return { t: th.mul(max(r, 1e-3).mul(a[0].w).div(a[6].x)), b, n: cross(th, b).mul(a[3].w) };
  };
  const m = new MeshBasicNodeMaterial({ side: 2 });
  const p: N = varying(place());
  const w = ways();
  const [t, b, n]: [N, N, N] = [varying(w.t), varying(w.b), varying(w.n)];
  const uvv: N = varying(g.xy);
  const [k, l, d, e, up, last]: N[] = [a[4], a[5], a[6], a[7], a[8], a[9]].map(flat);
  m.positionNode = place();
  const first = depthOnly(place());
  const standsAt = standFn(u, "hullStandsT");
  const holes = () => {
    // A face is never seen from behind: a shell's two are nearer each other than the depths of a picture can tell.
    Discard(dot(normalize(p), normalize(n)).greaterThan(0.02));
    // Where the hull is cut away nothing is drawn: what is carved there is its own sheets.
    If(last.w.lessThan(-0.5), () => {
      Loop(MAX_CARVED, ({ i }: { i: N }) => {
        const o = uint(i).mul(uint(4)).toVar();
        const [ha, hb, hc]: [N, N, N] = [u.holes.element(o).toVar(), u.holes.element(o.add(uint(1))).toVar(), u.holes.element(o.add(uint(2))).toVar()];
        If(ha.w.greaterThan(0), () => {
          const from = p.sub(ha.xyz).toVar();
          const across = dot(from, hb.xyz).toVar();
          const flatv = from.sub(hb.xyz.mul(across)).toVar();
          const slot = abs(across).lessThan(ha.w).and(dot(normalize(flatv), hc.xyz).greaterThanEqual(hc.w));
          Discard(select(hb.w.lessThan(0.5), length(from).lessThan(ha.w), slot));
        });
      });
    });
  };
  first.fragmentNode = (Fn as N)(() => (holes(), vec4(0, 0, 0, 1)))();
  m.fragmentNode = (Fn as N)(() => {
    holes();
    const at = l.xy.add(uvv.mul(l.z)).clamp(0, 0.9999999).toVar();
    const key = keyOf(k.x, k.y).toVar();
    const zone = keyOf(k.z, k.w).toVar();
    const tone = d.z.toVar();
    const ranks = e.toVar();
    const left = l.w.toVar();
    // Down from a tile wider than a plot to the plot this pixel is on, as hull-tiles.ts goes down to it.
    Loop(STEPS, () => {
      If(left.lessThan(0.5), () => void Break());
      at.mulAssign(2);
      const which: N = floor(at).toVar();
      at.subAssign(which);
      key.assign(CARD_H.child(key, which.x, which.y));
      tone.addAssign(toneOf(CARD_H, key));
      left.subAssign(1);
      const cut: N = min(left, 3);
      ranks.assign(vec4(select(which.x.lessThan(0.5), ranks.x, cut), select(which.x.lessThan(0.5), cut, ranks.y), select(which.y.lessThan(0.5), ranks.z, cut), select(which.y.lessThan(0.5), cut, ranks.w)));
      If(left.greaterThan(1.5), () => void zone.assign(key));
    });
    const smoothOnes = last.z;
    const upTo = [up.x, up.y, up.z, up.w, last.x, last.y, float(2)];
    const district = select(smoothOnes.greaterThan(0.5), float(MAX_DISTRICTS), districtOf(CARD_H, key, zone, upTo)).toVar();
    const nn = normalize(n).toVar();
    const zero = float(0);
    return vec4(skin(u, standsAt, { p, t, b, n: nn, face: nn, ft: t, fb: b, key, at: at.mul(d.y), side: d.y, ranks, district, tone, under: zero, tall: zero, seed: zero, wall: zero, top: zero, along: zero, horizon: d.w, part: last.w }), 1);
  })();
  return [m, first];
}

function blockMaterial(u: Set): [MeshBasicNodeMaterial, MeshBasicNodeMaterial] {
  const a = Array.from({ length: BLOCK_FLOATS / 4 }, (_, i) => row("block", i)) as N[];
  const g: N = positionGeometry;
  const f: N = normalGeometry;
  const out = normalize(cross(a[1].xyz, a[2].xyz)).mul(a[6].w);
  const x = g.x.mul(2).mul(a[1].w);
  const y = g.y.mul(2).mul(a[2].w);
  const under = float(0.5).sub(g.z).mul(a[3].z);
  const stood: N = a[0].xyz.add(a[1].xyz.mul(x)).add(a[2].xyz.mul(y)).sub(out.mul(under));
  const looks: N = normalize(normalize(a[1].xyz).mul(f.x).add(normalize(a[2].xyz).mul(f.y)).add(out.mul(f.z)));
  // A face seen from behind is folded to nothing: along the edge it shares with a face that is seen, the two are as deep as
  // each other and it would show through in dots.
  const placed: N = select(dot(stood, looks).greaterThan(0), a[0].xyz, stood);
  const m = new MeshBasicNodeMaterial({ side: 2 });
  m.positionNode = placed;
  // An edge's pixel can have its middle just off the face: taken as it falls it would read the way beside the block, a dark
  // dot on the edge, so it is held to the block.
  const within: N = flat(vec4(a[3].xy.sub(vec2(a[1].w, a[2].w).mul(0.9995)), a[3].xy.add(vec2(a[1].w, a[2].w).mul(0.9995))));
  const [p, at, low]: [N, N, N] = [varying(placed), clamp(varying(a[3].xy.add(vec2(x, y))), within.xy, within.zw), clamp(varying(under), 0, flat(a[3].z))];
  const way = varying(select(abs(f.x).greaterThan(0.5), y.mul(length(a[2].xyz)).add(a[2].w), x.mul(length(a[1].xyz)).add(a[1].w)));
  const [t, b, k, ranks, last]: N[] = [vec4(a[1].xyz, a[0].w), vec4(a[2].xyz, a[3].z), a[4], a[5], a[6]].map(flat);
  const n: N = flat(vec4(out, a[3].w));
  const face: N = flat(vec4(looks, float(1).sub(abs(f.z))));
  const ft: N = flat(select(abs(f.x).greaterThan(0.5), normalize(a[2].xyz), normalize(a[1].xyz)));
  const standsAt = standFn(u, "hullStandsB");
  m.fragmentNode = (Fn as N)(() => vec4(skin(u, standsAt, { p, t: t.xyz, b: b.xyz, n: n.xyz, face: face.xyz, ft: select(face.w.greaterThan(0.5), ft, t.xyz), fb: select(face.w.greaterThan(0.5), n.xyz.negate(), b.xyz), key: keyOf(k.x, k.y), at, side: t.w, ranks, district: k.z, tone: k.w, under: low, tall: b.w, seed: fract(last.x.add(face.x.mul(0.31)).add(face.y.mul(0.17)).abs()), wall: face.w, top: n.w, along: way, horizon: last.y, part: last.z }), 1))();
  const first = depthOnly(placed);
  first.fragmentNode = vec4(0, 0, 0, 1);
  return [m, first];
}

/** One dressed megastructure in a frame, placed as gpu-space-built.ts places a craft. */
export interface GpuHull {
  id: string;
  shape: HullShape;
  dress: HullDress;
  /** From the eye to its middle, in the drawing's units, whole precision. */
  rel: V3;
  per_m: number;
  /** Its own x, y and z in the drawing's frame. */
  axes: [V3, V3, V3];
  light: SpaceLight;
  sun: V3;
  /** It is built round its star, which lights it from its middle. */
  round_star?: boolean;
  /** Light its skin gives off of its own warmth. */
  heat?: V3;
  /** A ring's floor as a light on its rim walls, as a share of its star's, and its nights (Set.nights). */
  floor?: { light: V3; nights: [number, number, number, number] };
  down: V3;
}
export interface HullDrawer {
  readonly group: Group;
  /** Put these in the picture and let go of any other; how many are drawn. `whole`: work out every block now, however long it takes (a still). */
  set(things: readonly GpuHull[], px_per_rad: number, camera: PerspectiveCamera, whole?: boolean): number;
  /** What the last frame drew. */
  readonly counts: { tiles: number; blocks: number; short: boolean; walk_ms: number };
  dispose(): void;
}

interface Held {
  key: string;
  tiles: HullTiles;
  group: Group;
  u: Set;
  put: (d: Drawn) => void;
  drop: () => void;
}

/**
 * How far from the line of sight the picture's farthest corner is, radians. With a card open beside it the picture is slid
 * over (stage/project.ts `centre`), and one side reaches farther out than the other.
 */
export function farCorner(camera: Pick<PerspectiveCamera, "fov" | "aspect" | "view">): number {
  const v = camera.view?.enabled ? camera.view : null;
  const [x, y] = v ? [1 + (2 * Math.abs(v.offsetX)) / v.fullWidth, 1 + (2 * Math.abs(v.offsetY)) / v.fullHeight] : [1, 1];
  return Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.hypot(camera.aspect * x, y));
}

export function createHulls(tables: HullTables, backend: "webgpu" | "webgl2"): HullDrawer {
  const group = new Group();
  const held = new Map<string, Held>();
  const counts = { tiles: 0, blocks: 0, short: false, walk_ms: 0 };

  function make(t: GpuHull, key: string): Held {
    const w = wear(t.dress, tables);
    const hull = hullOf(t.shape, w, t.dress.features ?? usualFeatures(t.shape, w));
    const tiles = new HullTiles(hull, w.seed, w.districts);
    const table = tiles.districts.flatMap((d) => [new Vector4(d.raise, d.stop, d.port, d.relief), new Vector4(d.cap_m, d.street_m, d.tone, d.rough), new Vector4(d.metal, d.windows, d.lamps, 0)]);
    const holes = Array.from({ length: 4 * MAX_CARVED }, () => new Vector4());
    const u: Set = {
      rows: uniformArray(table, "vec4"),
      holes: uniformArray(holes, "vec4"),
      sun: uniform(new Vector3(1, 0, 0)),
      mid: uniform(new Vector4()),
      down: uniform(new Vector3(0, 0, -1)),
      star: uniform(1),
      world: uniform(new Color(0, 0, 0)),
      pixel: uniform(1e-3),
      colour: uniform(new Color(...w.style.colour)),
      lamp: uniform(new Color(...w.style.lamp)),
      glow: uniform(GLOW),
      heat: uniform(new Vector3()),
      floor: uniform(new Vector3()),
      nights: uniform(new Vector4()),
      worn: uniform(w.worn),
      windows: backend === "webgpu" ? 1 : 0,
    };
    const own = new Group();
    own.matrixAutoUpdate = false;
    const [grid, box] = [tileGrid(), new BoxGeometry(1, 1, 1)];
    // A block's floor is inside the hull.
    box.setIndex([...box.index!.array].slice(0, 30));
    const kinds = [
      { name: "tile", floats: TILE_FLOATS, base: grid, material: tileMaterial(u) },
      { name: "block", floats: BLOCK_FLOATS, base: box, material: blockMaterial(u) },
    ];
    const live = kinds.map((k) => {
      let room = 512;
      const mesh = new Mesh(new BufferGeometry(), k.material[0]);
      const first = new Mesh(mesh.geometry, k.material[1]);
      first.renderOrder = -1;
      mesh.frustumCulled = first.frustumCulled = false;
      const build = () => {
        mesh.geometry.dispose();
        const geo = new InstancedBufferGeometry();
        geo.setIndex(k.base.index);
        for (const [name, at] of Object.entries(k.base.attributes)) if (name !== "uv") geo.setAttribute(name, at as BufferAttribute);
        const r = rows(k.name, k.floats, room);
        r.put(geo);
        mesh.geometry = first.geometry = geo;
        return { geo, data: r.data };
      };
      let at = build();
      own.add(first, mesh);
      return {
        put(from: Float32Array, count: number) {
          if (count > room) {
            while (room < count) room *= 2;
            at = build();
          }
          (at.data.array as Float32Array).set(from.subarray(0, count * k.floats));
          at.data.clearUpdateRanges();
          at.data.addUpdateRange(0, count * k.floats);
          at.data.needsUpdate = true;
          at.geo.instanceCount = count;
          mesh.visible = first.visible = count > 0;
        },
        drop() {
          mesh.geometry.dispose();
          k.material.forEach((m) => m.dispose());
          k.base.dispose();
        },
      };
    });
    return {
      key,
      tiles,
      group: own,
      u,
      put(d) {
        live[0]!.put(d.tiles, d.tile_count);
        live[1]!.put(d.blocks, d.block_count);
      },
      drop: () => live.forEach((l) => l.drop()),
    };
  }

  const [look, basis] = [new Vector3(), new Matrix4()];
  return {
    group,
    counts,
    set(things, px_per_rad, camera, whole = false) {
      group.clear();
      const ids = new Set(things.map((t) => t.id));
      for (const [id, h] of held) if (!ids.has(id)) (h.drop(), held.delete(id));
      Object.assign(counts, { tiles: 0, blocks: 0, short: false, walk_ms: 0 });
      camera.getWorldDirection(look);
      const half = farCorner(camera);
      for (const t of things) {
        const key = JSON.stringify([t.shape, t.dress]);
        let h = held.get(t.id);
        if (h && h.key !== key) (h.drop(), (h = undefined));
        if (!h) held.set(t.id, (h = make(t, key)));
        const into = (v: readonly number[]): V3 => t.axes.map((a) => a[0] * v[0]! + a[1] * v[1]! + a[2] * v[2]!) as V3;
        const at = into(t.rel).map((v) => -v / t.per_m) as V3;
        const t0 = performance.now();
        const lim = HULL_LIMITS[backend];
        const d = h.tiles.draw({ at, forward: into(look.toArray()), half, px_per_rad }, whole ? { ...lim, budget_ms: 1e9 } : lim);
        counts.walk_ms += performance.now() - t0;
        h.put(d);
        counts.tiles += d.tile_count;
        counts.blocks += d.block_count;
        counts.short ||= d.short;
        const { u } = h;
        h.tiles.hull.carved.forEach((c, i) => {
          const a = u.holes.array as Vector4[];
          a[4 * i]!.set(c.c[0] - at[0], c.c[1] - at[1], c.c[2] - at[2], d.cut[i] ? c.half : 0);
          a[4 * i + 1]!.set(...c.n, c.kind === "slot" ? 1 : 0);
          a[4 * i + 2]!.set(...c.mid, c.cos);
          a[4 * i + 3]!.set(c.lip, 0, 0, 0);
        });
        u.sun.value.set(...into(t.sun)).normalize();
        u.mid.value.set(-at[0], -at[1], -at[2], t.round_star ? 1 : 0);
        u.down.value.set(...into(t.down)).normalize();
        u.star.value = t.light.star;
        u.heat.value.set(...(t.heat ?? [0, 0, 0]));
        u.floor.value.set(...(t.floor?.light ?? [0, 0, 0]));
        u.nights.value.set(...(t.floor?.nights ?? [0, 0, 0, 0]));
        u.world.value.setRGB(...t.light.world);
        u.pixel.value = 1 / px_per_rad;
        basis.makeBasis(new Vector3(...t.axes[0]), new Vector3(...t.axes[1]), new Vector3(...t.axes[2])).scale(look.setScalar(t.per_m));
        camera.getWorldDirection(look);
        h.group.matrix.copy(basis);
        h.group.matrixWorldNeedsUpdate = true;
        group.add(h.group);
      }
      return things.length;
    },
    dispose() {
      group.clear();
      for (const h of held.values()) h.drop();
      held.clear();
    },
  };
}
