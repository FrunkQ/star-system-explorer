// Looking ahead (U4 part 2, T2 through the kernel API): the system the chart
// shows, as the ageing model's SystemSpec; the kernel ages it on a branch of
// its own; each snapshot comes back as a scene the chart can draw. The main
// line does not move until the GM keeps the branch.
import { primaryOf, type SceneFact, type SceneEvent, type SystemScene } from "./scene.ts";
import { roundTo } from "./figures.ts";
import { fromYears } from "./clock.ts";
import { PRESENT_S } from "./present.ts";

export interface PlanetSpec {
  name: string;
  address: string;
  mass_me: number;
  a_au: number;
  e: number;
  i_deg: number;
  node_deg: number;
  varpi_deg: number;
  mean_longitude_deg: number;
  oceans?: boolean;
  /** BV4: its moons' addresses; the kernel fills them from the facts when left out. */
  moons?: string[];
}
export interface SystemSpec {
  name: string;
  system: string;
  star_address: string;
  star_mass: number;
  z: number;
  age_myr: number;
  /** The universe second the star was born (whole seconds from the origin, TP2), as digits so it crosses JSON exact. */
  birth_s: string;
  planets: PlanetSpec[];
  sources?: string;
}
export interface FateEvent {
  kind: string;
  age_myr: number;
  /** When, a universe second (as JSON reads it: to its double's grain; the age is exact enough to place it). */
  at_s: number | bigint;
  subjects: string[];
  why: string;
  level: string;
  plausible_future: boolean;
  numbers: Record<string, number>;
}
export interface FateStar {
  phase: string;
  luminosity: number;
  radius_rsun: number;
  teff: number;
  mass: number;
  colour: string;
  rgb: [number, number, number];
}
export interface FatePlanet {
  name: string;
  /** Its address: what a snapshot's planet is matched by (two worlds may share a name). */
  address: string;
  a_au: number;
  e: number;
  i_deg: number;
  engulfed: boolean;
  /** Set loose by its star's collapse: it has left the system. */
  unbound?: boolean;
}
export interface FateSnapshot {
  age_myr: number;
  /** When, a universe second (to its double's grain as JSON reads it). */
  at_s: number | bigint;
  star: FateStar;
  planets: FatePlanet[];
}
export interface LookedAhead {
  type: "looked_ahead";
  branch: string;
  label: string;
  system: string;
  now_myr: number;
  target_myr: number;
  /** The universe second the star was born, exact. */
  birth_s: bigint | string;
  horizon_myr: number;
  events: FateEvent[];
  snapshots: FateSnapshot[];
  work_units: number;
}

/** Hurley, Pols and Tout (2000) fits are calibrated with the Sun at Z = 0.02. */
export const Z_SUN = 0.02;

const num = (facts: readonly SceneFact[], field: string) => {
  const v = facts.find((f) => f.field === field)?.value;
  return typeof v === "number" ? v : undefined;
};

/**
 * The scene as the ageing model reads it, and what had to be assumed. The
 * star's birth second is its age before the date the chart shows (`at_s`, a universe second; the universe's present
 * when not given).
 * Planets (bodies orbiting the star itself) only: moons ride with their planet.
 */
export function specFromScene(scene: SystemScene, at_s: bigint = PRESENT_S): { spec: SystemSpec; assumed: string[] } | { error: string } {
  const star = primaryOf(scene);
  if (!star) return { error: "no star in this system" };
  const mass = num(star.facts, "mass_sun");
  // The star's age at the chart's date, the ruler's years.
  const { now_yr: age_yr } = scene;
  if (mass === undefined) return { error: `${star.label} has no mass` };
  const assumed: string[] = [];
  const feh = num(star.facts, "metallicity");
  // [Fe/H] = log10(Z / Z_sun), taking metals to scale together (no alpha enhancement).
  const z = feh === undefined ? Z_SUN : Z_SUN * 10 ** feh;
  if (feh === undefined) assumed.push("solar metallicity (no [Fe/H] given)");
  const planets: PlanetSpec[] = [];
  for (const s of scene.subjects) {
    if (s.kind !== "planet" || !s.orbit || (s.parent && s.parent !== star.address)) continue;
    const m = num(s.facts, "mass_earth");
    if (m === undefined) {
      assumed.push(`${s.label} left out (no mass)`);
      continue;
    }
    planets.push({
      name: s.label,
      address: s.address,
      mass_me: m,
      a_au: s.orbit.a_au,
      e: num(s.facts, "eccentricity") ?? 0,
      i_deg: 0,
      node_deg: 0,
      varpi_deg: 0,
      mean_longitude_deg: s.orbit.phase_deg,
      oceans: s.tags.includes("class:planet/ocean") || (num(s.facts, "ocean_fraction") ?? 0) > 0,
    });
  }
  assumed.push("orbits coplanar, periapses aligned (the chart does not carry inclinations yet)");
  return {
    spec: { name: scene.title, system: scene.system, star_address: star.address, star_mass: mass, z, age_myr: age_yr / 1e6, birth_s: String(at_s - fromYears(age_yr)), planets, sources: "the chart room's scene" },
    assumed,
  };
}

const sig = (v: number, d = 3) => roundTo(v, d);
function fact(field: string, label: string, value: number, unit: string): SceneFact {
  const v = sig(value);
  return { field, label, value: v, unit, display: `${v} ${unit}`, editable: false, source: "derived" };
}

/** The nearest snapshot to a star age. */
export function snapshotAt(r: LookedAhead, age_myr: number): FateSnapshot | undefined {
  let best = r.snapshots[0];
  for (const s of r.snapshots) if (Math.abs(s.age_myr - age_myr) < Math.abs((best?.age_myr ?? 0) - age_myr)) best = s;
  return best;
}

/** A black hole gives off no light of its own: the model's surface temperature and colour for it mean nothing. */
export const BLACK_HOLE = "black hole";

/** A star's phase and colour in words; a black hole has no colour. */
export function starWords(star: Pick<FateStar, "phase" | "colour">): string {
  const phase = PHASE_WORDS[star.phase] ?? star.phase;
  return star.phase === BLACK_HOLE ? phase : `${phase}, ${star.colour}`;
}

export const PHASE_WORDS: Record<string, string> = { "main sequence": "main-sequence star", subgiant: "subgiant", "red giant": "red giant", "white dwarf": "white dwarf" };

/**
 * One snapshot drawn as the scene: the star's new state, each planet's new
 * orbit, engulfed planets stamped and taken off the chart, and the
 * look-ahead's events on the ruler as future events.
 */
export function sceneAt(scene: SystemScene, r: LookedAhead, snap: FateSnapshot): SystemScene {
  const star = primaryOf(scene);
  const byAddress = new Map(snap.planets.map((p) => [p.address, p]));
  const beyond = snap.age_myr > r.now_myr + r.horizon_myr;
  const subjects = scene.subjects
    .map((s) => {
      if (s === star) {
        // Its class is a label read off the star now (a G2 V Sun is not a G2 V red giant): it goes with the figures.
        const keep = s.facts.filter((f) => !["mass_sun", "luminosity_sun", "radius_sun", "teff_k"].includes(f.field) && f.field !== "spectral");
        return {
          ...s,
          subtitle: starWords(snap.star),
          // The star's own prose describes it now, not then.
          prose: `At ${fmtAge(snap.age_myr)} ${s.label} is a ${starWords(snap.star)}${snap.star.phase === BLACK_HOLE ? "" : `, ${sig(snap.star.luminosity)} times the Sun's luminosity`}.`,
          facts: [...keep.map((f) => ({ ...f, editable: false })), fact("mass_sun", "Mass", snap.star.mass, "M☉"), fact("luminosity_sun", "Luminosity", snap.star.luminosity, "L☉"), fact("radius_sun", "Radius", snap.star.radius_rsun, "R☉"), ...(snap.star.phase === BLACK_HOLE ? [] : [fact("teff_k", "Surface", snap.star.teff, "K")])],
          stamps: [...s.stamps.filter((x) => x !== "resolved"), "look-ahead", ...(beyond ? ["plausible-future"] : [])],
          tags: s.tags.filter((t) => !t.startsWith("spectral:")),
        };
      }
      const p = byAddress.get(s.address);
      if (!p || !s.orbit) return s;
      // Swallowed by the star or set loose by its collapse: gone from the chart.
      if (p.engulfed || p.unbound) return null;
      const facts = s.facts.map((f) => (f.field === "a_au" ? { ...f, value: sig(p.a_au), display: `${sig(p.a_au)} AU`, editable: false, source: "derived" as const } : f.field === "eccentricity" ? { ...f, value: sig(p.e, 2), display: String(sig(p.e, 2)), editable: false, source: "derived" as const } : { ...f, editable: false }));
      return { ...s, orbit: { ...s.orbit, a_au: p.a_au }, facts, stamps: [...s.stamps, "look-ahead", ...(beyond ? ["plausible-future"] : [])] };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);
  // Moons go with their planet: a moon of an engulfed or loosed planet goes too.
  const kept = new Set(subjects.map((s) => s.address));
  // Nothing in a look-ahead can be edited: it is a view of a branch.
  const live = subjects.filter((s) => !s.parent || s.parent === star?.address || kept.has(s.parent)).map((s) => ({ ...s, facts: s.facts.map((f) => (f.editable ? { ...f, editable: false } : f)) }));
  const far = Math.max(scene.surveyed_to_au, ...live.filter((s) => s.orbit && s.parent === star?.address).map((s) => s.orbit!.a_au * 1.3));
  return {
    ...scene,
    subtitle: `Looking ahead: ${fmtAge(snap.age_myr)}${beyond ? " · one plausible future" : ""}`,
    now_yr: snap.age_myr * 1e6,
    span_yr: [scene.span_yr[0], Math.max(scene.span_yr[1], r.target_myr * 1e6 * 1.05)],
    surveyed_to_au: Math.ceil(far),
    subjects: live,
    events: [...scene.events.filter((e) => e.tone !== "future"), ...fateEvents(r, scene)],
    ...(star ? { star_then: { address: star.address, age_myr: snap.age_myr, phase: snap.star.phase, mass_sun: snap.star.mass, radius_sun: snap.star.radius_rsun, teff_k: snap.star.teff } } : {}),
  };
}

export function fateEvents(r: LookedAhead, scene?: SystemScene): SceneEvent[] {
  const name = (a: string) => scene?.subjects.find((s) => s.address === a)?.label ?? a.split("/").pop()!;
  const star = scene ? primaryOf(scene)?.address : undefined;
  const out: SceneEvent[] = [];
  let cooled = false;
  r.events.forEach((e, i) => {
    // The ruler gets the first cooling step only (the panel lists them all); planets engulfed together share one mark.
    if (e.kind === "cooling_colour") {
      if (cooled) return;
      cooled = true;
    }
    const who = e.subjects.filter((a) => a !== star && a !== r.system).map(name);
    const last = out.at(-1);
    if (e.kind === "engulfed" && last?.id.startsWith("ahead-engulfed") && e.age_myr * 1e6 - last.at_yr < 0.01 * last.at_yr) {
      last.label += `, ${who.join(", ")}`;
      return;
    }
    const words = KIND_WORDS[e.kind] ?? e.kind;
    out.push({ id: `ahead-${e.kind === "engulfed" ? "engulfed-" : ""}${i}`, at_yr: e.age_myr * 1e6, label: who.length && (e.kind === "engulfed" || e.kind === "oceans_lost") ? `${words}: ${who.join(", ")}` : words, tone: "future" });
  });
  return out;
}

export const KIND_WORDS: Record<string, string> = {
  oceans_lost: "Oceans lost",
  leaves_main_sequence: "Leaves the main sequence",
  red_giant: "Red giant",
  engulfed: "Engulfed",
  planetary_nebula: "Planetary nebula",
  cooling_colour: "White dwarf cools",
  pollution: "Debris falls on the white dwarf",
};

export function fmtAge(myr: number, digits?: number): string {
  return myr >= 1000 ? `${sig(myr / 1000, digits ?? 4)} Gyr` : `${sig(myr, digits ?? 3)} Myr`;
}

/**
 * An age said with just enough figures to tell it from its neighbours (the snapshots either side on a look-ahead's
 * scrubber). Near a star's quick turns the snapshots crowd: on 3 Dec 2026 twenty-two in a row all read "12.73 Gyr",
 * the Sun a red giant in some and a white dwarf in others, so a phone and a desktop "at 12.73 Gyr" showed different
 * stars. The figures grow until the label differs from each neighbour's (at most eight).
 */
export function fmtAgeAmong(myr: number, before?: number, after?: number): string {
  const near = [before, after].filter((n): n is number => typeof n === "number" && n !== myr);
  let d = myr >= 1000 ? 4 : 3;
  while (d < 8 && near.some((n) => fmtAge(n, d) === fmtAge(myr, d))) d++;
  return fmtAge(myr, d);
}

/** Names for subjects in event text: the scene's labels, by address. */
/** The worlds an event names, without the star or the system it happens in (an engulfing names its star too). */
export function subjectNames(scene: SystemScene, e: FateEvent): string[] {
  const star = primaryOf(scene)?.address;
  return e.subjects.filter((a) => a !== star && a !== scene.system).map((a) => scene.subjects.find((s) => s.address === a)?.label ?? a);
}

