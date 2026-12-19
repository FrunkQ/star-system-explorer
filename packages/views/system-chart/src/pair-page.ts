// A double world on the Chart at true scale (issue 1236, a reporter's ask: "binary planets should show at proper
// scale and separately"). The Chart's pages are on a log scale with marks of a readable size, so a pair whose shared
// centre lies outside the heavier world (Pluto and Charon) reads there as a planet and its moon. Its own page shows
// the two as they are: each world's disc at its true radius, their true distance apart, both going round the shared
// centre, which is marked. The Chart flips to it as to any page (Alex, 19 Dec 2026: "flip the page to the next type
// of view"); nothing on it is a log scale.
//
// Which bodies make a pair is box.ts `pairOf`'s one rule (editing design section 10A, decision 2: the centre outside
// the heavier one, not a typed threshold), read here off the scene's own bodies.
import { pairOf, type Json, type Pair, type SystemScene } from "../../../ui-contract/src/index.ts";
import { fromSystemScene } from "../../system-3d/src/bodies.ts";

export interface PairMember {
  address: string;
  label: string;
  radius_m: number;
  /** Its distance from the shared centre, metres. */
  from_centre_m: number;
  /** Where it is drawn, page pixels. */
  x: number;
  y: number;
  /** Its drawn radius, page pixels (true scale; at least a hairline so it is never lost). */
  r: number;
}

export interface PairPage {
  pair: Pair;
  /** The two worlds' distance apart, centre to centre, metres. */
  apart_m: number;
  /** Page pixels per metre. */
  k: number;
  centre: { x: number; y: number };
  primary: PairMember;
  secondary: PairMember;
  /** True when the shared centre lies in the space between the worlds' surfaces. */
  centre_between: boolean;
}

/** The pair the subject at `address` belongs to on this scene (its own, or its host's), or null. */
export function scenePair(scene: SystemScene, address: string): Pair | null {
  const facts: Record<string, Record<string, Json>> = {};
  for (const b of fromSystemScene(scene, () => null as never)) {
    const f: Record<string, Json> = {};
    if (b.mass_kg !== undefined) f["body.mass"] = b.mass_kg;
    if (typeof b.radius_m === "number") f["body.radius"] = b.radius_m;
    if (b.parent) f["orbit.host"] = b.parent;
    if (b.a_m !== null) f["orbit.semi_major_axis"] = b.a_m;
    if (b.star) f["body.kind"] = "star";
    facts[b.id] = f;
  }
  // A world and its partner only: a star's planets are not a double world.
  const p = pairOf(facts, address);
  return p && facts[p.primary]?.["body.kind"] !== "star" ? p : null;
}

/**
 * The pair's page, `w` by `h` pixels: the shared centre in the middle, the lighter world out along its phase and the
 * heavier opposite, everything at one linear scale chosen so the pair fills `fill` of the shorter side.
 */
export function pairPage(scene: SystemScene, pair: Pair, w: number, h: number, fill = 0.8): PairPage | null {
  const bodies = fromSystemScene(scene, () => null as never);
  const p = bodies.find((b) => b.id === pair.primary);
  const s = bodies.find((b) => b.id === pair.secondary);
  if (!p || !s || !p.radius_m || !s.radius_m || !s.a_m) return null;
  const apart = s.a_m;
  const c = pair.centre_m;
  const reach = Math.max(c + p.radius_m, apart - c + s.radius_m);
  const k = (fill * Math.min(w, h)) / 2 / reach;
  const cx = w / 2;
  const cy = h / 2;
  const t = (s.phase_deg * Math.PI) / 180;
  const ux = Math.cos(t);
  const uy = -Math.sin(t);
  const member = (b: typeof p, d: number, sign: number): PairMember => ({
    address: b.id,
    label: b.name,
    radius_m: b.radius_m!,
    from_centre_m: d,
    x: cx + sign * ux * d * k,
    y: cy + sign * uy * d * k,
    r: Math.max(0.75, b.radius_m! * k),
  });
  return {
    pair,
    apart_m: apart,
    k,
    centre: { x: cx, y: cy },
    primary: member(p, c, -1),
    secondary: member(s, apart - c, 1),
    centre_between: c > p.radius_m && apart - c > s.radius_m,
  };
}
