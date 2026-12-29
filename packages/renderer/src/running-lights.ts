// A ship's running lights, put where its own shape says, by the rules aircraft fly by (Alex, 29 Dec 2026: "use plane
// standards they look like xmas trees with so much red and green. top white? bottom orange beacon??", "long vehicles will
// get more", "have more of all - not full rows unless lighta=max"). A set is red to port and green to starboard, each seen
// only from its own side, a white beacon flashing above and an orange one below. A ship has one white light aft, and a set
// for each stretch of its length with a steady white light between two sets, so no side is ever a row of one colour.
// Nothing is placed by hand: turned up, the slider sets them closer; full on, it adds whole rows of small markers. Each
// sits on the hull where a line from outside first meets it.
// Colours, arcs, light and flashes: US 14 CFR 25.1385 to 25.1401 (position and anticollision lights), but for the orange,
// which is Alex's: those rules have beacons red or white.
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { partShapes } from "./builder-shapes.ts";
import type { LightNumbers } from "./lights.ts";
import { isEnvelope, type BuildRecipe, type PlacedPart } from "./ship-build.ts";

type V3 = [number, number, number];

/** A lamp on a ship, in the build's frame: the part it is on, and how it burns. */
export interface ShipLamp extends LightNumbers {
  key: string;
  at: V3;
  /** Which way the hull it is fixed to faces there, where that is known. */
  out?: V3;
  /** Flashes once in this many seconds, lit for `lit` of it (half when not given). Absent: steady. */
  flash_s?: number;
  lit?: number;
  /** It is seen only from this arc round the ship: its middle and its half, degrees from the nose toward port. Absent: all round. */
  arc?: { mid_deg: number; half_deg: number };
}

/** The slider's place for the plain set, and where a ship that says nothing stands. */
export const SIMPLE_LIGHTS = 0.1;

// How each burns (fudge register, MS3-running-lights): the least light the rules ask for, sent out evenly. 40 candelas for
// the red and the green, 20 for the white aft and 400 for a beacon are 500, 250 and 5,000 lumens all round.
const RED_NM = 625;
const GREEN_NM = 525;
const ORANGE_NM = 590;
const ROUND = { beam_deg: 180 };
/** The arcs of 25.1387: from dead ahead round to 110 degrees on each side, and 70 to each side of dead astern. */
const PORT = { ...ROUND, flux_lm: 500, colour_nm: RED_NM, arc: { mid_deg: 55, half_deg: 55 } };
const STARBOARD = { ...ROUND, flux_lm: 500, colour_nm: GREEN_NM, arc: { mid_deg: -55, half_deg: 55 } };
const STERN = { ...ROUND, flux_lm: 250, arc: { mid_deg: 180, half_deg: 70 } };
/** 43 flashes a minute: the rule is 40 to 100. */
const BEAT = { ...ROUND, flux_lm: 5000, flash_s: 1.4 };
const ABOVE = { ...BEAT, lit: 0.12 };
const BELOW = { ...BEAT, colour_nm: ORANGE_NM, lit: 0.25 };
const ALONG: LightNumbers = { ...ROUND, flux_lm: 250 };
const MARKER: LightNumbers = { ...ROUND, flux_lm: 60, colour_k: 4500 };
const TIP: LightNumbers = { ...ROUND, flux_lm: 150, colour_k: 4500 };

/** From this long a ship has a second set, and another for about each so many metres; the slider sets them up to so many times closer. */
const LONG_M = 50;
const SET_M = 80;
const SETS = 8;
const CLOSER = 3;
/** Turned right up: a marker about this often along the ship, m, and no more stations than this. */
const MARKER_M = 1.5;
const STATIONS = 24;
/** The clock angle of the side lights: a little above the middle, clear of the windows and the name. */
const SIDE = 72;
/** The clock angles the marker rows run along, full on: clear of the windows and the name. */
const ROWS = [60, 300, 120, 240, 0, 180];

/** What a light may be fixed to: the ship's body, not its panels, engines, feet, frames or its other lights. */
const BODY = new Set(["stage", "tank", "habitat", "node", "power", "bay", "deck", "pod", "shell", "store", "sensor"]);
const isPanel = (q: PlacedPart) => q.part.kind === "radiator" || q.part.kind === "solar" || q.part.kind === "wing";

/** How far up the slider a build stands: its own setting, or the plain set for a craft with engines. */
export const lightsSetting = (recipe: Pick<BuildRecipe, "running_lights">, placed: readonly PlacedPart[]): number =>
  Math.max(0, Math.min(1, recipe.running_lights ?? (placed.some((q) => q.part.kind === "engine") ? SIMPLE_LIGHTS : 0)));

/** The lights of a build at a setting, 0 (none) to 1 (as many as fit). */
export function runningLights(placed: readonly PlacedPart[], setting: number): ShipLamp[] {
  if (!(setting > 0)) return [];
  const paint = new MeshBasicMaterial({ side: DoubleSide });
  const body: Mesh[] = [];
  const tips: ShipLamp[] = [];
  const [lo, hi] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)];
  for (const q of placed) {
    if (q.built.unlit) continue;
    const panel = isPanel(q);
    if (!panel && (!BODY.has(q.part.kind) || (q.part.kind === "shell" && q.part.shape.hint === "panel"))) continue;
    if (panel && setting <= SIMPLE_LIGHTS) continue;
    const pieces = partShapes(q, 12);
    if (panel) {
      // Its tip: the corner furthest from the ship's line.
      let far = -1;
      let at: V3 = [0, 0, 0];
      for (const p of pieces) {
        const pos = p.geometry.attributes.position!;
        for (let i = 0; i < pos.count; i++) {
          const r = Math.hypot(pos.getY(i), pos.getZ(i));
          if (r > far + 1e-6) (far = r), (at = [pos.getX(i), pos.getY(i), pos.getZ(i)]);
        }
      }
      tips.push({ key: q.key, at, ...TIP });
    } else
      for (const p of pieces) {
        p.geometry.computeBoundingBox();
        lo.min(p.geometry.boundingBox!.min);
        hi.max(p.geometry.boundingBox!.max);
        const m = new Mesh(p.geometry, paint);
        m.userData.key = q.key;
        body.push(m);
      }
    if (panel) for (const p of pieces) p.geometry.dispose();
  }
  if (!body.length) return [];
  const reach = 2 * Math.max(hi.y, -lo.y, hi.z, -lo.z, 1);
  const long = hi.x - lo.x;
  const ray = new Raycaster();
  /** Where a line coming in from outside first meets the ship, a hand's width off it. */
  const meet = (from: Vector3, way: Vector3): Pick<ShipLamp, "key" | "at" | "out"> | null => {
    ray.set(from, way);
    const hit = ray.intersectObjects(body, false)[0];
    if (!hit) return null;
    const face = hit.face!.normal.clone();
    if (face.dot(way) > 0) face.negate();
    return { key: hit.object.userData.key as string, at: hit.point.addScaledVector(way, -0.05).toArray() as V3, out: face.toArray() as V3 };
  };
  const beside = (x: number, clock_deg: number) => {
    // A touch off the hour, so that a line never runs along the seam between two faces and slips through.
    const a = ((clock_deg + 0.4) * Math.PI) / 180;
    const out = new Vector3(0, Math.sin(a), Math.cos(a));
    return meet(out.clone().multiplyScalar(reach).setX(x), out.negate());
  };
  const out: ShipLamp[] = [];
  const put = (hit: ReturnType<typeof meet>, lamp: Omit<ShipLamp, "key" | "at" | "out">) => {
    if (hit) out.push({ ...hit, ...lamp });
  };
  const LOOKS = 8;
  const more = Math.max(0, setting - SIMPLE_LIGHTS) / (1 - SIMPLE_LIGHTS);
  // Only a craft that goes somewhere has a left, a right and a stern: a station has beacons and white lights alone.
  const flies = placed.some((q) => q.part.kind === "engine" && !q.built.unlit);
  // The white one as far aft as there is hull to fix it to.
  if (flies)
    for (let i = 0; i < 4 * LOOKS; i++) {
      const hit = beside(lo.x + ((i + 0.5) / (4 * LOOKS)) * long, 0);
      if (!hit) continue;
      put(hit, STERN);
      break;
    }
  const usual = long < LONG_M ? 1 : Math.max(2, Math.min(SETS, Math.round(long / SET_M)));
  const sets = Math.round(usual * (1 + (CLOSER - 1) * more));
  const held = placed.find(isEnvelope);
  // On an envelope the name is across the middle, back and front: no beacon sits on it.
  const named = (x: number) => !!held && Math.abs(x - (held.x0 + held.part.shape.length_m / 2)) < 0.4 * held.part.shape.radius_m;
  /** Hull on both sides at once, in the middle half of a stretch: where it is widest, or nearest the middle. */
  const both = (mid: number, clocks: readonly [number, number], widest: boolean) => {
    let best: { hits: [ReturnType<typeof meet>, ReturnType<typeof meet>]; worth: number } | null = null;
    for (let i = 0; i <= LOOKS; i++) {
      const off = i / LOOKS - 0.5;
      const x = lo.x + ((mid + off / 2) / sets) * long;
      if (!widest && named(x)) continue;
      const [a, b] = [beside(x, clocks[0]), beside(x, clocks[1])];
      if (!a || !b) continue;
      const worth = widest ? Math.round((a.at[1] - b.at[1]) * 20) - Math.abs(off) : -Math.abs(off);
      if (!best || worth > best.worth) best = { hits: [a, b], worth };
    }
    return best?.hits ?? [null, null];
  };
  const sides = [SIDE, 360 - SIDE] as const;
  for (let s = 0; s < sets; s++) {
    if (flies) {
      const [port, starboard] = both(s + 0.5, sides, true);
      put(port, PORT);
      put(starboard, STARBOARD);
    }
    const [above, below] = both(s + 0.5, [0, 180], false);
    put(above, ABOVE);
    put(below, BELOW);
    if (s || !flies) for (const hit of both(s, sides, false)) put(hit, ALONG);
  }
  if (more > 0) out.push(...tips);
  if (setting >= 1) {
    const stations = Math.max(2, Math.round(Math.max(3, Math.min(STATIONS, long / MARKER_M))));
    for (let i = 0; i < stations; i++)
      for (const c of ROWS) {
        // Every third in the colour of its side: a row is mostly white, as is the whole ship.
        const nm = i % 3 !== 1 ? null : c === 180 ? ORANGE_NM : !flies || c === 0 ? null : c < 180 ? RED_NM : GREEN_NM;
        put(beside(lo.x + ((i + 0.5) / stations) * long, c), nm ? { ...ROUND, flux_lm: MARKER.flux_lm, colour_nm: nm } : MARKER);
      }
  }
  for (const m of body) m.geometry.dispose();
  paint.dispose();
  return out;
}

/** The lights a ship's own light parts carry, in the build's frame. */
export function partLamps(placed: readonly PlacedPart[]): ShipLamp[] {
  return placed.filter((q) => q.part.light).map((q) => {
    const l = q.part.light!;
    return { key: q.key, at: q.c ? ([...q.c] as V3) : [q.x0 + q.part.shape.length_m / 2, q.y, q.z], flux_lm: l.flux_lm, beam_deg: l.beam_deg, ...(l.colour_k !== undefined ? { colour_k: l.colour_k } : {}), ...(l.flash_s ? { flash_s: l.flash_s } : {}) };
  });
}

/** The edge of a lamp's arc, degrees: it fades over this, so none snaps on. */
const EDGE_DEG = 4;

/** How much of a lamp is seen, 0 to 1, from a way off it in the build's frame (x to the nose, y to port). */
export function shownFrom(l: Pick<ShipLamp, "arc">, [x, y]: readonly [number, number, ...number[]]): number {
  if (!l.arc) return 1;
  const off = Math.abs(((((Math.atan2(y, x) * 180) / Math.PI - l.arc.mid_deg) % 360) + 540) % 360 - 180);
  return Math.max(0, Math.min(1, (l.arc.half_deg + EDGE_DEG / 2 - off) / EDGE_DEG));
}

/** Whether a flashing lamp is lit at a moment, and how long until that changes, s. Null time (reduced motion): steady. */
export function beatAt(l: Pick<ShipLamp, "flash_s" | "lit">, t_s: number | null): { on: boolean; left_s: number } {
  if (!l.flash_s || t_s === null) return { on: true, left_s: Infinity };
  const x = t_s / l.flash_s - Math.floor(t_s / l.flash_s);
  const lit = l.lit ?? 0.5;
  return x < lit ? { on: true, left_s: (lit - x) * l.flash_s } : { on: false, left_s: (1 - x) * l.flash_s };
}
