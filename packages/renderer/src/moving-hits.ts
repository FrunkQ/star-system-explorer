// What would hit what as a ship turns or changes shape (CW1), for any part that moves: a section spinning on the rest,
// two turning about lines of their own, a wing or a leg folding, a half let out on a cable. A word about each, never a
// refusal. Turning: a part that goes all the way round fills the ring it sweeps, so two parts meet at some moment when
// their pictures about the line, how far along it and how far out, lie over each other, and that is what is compared.
// Changing shape: the parts' own surfaces are tried against each other on the way. Drawing only: no figure reads it.
import { Matrix4, Vector3 } from "three";
import { stateName, turns, type ShipState } from "../../ui-contract/src/index.ts";
import { buildPieces, type PlacedPart } from "./ship-build.ts";
import { shipMesh } from "./ship-mesh.ts";
import { sectionId, shipPose, type ShipPose, type TurningSection } from "./ship-states.ts";

export interface MovingHit {
  /** The state it happens in, or on the way to. */
  state: string;
  /** What moves, and what it would hit, by build key. */
  a: string[];
  b: string[];
  words: string;
}

type Tris = Float64Array;
const meshes = new WeakMap<PlacedPart, Tris>();
/** A part's surface as built, nine numbers a triangle. */
function trisOf(q: PlacedPart): Tris {
  let t = meshes.get(q);
  if (!t) {
    const out: number[] = [];
    for (const b of Object.values(shipMesh({ pieces: buildPieces([q]) }, { segments: 12, panel_m: 5 }).surfaces))
      for (const i of b?.indices ?? []) out.push(b!.positions[3 * i]!, b!.positions[3 * i + 1]!, b!.positions[3 * i + 2]!);
    meshes.set(q, (t = new Float64Array(out)));
  }
  return t;
}
const movedBy = (t: Tris, m: Matrix4 | undefined): Tris => {
  if (!m) return t;
  const out = new Float64Array(t.length);
  const v = new Vector3();
  for (let i = 0; i < t.length; i += 3) v.set(t[i]!, t[i + 1]!, t[i + 2]!).applyMatrix4(m).toArray(out, i);
  return out;
};

type Line = Pick<TurningSection, "axis" | "centre">;
const sameLine = (a: Line, b: Line): boolean => {
  const [k, d] = [new Vector3(...a.axis), new Vector3(...b.centre).sub(new Vector3(...a.centre))];
  return Math.abs(k.dot(new Vector3(...b.axis))) > 1 - 1e-9 && d.addScaledVector(k, -d.dot(k)).length() < 1e-6;
};

/** A part's picture about a line: the cells it fills, by how far along and how far out. */
interface Ring {
  cells: Set<number>;
  lo: [number, number];
  hi: [number, number];
}
const WIDE = 1 << 20;
function ringOf(all: readonly Tris[], line: Line, h: number): Ring {
  const [k, c] = [line.axis, line.centre];
  const cells = new Set<number>();
  const lo: [number, number] = [Infinity, Infinity];
  const hi: [number, number] = [-Infinity, -Infinity];
  const e = [0, 0, 0, 0, 0, 0];
  for (const t of all)
    for (let i = 0; i < t.length; i += 9) {
      for (let j = 0; j < 6; j++) e[j] = t[i + 3 + j]! - t[i + (j % 3)]!;
      const longest = Math.max(Math.hypot(e[0]!, e[1]!, e[2]!), Math.hypot(e[3]!, e[4]!, e[5]!), Math.hypot(e[3]! - e[0]!, e[4]! - e[1]!, e[5]! - e[2]!));
      const n = Math.max(1, Math.ceil(longest / h));
      for (let u = 0; u <= n; u++)
        for (let v = 0; u + v <= n; v++) {
          const x = t[i]! + (u * e[0]! + v * e[3]!) / n - c[0];
          const y = t[i + 1]! + (u * e[1]! + v * e[4]!) / n - c[1];
          const z = t[i + 2]! + (u * e[2]! + v * e[5]!) / n - c[2];
          const s = x * k[0] + y * k[1] + z * k[2];
          const a = Math.floor(s / h);
          const r = Math.floor(Math.sqrt(Math.max(0, x * x + y * y + z * z - s * s)) / h);
          cells.add(a * WIDE + r);
          lo[0] = Math.min(lo[0], a), hi[0] = Math.max(hi[0], a), lo[1] = Math.min(lo[1], r), hi[1] = Math.max(hi[1], r);
        }
    }
  return { cells, lo, hi };
}
/** Whether two pictures lie over each other and do not only touch: a cell of both that is inside one of them, or where
 * a thin one runs across another. */
function over(a: Ring, b: Ring): boolean {
  if (a.lo[0] > b.hi[0] || b.lo[0] > a.hi[0] || a.lo[1] > b.hi[1] || b.lo[1] > a.hi[1]) return false;
  const [few, many] = a.cells.size < b.cells.size ? [a.cells, b.cells] : [b.cells, a.cells];
  const along = (s: ReadonlySet<number>, c: number) => s.has(c - WIDE) && s.has(c + WIDE);
  const out = (s: ReadonlySet<number>, c: number) => s.has(c - 1) && s.has(c + 1);
  const inside = (s: ReadonlySet<number>, c: number) => along(s, c) && out(s, c) && along(s, c - 1) && along(s, c + 1);
  for (const c of few) if (many.has(c) && (inside(few, c) || inside(many, c) || (along(few, c) && out(many, c)) || (out(few, c) && along(many, c)))) return true;
  return false;
}

/** The turning sections that carry a part, the outermost first. */
function carriers(pose: ShipPose, going: ReadonlySet<number>, key: string): number[] {
  const out: number[] = [];
  for (let i = pose.turnsWith.get(key) ?? null; i !== null && out.length < pose.sections.length; i = pose.sections[i]!.within) if (going.has(i)) out.unshift(i);
  return out;
}
const PHASES = 36;
/** A part's surface at every place these sections carry it to, the innermost turned first. */
function carriedRound(t: Tris, pose: ShipPose, chain: readonly number[]): Tris[] {
  let all = [t];
  for (const i of [...chain].reverse()) {
    const { axis, centre } = pose.sections[i]!;
    const to = new Matrix4().makeTranslation(...centre);
    const back = new Matrix4().makeTranslation(-centre[0], -centre[1], -centre[2]);
    all = Array.from({ length: PHASES }, (_, n) => to.clone().multiply(new Matrix4().makeRotationAxis(new Vector3(...axis), (2 * Math.PI * n) / PHASES)).multiply(back)).flatMap((m) => all.map((x) => movedBy(x, m)));
  }
  return all;
}

const clipped = (a: PlacedPart, b: PlacedPart) => a.built.on === b.key || b.built.on === a.key;

/** What hits as a state's sections turn: the pairs, by the section that moves. */
function turnHits(placed: readonly PlacedPart[], s: ShipState, h: number): [string, string][] {
  const pose = shipPose(placed, s, s, 1);
  const spins = new Map((s.sections ?? []).map((x) => [sectionId(x), x.spin]));
  const going = new Set(pose.sections.flatMap((x, i) => (turns(spins.get(x.id)) ? [i] : [])));
  if (!going.size) return [];
  const here = placed.filter((q) => !pose.gone.has(q.key));
  const chains = new Map(here.map((q) => [q.key, carriers(pose, going, q.key)]));
  const tris = new Map(here.map((q) => [q.key, movedBy(trisOf(q), pose.moved.get(q.key))]));
  const rings = new Map<string, Ring>();
  const ring = (key: string, chain: readonly number[], about: number): Ring => {
    // About its own line a section's turn changes nothing in the picture.
    const inner = chain.length && sameLine(pose.sections[chain[0]!]!, pose.sections[about]!) ? chain.slice(1) : chain;
    const id = `${key}|${inner.join()}|${about}`;
    let r = rings.get(id);
    if (!r) rings.set(id, (r = ringOf(carriedRound(tris.get(key)!, pose, inner), pose.sections[about]!, h)));
    return r;
  };
  const out: [string, string][] = [];
  for (let i = 0; i < here.length; i++)
    for (let j = i + 1; j < here.length; j++) {
      const [p, q] = [here[i]!, here[j]!];
      let [a, b] = [chains.get(p.key)!, chains.get(q.key)!];
      let same = 0;
      while (same < a.length && a[same] === b[same]) same++;
      (a = a.slice(same)), (b = b.slice(same));
      // Joined face to face they run in a bearing there.
      if ((!a.length && !b.length) || clipped(p, q)) continue;
      const about = (a[0] ?? b[0])!;
      if (over(ring(p.key, a, about), ring(q.key, b, about))) out.push(a.length ? [p.key, q.key] : [q.key, p.key]);
    }
  return out;
}

const boxOf = (t: Tris) => {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < t.length; i++) (b[i % 3] = Math.min(b[i % 3]!, t[i]!)), (b[3 + (i % 3)] = Math.max(b[3 + (i % 3)]!, t[i]!));
  return b;
};
const apart = (a: readonly number[], b: readonly number[]) => [0, 1, 2].some((i) => a[i]! > b[i + 3]! || b[i]! > a[i + 3]!);
/** Whether an edge of one surface goes through a face of the other (Möller and Trumbore's test, each edge as a ray). */
function through(a: Tris, b: Tris, near: readonly number[]): boolean {
  const [o, d, p, q, s, e, f] = Array.from({ length: 7 }, () => new Vector3());
  for (let i = 0; i < a.length; i += 9)
    for (let j = 0; j < 3; j++) {
      o!.fromArray(a, i + 3 * j);
      d!.fromArray(a, i + 3 * ((j + 1) % 3)).sub(o!);
      if ([0, 1, 2].some((n) => Math.max(o!.getComponent(n), o!.getComponent(n) + d!.getComponent(n)) < near[n]! || Math.min(o!.getComponent(n), o!.getComponent(n) + d!.getComponent(n)) > near[n + 3]!)) continue;
      for (let k = 0; k < b.length; k += 9) {
        s!.fromArray(b, k);
        e!.fromArray(b, k + 3).sub(s!), f!.fromArray(b, k + 6).sub(s!);
        p!.crossVectors(d!, f!);
        const det = e!.dot(p!);
        if (Math.abs(det) < 1e-12) continue;
        s!.subVectors(o!, s!);
        const u = s!.dot(p!) / det;
        if (u < 0 || u > 1) continue;
        q!.crossVectors(s!, e!);
        const v = d!.dot(q!) / det;
        const t = f!.dot(q!) / det;
        if (v >= 0 && u + v <= 1 && t > 0 && t < 1) return true;
      }
    }
  return false;
}
/** The cable let out in a state, over all its mounts, metres. */
const letOut = (s: ShipState | null) => Object.values(s?.mounts ?? {}).reduce((m, x) => m + (typeof x === "object" ? x.let_out_m : 0), 0);
/** The legs of a change: what folds does so while the halves stand furthest apart, before they are drawn in or after
 * they are let out, as a crew would do it. */
function legsOf(a: ShipState | null, b: ShipState): [ShipState | null, ShipState][] {
  const [x, y] = [letOut(a), letOut(b)];
  if (x === y) return [[a, b]];
  const { mounts: _m, ...rest } = (y > x ? a : b) ?? { id: b.id };
  const far = y > x ? b.mounts : a?.mounts;
  const between: ShipState = { ...rest, id: b.id, ...(far ? { mounts: far } : {}) };
  return [[a, between], [between, b]];
}
const STEPS = 16;
/** What a part folding, sliding or let out on the way from one state to another would go through. Not
 * what it goes through as built (a drum that slides over a mast), nor what it is through at the start. */
function changeHits(placed: readonly PlacedPart[], a: ShipState | null, b: ShipState): [string, string][] {
  const [from, to] = [shipPose(placed, a, a, 1), shipPose(placed, b, b, 1)];
  const by = new Map(placed.map((q) => [q.key, q]));
  const is = (p: ShipPose, k: string) => p.moved.get(k) ?? new Matrix4();
  const moves = (k: string) => is(from, k).elements.some((v, i) => Math.abs(v - is(to, k).elements[i]!) > 1e-9);
  const here = placed.filter((q) => !from.gone.has(q.key) && !to.gone.has(q.key));
  // What each goes with: the nearest part up its line that moves by itself, so a part never hits what it is carried with.
  const own = new Set(here.filter((q) => moves(q.key) && (() => {
    const on = q.built.on;
    if (!on) return true;
    const rel = (p: ShipPose) => is(p, on).clone().invert().multiply(is(p, q.key)).elements;
    const [x, y] = [rel(from), rel(to)];
    return x.some((v, i) => Math.abs(v - y[i]!) > 1e-9);
  })()).map((q) => q.key));
  if (!own.size) return [];
  const goes = (k: string): string => {
    for (let q = by.get(k); q; q = by.get(q.built.on ?? "")) if (own.has(q.key)) return q.key;
    return "";
  };
  const group = new Map(here.map((q) => [q.key, goes(q.key)]));
  // A little smaller than it is, so that what lies against its neighbour does not count as through it.
  const small = new Map(here.map((q) => {
    const t = trisOf(q);
    const b = boxOf(t);
    const m = [0, 1, 2].map((i) => (b[i]! + b[i + 3]!) / 2) as [number, number, number];
    return [q.key, group.get(q.key) ? movedBy(t, new Matrix4().makeTranslation(...m).scale(new Vector3(0.96, 0.96, 0.96)).multiply(new Matrix4().makeTranslation(-m[0], -m[1], -m[2]))) : t] as const;
  }));
  const pairs: [PlacedPart, PlacedPart][] = [];
  for (let i = 0; i < here.length; i++)
    for (let j = i + 1; j < here.length; j++) {
      const [p, q] = [here[i]!, here[j]!];
      if (group.get(p.key) !== group.get(q.key) && !clipped(p, q)) pairs.push(group.get(p.key) ? [p, q] : [q, p]);
    }
  const met = new Set<number>();
  const out: [string, string][] = [];
  for (let n = -1; n <= STEPS; n++) {
    const pose = n < 0 ? shipPose(placed, null, null, 1) : shipPose(placed, a, b, n / STEPS);
    const at = new Map<string, { t: Tris; box: number[] }>();
    const get = (k: string) => {
      let x = at.get(k);
      if (!x) {
        const t = movedBy(small.get(k)!, pose.moved.get(k));
        at.set(k, (x = { t, box: boxOf(t) }));
      }
      return x;
    };
    pairs.forEach(([p, q], i) => {
      if (met.has(i)) return;
      const [x, y] = [get(p.key), get(q.key)];
      if (apart(x.box, y.box) || !(through(x.t, y.t, y.box) || through(y.t, x.t, x.box))) return;
      met.add(i);
      if (n > 0) out.push([p.key, q.key]);
    });
  }
  return out;
}

/** Parts by name, copies counted. */
function namesOf(placed: readonly PlacedPart[], keys: readonly string[]): string {
  const by = new Map<string, number>();
  for (const q of placed) if (keys.includes(q.key)) by.set(q.part.name, (by.get(q.part.name) ?? 0) + 1);
  const all = [...by].map(([n, c]) => `${/^[A-Z][a-z]/.test(n) ? n[0]!.toLowerCase() + n.slice(1) : n}${c > 1 ? ` ×${c}` : ""}`);
  return all.length < 3 ? all.join(" and ") : `${all.slice(0, 2).join(", ")} and ${all.length - 2} more`;
}

/** The finest detail a turning part is compared at, metres, and the most cells across a ship. */
const CELL_M = 0.2;
const CELLS = 300;

/**
 * What would hit what in each of these states: as its sections turn, and on the way to it from the states that can
 * change to it (from the ship as built where none can). Parts clipped straight to each other never count: they share a
 * joint. A part let go is not followed.
 */
export function movingHits(placed: readonly PlacedPart[], states: readonly ShipState[]): MovingHit[] {
  if (!placed.length) return [];
  const all = placed.map((q) => boxOf(trisOf(q)));
  const size = Math.hypot(...[0, 1, 2].map((i) => Math.max(...all.map((b) => b[i + 3]!)) - Math.min(...all.map((b) => b[i]!))));
  const h = Math.max(CELL_M, size / CELLS);
  const out: MovingHit[] = [];
  for (const s of states) {
    const say = (pairs: readonly [string, string][], words: (a: string, b: string) => string, group: (a: string, b: string) => string) => {
      const by = new Map<string, [Set<string>, Set<string>]>();
      for (const [a, b] of pairs) {
        const id = group(a, b);
        const g = by.get(id) ?? [new Set<string>(), new Set<string>()];
        g[0].add(a), g[1].add(b), by.set(id, g);
      }
      for (const [a, b] of by.values()) out.push({ state: s.id, a: [...a], b: [...b], words: words(namesOf(placed, [...a]), namesOf(placed, [...b])) });
    };
    if (s.sections?.length) {
      const { turnsWith } = shipPose(placed, s, s, 1);
      const on = (k: string) => String(turnsWith.get(k) ?? "");
      const both = (a: string, b: string) => `${on(a)}|${on(b)}`;
      const pairs = turnHits(placed, s, h);
      say(pairs.filter(([, b]) => on(b) === ""), (a, b) => `As it turns, the ${a} would hit the ${b}. Move one of them, or bring what turns further in.`, both);
      say(pairs.filter(([, b]) => on(b) !== ""), (a, b) => `As they turn, the ${a} would hit the ${b} on the other. Set them further apart.`, both);
    }
    const before = states.filter((x) => x.id !== s.id && x.to?.some((t) => t.state === s.id));
    const seen = new Set<string>();
    const pairs = (before.length ? before : [null]).flatMap((a) => legsOf(a, s).flatMap(([x, y]) => changeHits(placed, x, y))).filter((p) => !seen.has(p.join("|")) && seen.add(p.join("|")));
    say(pairs, (a, b) => `On the way to ${stateName(s)}, the ${a} would go through the ${b}.`, (a) => placed.find((q) => q.key === a)!.part.id);
  }
  return out;
}
