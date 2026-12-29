// Looking ahead (U4 part 2, T2 through the kernel API): the system the chart
// shows, as the ageing model's SystemSpec; the kernel ages it on a branch of
// its own; each snapshot comes back as a scene the chart can draw. The main
// line does not move until the GM keeps the branch.
import type { FateClimate } from "../../contracts/src/generated/FateClimate.ts";
import type { FateWorld } from "../../contracts/src/generated/FateWorld.ts";
import type { WorldFate } from "./world-then.ts";
import type { LightLeft } from "./light.ts";
import { lastOf } from "./address.ts";
import { primaryOf, type SceneFact, type SceneEvent, type SceneSubject, type ShedShell, type StarThen, type SystemScene } from "./scene.ts";
import { constant } from "./sheet.ts";
import { roundTo, say, sayNumber } from "./figures.ts";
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
  /** What its own air lets out of its glow, where that is not all of it. */
  light_left?: LightLeft;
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
  /** What each world with a sea or an air of its own still holds of them (GD2); absent before there were accounts. */
  worlds?: FateWorld[];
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
  /** Every world of the system at each snapshot: its light, warmth and air (TP11); absent when the universe holds no record of them. */
  climates?: FateClimate[];
  work_units: number;
  /** What the dying star threw off, at each snapshot that still shows it (session.ts asks the kernel's `read_nebulae`), by the snapshot's place in `snapshots`. */
  shed?: Record<number, ShedShell>;
}

/** The moment a star's life ends in a look ahead: its outer layers thrown off, or its core's collapse. */
export function deathOf(r: LookedAhead): { age_myr: number; how: "shed" | "collapse"; event: FateEvent } | null {
  const e = r.events.find((x) => x.kind === "supernova" || x.kind === "planetary_nebula");
  return e ? { age_myr: e.age_myr, how: e.kind === "supernova" ? "collapse" : "shed", event: e } : null;
}

/**
 * Gas round a star that throws off its outer layers, hydrogen atoms a cubic metre: one a cubic centimetre, the mean of
 * the Milky Way's disc near the Sun. A stand-in for the gas where the system is; it only sets when the shell fades away.
 */
const AROUND_H_M3 = 1e6;

/**
 * What to ask the kernel (`read_nebulae`, `planetary`) for the outer layers a look ahead's star throws off: one ask a
 * snapshot from the death on, each with the bare core's own temperature and size then. Dates are counted from the
 * death, so a year after it is exact. The gas leaves from where the star's surface was (`from_m`), and the kernel's
 * shell is measured from the middle: whoever asks starts its clock early by the time that takes. Empty when the star does not end this way within the look ahead.
 */
export function shedAsks(r: LookedAhead, star: string): { i: number; at_s: number; from_m: number; planetary: Record<string, string | number>[] }[] {
  const d = deathOf(r);
  if (d?.how !== "shed") return [];
  const then = r.snapshots.findIndex((s) => s.age_myr >= d.age_myr);
  if (then < 1) return [];
  const lost = r.snapshots[0]!.star.mass - r.snapshots[then]!.star.mass;
  if (!(lost > 0)) return [];
  return r.snapshots.slice(then).map((s, k) => ({
    i: then + k,
    at_s: (s.age_myr - d.age_myr) * 1e6 * constant("yr_julian"),
    from_m: r.snapshots[then - 1]!.star.radius_rsun * constant("R_sun"),
    planetary: [{ address: `${star}/nebula:0`, star, died_at_s: 0, core_teff_k: s.star.teff, core_radius_m: s.star.radius_rsun * constant("R_sun"), envelope_kg: lost * constant("M_sun"), ambient_h_m3: AROUND_H_M3 }],
  }));
}

/** The kernel's descriptor of a planetary nebula as a scene holds it, `age_s` after it left; null for one with no shell. */
export function shedShell(star: string, age_s: number, d: { elongation?: number; decoration_seed?: string; why?: string[]; shells?: { radius_m: number; thickness_m: number; speed_m_s: number }[]; light?: { lines?: { line: string; power_w: number }[] } }): ShedShell | null {
  const s = d.shells?.[0];
  if (!s) return null;
  return { star, age_s, radius_m: s.radius_m, thickness_m: s.thickness_m, speed_m_s: s.speed_m_s, elongation: d.elongation ?? 1, lines: (d.light?.lines ?? []).map(({ line, power_w }) => ({ line, power_w })), seed: d.decoration_seed ?? "", why: d.why ?? [] };
}

/**
 * How far a look ahead's belts have moved out by snapshot `at`, over their distance today, and the nearest the star has
 * let anything live (AU). The rule is the ageing model's own for planets: while the star loses mass slowly, distance
 * times mass stays the same (Jeans 1924); a core's collapse is a jump, and a circular orbit at a goes to
 * a·M′/(2M′ − M) (Blaauw 1961). `share` is null once half the mass or more went at once: nothing on a circular orbit stays.
 */
export function beltsMoved(r: LookedAhead, at: number): { share: number | null; cleared_au: number } {
  const AU_PER_RSUN = constant("R_sun") / constant("au");
  const boom = deathOf(r);
  let share = 1;
  let cleared_au = 0;
  for (let i = 1; i <= at; i++) {
    const [a, b] = [r.snapshots[i - 1]!, r.snapshots[i]!];
    let step = a.star.mass / b.star.mass;
    if (boom?.how === "collapse" && a.age_myr < boom.age_myr && b.age_myr >= boom.age_myr) {
      const [m0, m1] = [boom.event.numbers.mass_before!, boom.event.numbers.remnant_mass!];
      if (!(2 * m1 > m0)) return { share: null, cleared_au };
      step = (a.star.mass / m0) * (m1 / (2 * m1 - m0));
    }
    if (!(step > 0)) step = 1;
    share *= step;
    // What the star swallowed is gone, and the edge it left moves out with the rest.
    cleared_au = Math.max(cleared_au * step, b.star.radius_rsun * AU_PER_RSUN);
  }
  return { share, cleared_au };
}

/** A world its star let go of is followed this many times as far out as the outermost orbit today; then it is gone. */
export const LEAVING_SEEN_TO = 3;

/** Where a planet set loose is at snapshot `at`: straight on from where it was let go, at the speed it keeps. Null when gone. */
function onItsWay(r: LookedAhead, p: FatePlanet, phase_deg: number, snap: FateSnapshot, seen_to_au: number): { a_au: number; phase_deg: number; speed_kms: number } | null {
  const e = r.events.find((x) => x.kind === "unbound" && x.subjects[0] === p.address);
  const v = e?.numbers.speed_away_kms ?? 0;
  if (!e || !(v > 0)) return null;
  const from = e.numbers.orbit_au ?? p.a_au;
  const gone = (Math.max(0, snap.age_myr - e.age_myr) * 1e6 * constant("yr_julian") * v * 1e3) / constant("au");
  const a_au = Math.hypot(from, gone);
  return a_au > seen_to_au ? null : { a_au, phase_deg: phase_deg + (Math.atan2(gone, from) * 180) / Math.PI, speed_kms: v };
}

/** The star at a snapshot, unrounded, as a scene holds it. */
const starThen = (address: string, s: FateSnapshot): StarThen => ({ address, age_myr: s.age_myr, phase: s.star.phase, mass_sun: s.star.mass, radius_sun: s.star.radius_rsun, teff_k: s.star.teff, luminosity_sun: s.star.luminosity, ...(s.star.light_left ? { light_left: s.star.light_left } : {}) });
/** While a look ahead runs, one picture stands for every age from half way back to the age before to half way on to the
 * next: that long, in seconds. */
export function standsFor(r: Pick<LookedAhead, "snapshots">, at: number): number {
  const age = (i: number) => r.snapshots[Math.max(0, Math.min(r.snapshots.length - 1, i))]!.age_myr;
  return ((age(at + 1) - age(at - 1)) / 2) * 1e6 * constant("yr_julian");
}
const starAges = new WeakMap<LookedAhead, StarThen[]>();
function starAgesOf(r: LookedAhead, address: string): StarThen[] {
  let all = starAges.get(r);
  if (!all || all[0]?.address !== address) starAges.set(r, (all = r.snapshots.map((s) => starThen(address, s))));
  return all;
}

/** An orbit at another size round a star of another mass: its period with it, and no place kept from the date it had. */
function orbitThen(o: NonNullable<SceneSubject["orbit"]>, a_au: number, mass_share: number): NonNullable<SceneSubject["orbit"]> {
  const { r_m: _r, v_m_s: _v, period_s, ...rest } = o;
  return { ...rest, a_au, ...(period_s ? { period_s: period_s * Math.sqrt((a_au / o.a_au) ** 3 / mass_share) } : {}) };
}

/** The star's age at the chart's date, the ruler's years. */
const ageOnChart = ({ now_yr: age }: SystemScene): number => age;

/**
 * The Sun's measured metal share. The kernel puts it on the scale of its stellar fits itself (sse-atoms `hurley`, where
 * the Sun is 0.02): given 0.02 here it was scaled twice, and every star aged as if it held two fifths more metal than it
 * does, 12 % too faint for the Sun.
 */
export const Z_SUN = constant("Z_sun");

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
  const age_yr = ageOnChart(scene);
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
 * look-ahead's events on the ruler as future events. `running`: the ages are being shown one after another, so this
 * one stands for the time between (`standsFor`).
 */
export function sceneAt(scene: SystemScene, r: LookedAhead, snap: FateSnapshot, running = false): SystemScene {
  const star = primaryOf(scene);
  const byAddress = new Map(snap.planets.map((p) => [p.address, p]));
  const beyond = snap.age_myr > r.now_myr + r.horizon_myr;
  const at = Math.max(0, r.snapshots.indexOf(snap));
  const massShare = snap.star.mass / (r.snapshots[0]?.star.mass ?? snap.star.mass);
  const orbits = scene.subjects.filter((s) => s.orbit && (!s.parent || s.parent === star?.address)).map((s) => s.orbit!.a_au);
  const drawn_to_au = Math.max(0, ...orbits);
  const belts = beltsMoved(r, at);
  const then = worldsThen(r, snap);
  /** A world's figures with its warmth at the date in place of today's (the kernel's, TP11). */
  const warmed = (address: string, facts: readonly SceneFact[]): SceneFact[] => {
    const k = then[address]?.t_surface_k;
    // No steps to show: the look-ahead worked it out on the air and light of that date, which a flow is not handed.
    return facts.map((f) => {
      if (f.field !== "surface_k" || !k) return f;
      const { why: _now, ...rest } = f;
      return { ...rest, value: k, display: say(k, "temperature").text, editable: false, source: "derived" as const };
    });
  };
  const subjects = scene.subjects
    .map((s) => {
      if (s === star) {
        // Its class is a label read off the star now (a G2 V Sun is not a G2 V red giant): it goes with the figures.
        const { light_left: _now, ...rest } = s;
        const keep = s.facts.filter((f) => !["mass_sun", "luminosity_sun", "radius_sun", "teff_k"].includes(f.field) && f.field !== "spectral");
        return {
          ...rest,
          ...(snap.star.light_left ? { light_left: snap.star.light_left } : {}),
          subtitle: starWords(snap.star),
          // The star's own prose describes it now, not then.
          prose: `At ${fmtAge(snap.age_myr)} ${s.label} is a ${starWords(snap.star)}${snap.star.phase === BLACK_HOLE ? "" : `, ${sig(snap.star.luminosity)} times the Sun's luminosity`}.`,
          facts: [...keep.map((f) => ({ ...f, editable: false })), fact("mass_sun", "Mass", snap.star.mass, "M☉"), fact("luminosity_sun", "Luminosity", snap.star.luminosity, "L☉"), fact("radius_sun", "Radius", snap.star.radius_rsun, "R☉"), ...(snap.star.phase === BLACK_HOLE ? [] : [fact("teff_k", "Surface", snap.star.teff, "K")])],
          stamps: [...s.stamps.filter((x) => x !== "resolved"), "look-ahead", ...(beyond ? ["plausible-future"] : [])],
          tags: s.tags.filter((t) => !t.startsWith("spectral:")),
        };
      }
      if (s.kind === "belt" && s.band_au && (!s.parent || s.parent === star?.address)) {
        if (belts.share === null) return null;
        const out = s.band_au[1] * belts.share;
        if (out <= belts.cleared_au) return null;
        return { ...s, band_au: [Math.max(s.band_au[0] * belts.share, belts.cleared_au), out] as [number, number], stamps: [...s.stamps, "look-ahead", ...(beyond ? ["plausible-future"] : [])] };
      }
      const p = byAddress.get(s.address);
      if (!p || !s.orbit) return then[s.address]?.t_surface_k ? { ...s, facts: warmed(s.address, s.facts) } : s;
      // Swallowed by the star: gone from the chart. Set loose by its death: seen on its way out, then gone.
      if (p.engulfed) return null;
      if (p.unbound) {
        const way = onItsWay(r, p, s.orbit.phase_deg, snap, LEAVING_SEEN_TO * drawn_to_au);
        if (!way) return null;
        const { period_s: _p, at_s: _a, ...still } = orbitThen(s.orbit, way.a_au, massShare);
        return { ...s, subtitle: `Set loose, leaving at ${sig(way.speed_kms)} km/s`, orbit: { ...still, phase_deg: way.phase_deg }, leaving: { speed_kms: way.speed_kms }, facts: s.facts.filter((f) => f.field !== "a_au" && f.field !== "eccentricity"), stamps: [...s.stamps, "look-ahead", ...(beyond ? ["plausible-future"] : [])] };
      }
      const facts = warmed(s.address, s.facts).map((f) => (f.field === "a_au" ? { ...f, value: sig(p.a_au), display: `${sig(p.a_au)} AU`, editable: false, source: "derived" as const } : f.field === "eccentricity" ? { ...f, value: sig(p.e, 2), display: String(sig(p.e, 2)), editable: false, source: "derived" as const } : { ...f, editable: false }));
      return { ...s, orbit: orbitThen(s.orbit, p.a_au, massShare), facts, stamps: [...s.stamps, "look-ahead", ...(beyond ? ["plausible-future"] : [])] };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);
  // Moons go with their planet: a moon of an engulfed or loosed planet goes too.
  const kept = new Set(subjects.map((s) => s.address));
  // Nothing in a look-ahead can be edited: it is a view of a branch.
  const live = subjects.filter((s) => !s.parent || s.parent === star?.address || kept.has(s.parent)).map((s) => ({ ...s, facts: s.facts.map((f) => (f.editable ? { ...f, editable: false } : f)) }));
  const far = Math.max(scene.surveyed_to_au, ...live.filter((s) => s.orbit && !s.leaving && s.parent === star?.address).map((s) => s.orbit!.a_au * 1.3));
  return {
    ...scene,
    subtitle: `Looking ahead: ${fmtAge(snap.age_myr)}${beyond ? " · one plausible future" : ""}`,
    now_yr: snap.age_myr * 1e6,
    span_yr: [scene.span_yr[0], Math.max(scene.span_yr[1], r.target_myr * 1e6 * 1.05)],
    surveyed_to_au: Math.ceil(far),
    subjects: live,
    events: [...scene.events.filter((e) => e.tone !== "future"), ...fateEvents(r, scene)],
    ...(star ? { star_then: { ...starThen(star.address, snap), ...(running ? { stands_s: standsFor(r, at) } : {}) }, star_ages: starAgesOf(r, star.address), worlds_then: then } : {}),
    ...(drawn_to_au > 0 ? { drawn_au: [Math.min(...orbits), drawn_to_au] as [number, number] } : {}),
    ...(r.shed?.[at] ? { shed: r.shed[at] } : {}),
  };
}

/** The dated events of a world's sea and air, by the field that keeps their date. */
const WORLD_DATES = { oceans_lost: "seas_lost_myr", seas_dry: "seas_dry_myr", steam_lost: "steam_lost_myr", air_lost: "air_lost_myr" } as const;
/** The kinds of event that happen to a world and not to the star: said with its name. */
export const happensTo = (kind: string): boolean => kind === "engulfed" || kind in WORLD_DATES || kind === "engine_outruns_worlds" || kind === "engine_stirs_orbits";

/** What has become of each world by a snapshot's date: its light and warmth, its sea, its steam and its air, or itself. */
function worldsThen(r: LookedAhead, snap: FateSnapshot): Record<string, WorldFate> {
  const out: Record<string, WorldFate> = {};
  const at = r.snapshots.indexOf(snap);
  for (const c of r.climates ?? []) {
    const starlight = c.starlight[at];
    if (starlight !== undefined) out[c.address] = { starlight, t_surface_k: c.t_surface_k[at]!, pressure_bar: c.pressure_bar[at]! };
  }
  for (const w of snap.worlds ?? []) out[w.address] = { ...out[w.address], sea_left: w.sea_left, air_left: w.air_left, steam_pa: w.steam_pa };
  for (const e of r.events) {
    const field = WORLD_DATES[e.kind as keyof typeof WORLD_DATES];
    if (field && e.age_myr <= snap.age_myr) for (const a of e.subjects) out[a] = { ...out[a], [field]: e.age_myr };
  }
  for (const p of snap.planets) if (p.engulfed || p.unbound) out[p.address] = { ...out[p.address], gone: p.engulfed ? "swallowed" : "loosed" };
  return out;
}

export function fateEvents(r: LookedAhead, scene?: SystemScene): SceneEvent[] {
  const name = (a: string) => scene?.subjects.find((s) => s.address === a)?.label ?? lastOf(a);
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
    out.push({ id: `ahead-${e.kind === "engulfed" ? "engulfed-" : ""}${i}`, at_yr: e.age_myr * 1e6, label: who.length && happensTo(e.kind) ? `${words}: ${who.join(", ")}` : words, tone: "future" });
  });
  return out;
}

export const KIND_WORDS: Record<string, string> = {
  oceans_lost: "Oceans begin to boil",
  seas_dry: "Oceans gone",
  steam_lost: "Steam lost to space",
  air_lost: "Air lost",
  leaves_main_sequence: "Leaves the main sequence",
  red_giant: "Red giant",
  engulfed: "Engulfed",
  planetary_nebula: "Planetary nebula",
  cooling_colour: "White dwarf cools",
  supernova: "Core collapses, a supernova",
  unbound: "Set loose",
  pollution: "Debris falls on the white dwarf",
  engine_starts: "An engine starts pushing the star",
  engine_stops: "The engine stops",
  engine_outruns_worlds: "The push is too strong to follow for",
  engine_stirs_orbits: "The steady push starts to stretch the orbits of",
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

/**
 * A snapshot's age as the panel says it. In the years just after the star's death the age itself hardly moves, so it
 * says how long since; elsewhere, enough figures to tell it from its neighbours.
 */
export function snapshotAge(r: LookedAhead, at: number): string {
  const s = r.snapshots[at];
  if (!s) return "";
  const d = deathOf(r);
  const since = (x: FateSnapshot | undefined) => (d && x ? (x.age_myr - d.age_myr) * 1e6 : -1);
  const yr = since(s);
  const close = (y: number) => y > -1e-3 && y < 1e5;
  if (close(yr)) {
    const what = d!.how === "collapse" ? "its core collapsed" : "it threw off its outer layers";
    return `${fmtAge(s.age_myr)}, ${yr < 0.01 ? `as ${what.replace("threw", "throws").replace("collapsed", "collapses")}` : `${say(yr * constant("yr_julian"), "time", undefined, { sig: 2 }).text} after ${what}`}`;
  }
  const near = (x: FateSnapshot | undefined) => (x && !close(since(x)) ? x.age_myr : undefined);
  return fmtAgeAmong(s.age_myr, near(r.snapshots[at - 1]), near(r.snapshots[at + 1]));
}

/** How far apart a star's light on the chart and in the ageing model may be before the panel says so, a share. */
const LIGHT_AGREES = 0.05;

/**
 * The ageing model reads a star's mass, metals and age and works out its light. A star whose light was typed or measured
 * can hold another one, and then the worlds of a look ahead start warmer or colder than the chart has them: said here,
 * never passed over. Null when the two agree, or the chart holds no light, or shows another date than the model's now.
 */
export function lightDisagrees(scene: SystemScene, r: LookedAhead): string | null {
  const star = primaryOf(scene);
  const set = star && num(star.facts, "luminosity_sun");
  const model = r.snapshots[0]?.star.luminosity;
  if (!star || !set || !model || Math.abs(ageOnChart(scene) / 1e6 - r.now_myr) > 0.01 * r.now_myr) return null;
  if (Math.abs(model / set - 1) <= LIGHT_AGREES) return null;
  const x = (v: number) => sayNumber(v, 3);
  return `${star.label} has ${x(set)} times the Sun's light on the chart, but the ageing model gives a star of its mass and age ${x(model)}. Look ahead uses the model's, so its worlds start ${model > set ? "warmer" : "colder"} here than the chart has them. A mass or age that fits the star's light would mend it.`;
}

/** Names for subjects in event text: the scene's labels, by address. */
/** The worlds an event names, without the star or the system it happens in (an engulfing names its star too). */
export function subjectNames(scene: SystemScene, e: FateEvent): string[] {
  const star = primaryOf(scene)?.address;
  return e.subjects.filter((a) => a !== star && a !== scene.system).map((a) => scene.subjects.find((s) => s.address === a)?.label ?? a);
}

