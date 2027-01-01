// A flight that never leaves one world's neighbourhood (round the Earth, to the Moon and back, out to where a telescope
// hangs) is drawn about that world, not about its star, where the whole of it would be one dot. Which world that is comes
// from the flight's own log; every place is the kernel's (`orbits_at`, `ships_at`, `flight_track`) with the world's own
// place on the same second taken off.
import { fromPresent, type Json, type SceneSubject, type SystemScene, type Track, type ViewSession } from "../../../ui-contract/src/index.ts";
import type { V3 } from "./route-frame.ts";

interface Elements {
  a_m: number;
  e: number;
  i_deg: number;
  node_deg: number;
  peri_deg: number;
  m0_deg: number;
  epoch_s: number;
}
export interface LogPiece {
  from_s: number;
  to_s?: number;
  state: { kind: string; around?: string; body?: string; elements?: Elements; course?: { kind: string; to?: string } };
}
export interface NearLeg {
  from_s: number;
  to_s: number;
  points: V3[];
}
export interface NearStop {
  body: SceneSubject | null;
  name: string;
  from_s: number;
  to_s: number;
  /** From the home world. */
  at: V3;
}
export interface NearRoute {
  home: SceneSubject;
  /** The home world, on the way from its star, on the day the picture's faces are of. */
  home_at: V3;
  day_s: number;
  legs: NearLeg[];
  stops: NearStop[];
  /** Orbits the craft went round or is still on, whole. */
  rings: V3[][];
}

/** How far from its planet a flight may go and still be drawn about it, m: past where the Webb telescope hangs. */
const NEAR_M = 4e9;
/** Points round one orbit, and along a stretch asked for place by place. */
const ROUND = 72;
const ALONG = 48;
/** The most dates one call to the kernel takes. */
const AT_ONCE = 64;
const RAD = Math.PI / 180;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const len = (v: V3) => Math.hypot(v[0], v[1], v[2]);
/** A pack's log names its own Solar System; the campaign's differs only in what comes before the first world. */
const tail = (address: string) => address.replace(/^u:[^/]+\/sys:[^/]+/, "");
const planetOf = (address: string) => /^\/body:[^/]+/.exec(tail(address))?.[0] ?? null;

/** The world a flight stays by between two dates, from its log; null when it goes from one to another, or far out. One
 * that leaves as the dates start began at the world it was at until then. */
export function homeOf(pieces: readonly LogPiece[], from_s: number, to_s: number): string | null {
  const at = (ps: readonly LogPiece[]) => [...new Set(ps.flatMap((p) => [p.state.around, p.state.body, p.state.course?.to]).filter((x): x is string => !!x).map(tail).filter((x) => planetOf(x)))];
  const flown = pieces.filter((p) => p.from_s < to_s && (p.to_s ?? Infinity) > from_s);
  const worlds = at(flown);
  const planets = [...new Set([...worlds, ...at(pieces.filter((p) => p.to_s === from_s))].map((x) => planetOf(x)!))];
  if (planets.length !== 1) return null;
  return worlds.length === 1 ? worlds[0]! : planets[0]!;
}

export async function readNear(session: ViewSession, scene: SystemScene, pieces: readonly LogPiece[], ship: string, track: Track, from_s: number, to_s: number): Promise<NearRoute | null> {
  const home = homeOf(pieces, from_s, to_s);
  const subject = home ? scene.subjects.find((q) => tail(q.address) === home) : undefined;
  const read = await session.resolvedSystem(scene.system);
  if (!home || !subject || !read.ok) return null;
  const mass = (read.result.facts as Record<string, Record<string, Json>>)[subject.address]?.["body.mass"];
  if (typeof mass !== "number") return null;
  const system = scene.system;

  /** Where a world is at each date: from its star, and a moon from its planet. */
  const placesOf = async (address: string, at: readonly number[]): Promise<V3[] | null> => {
    const out: V3[] = [];
    for (let i = 0; i < at.length; i += AT_ONCE) {
      const r = await session.orbitsAt(system, at.slice(i, i + AT_ONCE).map((t) => fromPresent(t)));
      const got = r.ok ? r.bodies.find((q) => q.address === address)?.at : undefined;
      if (!got) return null;
      out.push(...got.map((q) => q.r_m as V3));
    }
    return out;
  };
  const planet = scene.subjects.find((q) => tail(q.address) === planetOf(home))!;
  const homeFromStar = async (at: readonly number[]): Promise<V3[] | null> => {
    const [p, m] = [await placesOf(planet.address, at), subject === planet ? null : await placesOf(subject.address, at)];
    return p && (m ? p.map((q, i) => add(q, m[i]!)) : p);
  };
  /** Along an orbit round the home world, by the kernel's own clockwork. */
  const onOrbit = async (el: Elements, at: readonly number[]): Promise<{ points: V3[]; lap_s: number } | null> => {
    const address = `${subject.address}/ship:@postcard`;
    const facts = { "orbit.host": subject.address, "orbit.semi_major_axis": el.a_m, "orbit.eccentricity": el.e, "orbit.inclination": el.i_deg * RAD, "orbit.ascending_node": el.node_deg * RAD, "orbit.argument_of_periapsis": el.peri_deg * RAD, "orbit.mean_anomaly_at_epoch": el.m0_deg * RAD, "orbit.epoch": fromPresent(el.epoch_s) };
    const points: V3[] = [];
    let lap_s = 0;
    for (let i = 0; i < at.length; i += AT_ONCE) {
      const r = await session.orbitsAt(system, at.slice(i, i + AT_ONCE).map((t) => fromPresent(t)), [{ address: subject.address, facts: { "body.mass": mass } }, { address, facts }]);
      const got = r.ok ? r.bodies.find((q) => q.address === address) : undefined;
      if (!got?.at) return null;
      lap_s = got.period_s ?? 0;
      points.push(...got.at.map((q) => q.r_m as V3));
    }
    return { points, lap_s };
  };
  const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => Math.round(a + ((b - a) * i) / n));

  const legs: NearLeg[] = [];
  const rings: V3[][] = [];
  const stops: NearStop[] = [];
  const mine = pieces.filter((p) => p.from_s < to_s && (p.to_s ?? Infinity) > from_s);
  for (const p of mine) {
    const [a, b] = [Math.max(from_s, p.from_s), Math.min(to_s, p.to_s ?? to_s)];
    const { state } = p;
    if (state.kind === "orbit" && state.around && state.elements) {
      const around = tail(state.around);
      if (around === home) {
        const first = await onOrbit(state.elements, [a]);
        if (!first) return null;
        const lap = first.lap_s;
        // Once round is the whole of it; a part of one turn is drawn as far as it went, on its faint ring.
        const flown = await onOrbit(state.elements, steps(a, lap && b - a > lap ? a + lap : b, ROUND));
        if (!flown) return null;
        legs.push({ from_s: a, to_s: b, points: flown.points });
        const far = state.elements.a_m * (1 + state.elements.e);
        const whole = lap && b - a < lap && far < 60 * radiusOf(read.result.facts as Facts, subject.address) ? await onOrbit(state.elements, steps(a, a + lap, ROUND)) : null;
        if (whole) rings.push(whole.points);
        continue;
      }
      const moon = scene.subjects.find((q) => tail(q.address) === around);
      if (moon) {
        // Round a moon: at this scale it goes where the moon goes.
        const at = steps(a, b, ALONG);
        const places = await placesOf(moon.address, at);
        if (!places) return null;
        legs.push({ from_s: a, to_s: b, points: places });
        const last = stops.at(-1);
        if (last?.body === moon) last.to_s = b;
        else stops.push({ body: moon, name: moon.label, from_s: a, to_s: b, at: places[0]! });
        continue;
      }
    }
    if (state.kind === "course") {
      for (const r of track.runs) {
        if (!r.recorded || r.points.length < 2 || r.from_s < p.from_s - 1 || r.to_s > (p.to_s ?? Infinity) + 1) continue;
        const from = await homeFromStar(r.points.map((q) => q.t_s));
        if (!from) return null;
        legs.push({ from_s: a, to_s: b, points: r.points.map((q, i) => sub(q.r_m, from[i]!)) });
      }
      continue;
    }
    if (state.kind === "orbit") {
      // Its log follows it round the star from here on, a little way off from the home world.
      const at = steps(a, b, ALONG);
      const from = await homeFromStar(at);
      if (!from) return null;
      const points: V3[] = [];
      for (const [i, t] of at.entries()) {
        const r = await session.shipsAt!({ at_s: t, system });
        const me = r.ok ? r.ships.ships.find((q) => q.construct === ship) : undefined;
        if (me) points.push(sub(me.r_m, from[i]!));
      }
      if (points.some((q) => len(q) > NEAR_M)) return null;
      if (points.length > 1) legs.push({ from_s: a, to_s: b, points });
    }
  }
  if (!legs.length) return null;
  // Its moons in sight of the route are part of the picture, whether or not it called there.
  const reach = Math.max(...legs.flatMap((l) => l.points.map(len)));
  for (const m of scene.subjects.filter((q) => q.parent === subject.address && !q.ring)) {
    if (stops.some((q) => q.body === m) || radiusOf(read.result.facts as Facts, m.address) < 2e5) continue;
    const at = await placesOf(m.address, [Math.round(legs.at(-1)!.to_s)]);
    if (at?.[0] && len(at[0]) < reach) stops.push({ body: m, name: m.label, from_s: legs.at(-1)!.to_s, to_s: legs.at(-1)!.to_s, at: at[0] });
  }
  const day_s = Math.round(legs[0]!.from_s);
  const home_at = (await homeFromStar([day_s]))?.[0];
  return home_at ? { home: subject, home_at, day_s, legs, stops, rings } : null;
}

type Facts = Record<string, Record<string, Json>>;
const radiusOf = (facts: Facts, address: string) => (typeof facts[address]?.["body.radius"] === "number" ? (facts[address]!["body.radius"] as number) : 0);
