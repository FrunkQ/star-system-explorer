// A ready-made crew wheel (CW1): a hub, spokes and crew rooms clipped on as one thing and turning from the start, or two
// of them turning opposite ways so that the ship is not twisted. It is laid out from ordinary parts (the palette's
// `wheels` says which), so each can be picked, painted and built on like any other, and a wheel is read back from its
// parts, never from a record of its own that an edit could leave behind. Laying out only: how fast it turns, what is
// felt there and what it weighs are the kernel's.
import { turns, type PartsPalette, type ShipSection, type ShipSpin, type ShipState, type WheelKit } from "../../ui-contract/src/index.ts";
import { partAsBuilt, placeBuild, type BuildPlace, type BuildRecipe, type BuiltPart } from "./ship-build.ts";
import { sectionAxis } from "./ship-states.ts";

/** What a wheel is set to. Anything out of range is brought to the nearest that can be built. */
export interface WheelSettings {
  /** From the axis to the floor, metres. */
  floor_m: number;
  /** Crew rooms round it: one of `WHEEL_PODS`. */
  pods: number;
  /** Each room's length round the wheel, metres; at its longest it meets the next. */
  pod_m: number;
  /** The rooms' width, metres. */
  across_m: number;
  /** A second wheel beside it, turning the other way. */
  pair: boolean;
}
/** Where a wheel is clipped on; null starts a build. */
export interface WheelAt {
  on: string;
  place: BuildPlace;
  point?: string;
  along?: number;
  clock_deg?: number;
  flip?: boolean;
}
/** A wheel found in a build. */
export interface CrewWheel extends WheelSettings {
  kit: WheelKit;
  hub: string;
  /** The other hub of a pair, and what joins them. */
  other: string | null;
  link: string | null;
  /** Every part of it, itself first. */
  parts: string[];
}

/** How many rooms share a hub's twelve ports evenly. */
export const WHEEL_PODS: readonly number[] = [2, 3, 4, 6, 12];
/** The furthest out a floor is offered, metres: past any that comfort asks for (Earth's weight at a turn a minute is 894 m). */
export const WHEEL_FLOOR_MAX_M = 1000;
const PORTS = 12;
const ROOM_MIN_M = 3;
/** A room's width, metres: from one a person fits across, to ten. */
export const WHEEL_ACROSS_M: readonly [number, number] = [2, 10];
/** The shortest spoke, metres: enough to climb through. */
const SPOKE_MIN_M = 0.5;
/** What a ship with no states is given with its first wheel, the one it stands in first. Half an hour to wind up or
 * down is a starting value. */
const firstStates = (): ShipState[] => [{ id: "turning", name: "Turning", to: [{ state: "still", s: 1800 }] }, { id: "still", name: "Held still", to: [{ state: "turning", s: 1800 }] }];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isNaN(v) ? lo : v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const inLine = (b: BuiltPart) => b.on === undefined || ["front", "behind"].includes(b.place ?? "front");
const sizeOf = (id: string, palette: PartsPalette, b?: BuiltPart) => partAsBuilt(b ?? { key: "", part: id }, palette)?.part.shape;

/** The sizes a wheel comes to: what was asked for, held to what fits. */
function fit(kit: WheelKit, palette: PartsPalette, s: WheelSettings, spokeR: number) {
  const roomR = r3(clamp(s.across_m, ...WHEEL_ACROSS_M) / 2);
  const pods = WHEEL_PODS.reduce((a, n) => (Math.abs(n - s.pods) < Math.abs(a - s.pods) ? n : a));
  // Wide enough that its spokes do not meet at their roots.
  const hubR = r3(Math.max(sizeOf(kit.hub, palette)?.radius_m ?? 0, pods * spokeR * 0.36));
  const floor_m = r3(clamp(s.floor_m, hubR + SPOKE_MIN_M + 2 * roomR, WHEEL_FLOOR_MAX_M));
  // Rooms meet along their inner edges at their longest. Two on a small wheel are held to its own width.
  const chord = pods > 2 ? 2 * (floor_m - 2 * roomR) * Math.tan(Math.PI / pods) : 2 * floor_m;
  return { pods, roomR, hubR, floor_m, pod_m: r3(clamp(s.pod_m, Math.min(ROOM_MIN_M, chord), chord)), spoke_m: r3(floor_m - 2 * roomR - hubR) };
}
/** What a wheel's settings may be, given the rest of them. */
export function wheelLimits(w: CrewWheel, palette: PartsPalette, build: BuildRecipe): { floor_m: [number, number]; pod_m: [number, number] } {
  const spokeR = sizeOf(w.kit.spoke, palette, build.parts.find((b) => b.key === `${w.hub}-spoke-1`))?.radius_m ?? 1;
  const at = (floor_m: number, pod_m: number) => fit(w.kit, palette, { ...w, floor_m, pod_m }, spokeR);
  return { floor_m: [at(0, 0).floor_m, WHEEL_FLOOR_MAX_M], pod_m: [at(w.floor_m, 0).pod_m, at(w.floor_m, Infinity).pod_m] };
}

/** One hub's spokes and rooms, over what of them was there (their paint and whatever else was set on them); a new one
 * is like the first of its own hub, or of the pair's first hub, whose name `sym` is. */
function arms(kit: WheelKit, hub: string, sym: string, f: ReturnType<typeof fit>, was: ReadonlyMap<string, BuiltPart>): BuiltPart[] {
  return Array.from({ length: f.pods }, (_, i) => {
    const port = (i * PORTS) / f.pods;
    const [spoke, pod] = [`${hub}-spoke-${i + 1}`, `${hub}-pod-${i + 1}`];
    const { turn_deg: _t, ...arm } = was.get(spoke) ?? was.get(`${hub}-spoke-1`) ?? was.get(`${sym}-spoke-1`) ?? ({} as BuiltPart);
    return [
      // Rolled so that the room laid across its end runs round the wheel, not along the ship.
      { ...arm, key: spoke, part: kit.spoke, on: hub, place: "port" as const, point: `port${port + 1}`, length_m: f.spoke_m, sym: `${sym}-spokes`, ...(Math.abs(Math.cos((2 * Math.PI * port) / PORTS)) > 0.9 ? {} : { turn_deg: 90 }) },
      { ...(was.get(pod) ?? was.get(`${hub}-pod-1`) ?? was.get(`${sym}-pod-1`)), key: pod, part: kit.pod, on: spoke, place: "port" as const, point: "tip", across: true, length_m: f.pod_m, radius_m: f.roomR, sym: `${sym}-pods` },
    ];
  }).flat();
}

/** The parts of a build with a wheel laid out afresh at `hub`, which is in it. Hands on whatever is clipped to it. */
function layOut(build: BuildRecipe, palette: PartsPalette, kit: WheelKit, hub: string, s: WheelSettings): BuildRecipe {
  const was = new Map(build.parts.map((b) => [b.key, b]));
  const root = was.get(hub)!;
  const [link, other] = [`${hub}-link`, `${hub}-pair`];
  const spokeR = sizeOf(kit.spoke, palette, was.get(`${hub}-spoke-1`))?.radius_m ?? 0.9;
  const f = fit(kit, palette, s, spokeR);
  // As long as its rooms are wide, so that a pair joined end to end passes clear.
  const drum = { part: kit.hub, length_m: r3(Math.max(sizeOf(kit.hub, palette)?.length_m ?? 0, 2 * f.roomR)), radius_m: f.hubR };
  const side = root.place === "behind" ? "behind" : "front";
  const mine = /^(-pair)?-(spoke|pod)-\d+$/;
  const member = (k: string) => k === link || k === other || (k.startsWith(hub) && mine.test(k.slice(hub.length)));
  const rows: BuiltPart[] = [{ ...root, ...drum }];
  if (s.pair) {
    // The other hub takes the first's colour until it has its own.
    const { on: _o, place: _p, point: _q, along: _a, clock_deg: _c, flip: _f, turn_deg: _t, ...look } = root;
    rows.push({ ...was.get(link), key: link, part: kit.link, on: hub, place: side }, { ...look, ...was.get(other), key: other, ...drum, on: link, place: side });
  }
  rows.push(...arms(kit, hub, hub, f, was));
  if (s.pair) rows.push(...arms(kit, other, hub, f, was));
  // The ship goes on from the far side of a pair, and from the hub itself where there is one.
  const end = s.pair ? other : hub;
  const next = build.parts.flatMap((b): BuiltPart[] => {
    if (b.key === hub) return rows;
    if (member(b.key)) return [];
    return b.on !== undefined && [hub, link, other].includes(b.on) && (b.place ?? "front") === side ? [{ ...b, on: end }] : [b];
  });
  // What was clipped to a room that is no longer there goes with it.
  const kept = new Set<string>();
  return { ...build, parts: next.filter((b) => (b.on === undefined || kept.has(b.on) || !was.has(b.on)) && kept.add(b.key)) };
}

/** The parts that a wheel's section is told to turn: a hub in the ship's line, else its spokes about it, since a hub
 * clipped on sideways would carry the rest of the wheel round with it. */
const rootsOf = (build: BuildRecipe, first: string, hub: string): string[] =>
  inLine(build.parts.find((b) => b.key === first)!) ? [hub] : build.parts.filter((b) => b.on === hub && b.key.startsWith(`${hub}-spoke-`)).map((b) => b.key);

/** A state with the wheel turning like this: both of a pair, opposite ways. */
function turning(build: BuildRecipe, palette: PartsPalette, w: CrewWheel, s: ShipState, spin: ShipSpin): ShipState {
  const others = (s.sections ?? []).filter((x) => !x.parts.some((k) => w.parts.includes(k)));
  const { axis, floors_m: _f, radius_m: _r, ...by } = spin;
  const { placed } = placeBuild(build, palette);
  const one = axis ?? sectionAxis(placed, rootsOf(build, w.hub, w.hub));
  const mine: ShipSection[] = [{ parts: rootsOf(build, w.hub, w.hub), spin: { ...by, axis: one } }];
  if (w.other) mine.push({ parts: rootsOf(build, w.hub, w.other), spin: { ...by, axis: one.map((v) => -v + 0) as [number, number, number] } });
  return { ...s, sections: [...others, ...mine] };
}

/** The wheel that a part belongs to, read from the build; null when it is in none. */
export function crewWheelOf(build: BuildRecipe, palette: PartsPalette, key: string): CrewWheel | null {
  const by = new Map(build.parts.map((b) => [b.key, b]));
  const hub = key.replace(/-(spoke|pod)-\d+$/, "").replace(/-(pair|link)$/, "");
  const kit = palette.wheels?.find((w) => w.hub === by.get(hub)?.part);
  const [spoke, pod] = [by.get(`${hub}-spoke-1`), by.get(`${hub}-pod-1`)];
  if (!kit || !by.has(key) || !spoke || !pod) return null;
  const [h, a, r] = [sizeOf(kit.hub, palette, by.get(hub)), sizeOf(spoke.part, palette, spoke), sizeOf(pod.part, palette, pod)];
  if (!h || !a || !r) return null;
  const other = by.has(`${hub}-pair`) ? `${hub}-pair` : null;
  const armsOf = (x: string) => build.parts.filter((b) => (b.on === x && b.key.startsWith(`${x}-spoke-`)) || (b.on?.startsWith(`${x}-spoke-`) && b.key.startsWith(`${x}-pod-`))).map((b) => b.key);
  const link = by.has(`${hub}-link`) ? `${hub}-link` : null;
  return {
    kit, hub, other, link,
    floor_m: r3(h.radius_m + a.length_m + 2 * r.radius_m), pods: build.parts.filter((b) => b.on === hub && b.key.startsWith(`${hub}-spoke-`)).length, pod_m: r.length_m, pair: other !== null,
    across_m: 2 * r.radius_m,
    parts: [hub, ...(link ? [link] : []), ...(other ? [other] : []), ...armsOf(hub), ...(other ? armsOf(other) : [])],
  };
}

/** How the wheel turns in a state; null when it is held still there. */
export const wheelSection = (w: CrewWheel, s: ShipState | null | undefined): ShipSection | null => s?.sections?.find((x) => x.parts.some((k) => k === w.hub || k.startsWith(`${w.hub}-spoke-`))) ?? null;

/**
 * A build with a crew wheel clipped on and turning. With no states yet the ship is given two, turning (which it stands
 * in) and held still; else the wheel turns in `state` and in every one where something turns already.
 */
export function addCrewWheel(build: BuildRecipe, states: readonly ShipState[], palette: PartsPalette, at: WheelAt | null, o: Partial<WheelSettings> & { felt_g?: number; kit?: string; key?: string } = {}, state?: string | null): { build: BuildRecipe; states: ShipState[]; hub: string; parts: string[] } | null {
  const kit = palette.wheels?.find((w) => !o.kit || w.id === o.kit);
  if (!kit || !sizeOf(kit.hub, palette)) return null;
  let n = 1;
  while (build.parts.some((b) => b.key === `${kit.id}-${n}`)) n++;
  // `key` names it: a wheel only being tried is drawn see-through by its name.
  const hub = o.key ?? `${kit.id}-${n}`;
  const s: WheelSettings = { floor_m: o.floor_m ?? kit.floor_m, pods: o.pods ?? kit.pods, pod_m: o.pod_m ?? kit.pod_m, across_m: o.across_m ?? 2 * (sizeOf(kit.pod, palette)?.radius_m ?? 2), pair: o.pair ?? false };
  const root: BuiltPart = { key: hub, part: kit.hub, ...(at ?? {}) };
  // Where the ship already goes on from there, the wheel is let into it: what was clipped there goes on from its far side.
  const place = at?.place;
  const beyond = (b: BuiltPart) => (place === "front" || place === "behind") && b.on === at!.on && (b.place ?? "front") === place && !b.ring_m;
  const parts = build.parts.some(beyond)
    ? build.parts.flatMap((b) => (b.key === at!.on ? [b, root] : [beyond(b) ? { ...b, on: hub } : b]))
    : [...build.parts, root];
  const next = layOut({ ...build, parts }, palette, kit, hub, s);
  const w = crewWheelOf(next, palette, hub)!;
  const all = states.length ? [...states] : firstStates();
  const here = all.find((x) => x.id === state)?.id ?? all[0]!.id;
  const spin = { felt_g: o.felt_g ?? kit.felt_g };
  return { build: next, states: all.map((x) => (x.id === here || turns(x.spin) || x.sections?.length ? turning(next, palette, w, x, spin) : x)), hub, parts: w.parts };
}

/** The build with a wheel's settings changed, and the states that turn it kept turning the whole of it. */
export function setCrewWheel(build: BuildRecipe, states: readonly ShipState[], palette: PartsPalette, key: string, to: Partial<WheelSettings>): { build: BuildRecipe; states: ShipState[] } {
  const w = crewWheelOf(build, palette, key);
  if (!w) return { build, states: [...states] };
  const next = layOut(build, palette, w.kit, w.hub, { floor_m: w.floor_m, pods: w.pods, pod_m: w.pod_m, across_m: w.across_m, pair: w.pair, ...to });
  const now = crewWheelOf(next, palette, w.hub)!;
  return {
    build: next,
    states: states.map((s) => {
      const x = wheelSection(w, s);
      return x ? turning(next, palette, { ...now, parts: [...new Set([...w.parts, ...now.parts])] }, s, x.spin) : s;
    }),
  };
}

/** The states with a wheel turning like this in one of them, the first where none is named (a pair opposite ways); null
 * holds it still. */
export function spinCrewWheel(build: BuildRecipe, states: readonly ShipState[], palette: PartsPalette, key: string, state: string | null, spin: ShipSpin | null): ShipState[] {
  const w = crewWheelOf(build, palette, key);
  if (!w) return [...states];
  const all = states.length || !spin ? [...states] : firstStates();
  const here = all.find((x) => x.id === state)?.id ?? all[0]?.id;
  return all.map((s) => {
    if (s.id !== here) return s;
    if (spin) return turning(build, palette, w, s, spin);
    const { sections, ...rest } = s;
    const left = (sections ?? []).filter((x) => !x.parts.some((k) => w.parts.includes(k)));
    return left.length ? { ...rest, sections: left } : rest;
  });
}
