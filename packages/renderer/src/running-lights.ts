// A ship's running lights, put where its own shape says (Alex, 26 Dec 2026: "just a slider to simple running lights to
// many more. save hand placement"; "default to running lights - long ships would have several sets"). Nothing is placed
// by hand: a set is red to port, green to starboard and a red beacon flashing above and below; a ship has one white light
// at its stern, a white strobe at its bow, and a set for each stretch of its length; turned up, rows of small white
// markers and red ones at the tips of its panels. Each sits on the hull where a line from outside first meets it.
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
}

/** The slider's place for the plain set, and where a ship that says nothing stands. */
export const SIMPLE_LIGHTS = 0.1;

// How each burns: authored for the picture (fudge register, MS3-running-lights). Nothing flashes above twice a second.
const RED_NM = 625;
const GREEN_NM = 525;
const ROUND = { beam_deg: 180 };
const PORT: LightNumbers = { ...ROUND, flux_lm: 500, colour_nm: RED_NM };
const STARBOARD: LightNumbers = { ...ROUND, flux_lm: 500, colour_nm: GREEN_NM };
const STERN: LightNumbers = { ...ROUND, flux_lm: 500 };
const BEACON = { ...ROUND, flux_lm: 2000, colour_nm: RED_NM, flash_s: 1.4, lit: 0.35 };
const STROBE = { ...ROUND, flux_lm: 5000, flash_s: 1.4, lit: 0.1 };
const MARKER: LightNumbers = { ...ROUND, flux_lm: 60, colour_k: 4500 };
const TIP: LightNumbers = { ...ROUND, flux_lm: 150, colour_nm: RED_NM };

/** One set of side lights and beacons for about this much ship, m, and no more than this many sets. */
const SET_M = 45;
const SETS = 6;
/** Turned right up: a marker about this often along the ship, m, and no more stations than this. */
const MARKER_M = 1.5;
const STATIONS = 24;
/** The clock angle of the side lights: a little above the middle, clear of the windows and the name. */
const SIDE = 72;
/** The clock angles the marker rows run along, two at first and then six: clear of the windows and the name. */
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
  // The sets: each at the widest place of its stretch, where the side lights stand clear.
  const sets = Math.max(1, Math.min(SETS, Math.round(long / SET_M)));
  const LOOKS = 8;
  let last = -Infinity;
  const held = placed.find(isEnvelope);
  for (let s = 0; s < sets; s++) {
    let best: { x: number; wide: number } | null = null;
    for (let i = 0; i < LOOKS; i++) {
      const x = lo.x + ((s + (i + 0.5) / LOOKS) / sets) * long;
      // Two sets stand at least half a stretch apart.
      if (x - last < (0.5 * long) / sets) continue;
      const hit = beside(x, SIDE);
      if (hit && (!best || hit.at[1] > best.wide + 0.02)) best = { x, wide: hit.at[1] };
    }
    if (!best) continue;
    last = best.x;
    put(beside(best.x, SIDE), PORT);
    put(beside(best.x, 360 - SIDE), STARBOARD);
    // On an envelope the name is across the middle, back and front: no beacon sits on it.
    if (held && Math.abs(best.x - (held.x0 + held.part.shape.length_m / 2)) < 0.4 * held.part.shape.radius_m) continue;
    put(beside(best.x, 0), BEACON);
    put(beside(best.x, 180), BEACON);
  }
  /** On top of the ship, as near one end as there is hull to fix it to. */
  const atEnd = (end: "bow" | "stern") => {
    for (let i = 0; i < 4 * LOOKS; i++) {
      const in_m = ((i + 0.5) / (4 * LOOKS)) * long;
      const hit = beside(end === "bow" ? hi.x - in_m : lo.x + in_m, 0);
      if (hit) return hit;
    }
    return null;
  };
  // At the bow the strobe is on the nose itself, where there is one: the foremost place on the middle line, high or low.
  let nose: ReturnType<typeof meet> = null;
  for (let i = 0; i <= LOOKS; i++) {
    const hit = meet(new Vector3(hi.x + reach, 1e-3, 2e-3 + (i % 2 ? 1 : -1) * (Math.ceil(i / 2) / LOOKS) * (hi.z - lo.z)), new Vector3(-1, 0, 0));
    if (hit && (!nose || hit.at[0] > nose.at[0] + 1e-3)) nose = hit;
  }
  put(nose ?? atEnd("bow"), STROBE);
  put(atEnd("stern"), STERN);
  const more = (setting - SIMPLE_LIGHTS) / (1 - SIMPLE_LIGHTS);
  if (more > 0) {
    out.push(...tips);
    const stations = Math.max(2, Math.round(more * Math.max(3, Math.min(STATIONS, long / MARKER_M))));
    const rows = ROWS.slice(0, more < 0.4 ? 2 : more < 0.75 ? 4 : 6);
    for (let i = 0; i < stations; i++) for (const c of rows) put(beside(lo.x + ((i + 0.5) / stations) * long, c), MARKER);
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

/** Whether a flashing lamp is lit at a moment, and how long until that changes, s. Null time (reduced motion): steady. */
export function beatAt(l: Pick<ShipLamp, "flash_s" | "lit">, t_s: number | null): { on: boolean; left_s: number } {
  if (!l.flash_s || t_s === null) return { on: true, left_s: Infinity };
  const x = t_s / l.flash_s - Math.floor(t_s / l.flash_s);
  const lit = l.lit ?? 0.5;
  return x < lit ? { on: true, left_s: (lit - x) * l.flash_s } : { on: false, left_s: (1 - x) * l.flash_s };
}
