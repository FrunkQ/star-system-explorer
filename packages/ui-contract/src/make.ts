// Making a system (M2 screens): a V3 save read by the kernel's importer, or a
// system grown by the formation pipeline, turned into a system scene the
// chart can draw as a preview. Both kernel ops are pure, so nothing here
// touches the open universe; adopting a preview into the campaign is a later
// step (see handover/packages/V13.md).
import { keyOf, kindOf, lastOf, parentAddress, rootOf } from "./address.ts";
import { starClassWords } from "./star-class.ts";
import { lightLeftOf } from "./light.ts";
import type { Json } from "./json.ts";
import type { SceneFact, SceneSubject, SystemScene } from "./scene.ts";
import { YEAR_S } from "./intent.ts";
import { constant } from "./sheet.ts";
import { PICTURE_FIELDS } from "./picture.ts";
import { roundTo, sayNumber } from "./figures.ts";

// ── Kernel shapes (the parts the screens read; full types in packages/contracts) ──

export interface ImportedFact {
  value: Json;
  evidence: string;
}
export interface ImportDifference {
  address: string;
  field: string;
  name: string;
  v3: number;
  v4: number;
  relative: number;
  tolerance: number;
  via: string;
  within: boolean;
}
export interface ImportReport {
  format: string;
  source_kind: string;
  v3_app_version: string | null;
  importer_version: string;
  counts: Record<string, number>;
  differences: ImportDifference[];
  derived_not_compared: Record<string, number>;
  unclassified: Record<string, number>;
  dropped: Record<string, number>;
  presentation: Record<string, number>;
  honesty_marks: string[];
  warnings: string[];
  state_hash: string;
  /** What the import did not bring across at all (V3 ships and stations until ship import is built; rings SSE4's ring
   * cannot hold), each by name, shown on the import so nothing in the file vanishes without a word. */
  left_out?: ImportLeftOut[];
}
export interface ImportLeftOut {
  kind: "ship" | "station" | "ring" | string;
  name: string;
  system: string;
  why: string;
}

/** The left-out list in plain words, grouped by kind: one line each, e.g. "3 ships: Rocinante, Skipper and Sojourn". */
export function leftOutLines(rep: Pick<ImportReport, "left_out">): { kind: string; line: string; why: string }[] {
  const by = new Map<string, ImportLeftOut[]>();
  for (const x of rep.left_out ?? []) by.set(x.kind, [...(by.get(x.kind) ?? []), x]);
  const plural: Record<string, string> = { ship: "ships", station: "stations", ring: "rings" };
  const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
  return [...by].map(([kind, xs]) => ({
    kind,
    line: `${xs.length} ${xs.length === 1 ? kind : (plural[kind] ?? kind + "s")}: ${and(xs.map((x) => `${x.name} (${x.system})`))}`,
    why: xs[0]!.why,
  }));
}
export interface V3Imported {
  type: "v3_imported";
  universe: string;
  facts: Record<string, Record<string, ImportedFact>>;
  report: ImportReport;
  reconstructed: Json[] | null;
}

export interface FormationRequest {
  seed: string;
  system?: string;
  /** A drawn star of the campaign's galaxy (its `star_cell` address) to grow from: the system takes that address and the star's own birth. */
  from_star?: string;
  block?: "modern" | "classic" | "classic-corrected";
  now_gyr?: number;
  star_pins?: { primary_mass?: number; count?: number; companions?: { mass: number; a_au: number }[] };
  /** Stage 1's draws held at these values (sse_formation InheritancePins): a star picked from the gallery keeps its age and metals. */
  inherit_pins?: { feh?: number; age_gyr?: number };
  pins?: { worlds: { label: string; mass_earth: number; a_au: number; e?: number }[]; tries?: number };
}
export interface FormationWorld {
  address: string;
  mass_earth: number;
  radius: number;
  envelope: string;
  envelope_fraction: number;
  water_fraction: number;
  surface_water_oceans: number;
  desiccated: boolean;
  co2_bar: number;
  facts: { kind: string; unit: string; value: Json }[];
}
export interface FormationStarNow {
  phase: string;
  mass: number;
  luminosity: number;
  radius: number;
  teff: number;
}
export interface FormationEvent {
  kind?: string;
  type?: string;
  subject?: string;
  t_myr: number;
  text?: string;
}
export interface FormationRan {
  type: "formation_ran";
  system: string;
  pipeline: string;
  run: {
    block: string;
    worlds: FormationWorld[];
    events: FormationEvent[];
    notes: string[];
    growth: { events: FormationEvent[] };
    /** Stage 7's leftovers: belts, discs and clouds (F5); `around` names the world a ring or swarm belongs to. */
    leftovers?: { clouds: LeftoverCloud[] };
    /** BX6: each other disc of a multiple system, with the star its worlds and clouds circle. */
    others?: { namespace: string; host: string; leftovers: { clouds: LeftoverCloud[] } }[];
    history: {
      inheritance: { age_gyr: number; feh: number; fuv_g0: number };
      events: FormationEvent[];
      /** Each star; a companion carries its orbit round everything inside it (the primary, or the inner pair). */
      stars: { address: string; mass: number; orbit?: { semi_major_axis_au: number; eccentricity: number } | null }[];
      slices: { t_myr: number; stars: FormationStarNow[] }[];
      manifest_hash: string;
    };
  };
  pinned?: { fit: number; matches: { how: string; pin: number; world: string }[]; removed: string[] };
  surfaces: { address: string; kind: string; t_surface_now_k: number; regime_label?: string; speculative: boolean }[];
}

// ── Shared helpers ──

export const M_EARTH = constant("M_earth");
export const M_SUN = constant("M_sun");
export const R_EARTH_M = constant("R_earth_mean");
export const R_SUN_M = constant("R_sun");
export const AU_M = constant("au");
/** The Sun's luminosity (IAU 2015 nominal), in watts. */
export const L_SUN_W = constant("L_sun");

const round = (v: number, d = 3) => roundTo(v, d);

/** One of F5's leftover clouds, as the formation run and `resolved_system` give it. */
export interface LeftoverCloud {
  address: string;
  kind: string;
  /** The world a ring or swarm belongs to; null round the star. */
  around: string | null;
  /** A ring's world by its address (kernel `resolved_system`, VP-R3). */
  around_address?: string;
  /** The star it circles when that is not the primary (a companion's belt, BX6). */
  host?: string;
  a_min_au: number;
  a_max_au: number;
  /**
   * From F5's tilt model; absent from kernels before it. The kernel thread sends "disc" (Rayleigh tilts) or "sphere"
   * (isotropic); the night-sky design (section 10) names them "ring", "thick-disc" and "shell". Both are read.
   */
  shape?: string;
  i_sigma_deg?: number | null;
}

/** A system's things with its stars first, each group in address order. */
function starsFirst(addresses: string[], role: (a: string) => string): string[] {
  return [...addresses.filter((a) => role(a) === "star"), ...addresses.filter((a) => role(a) !== "star")];
}

/** A cloud's shape: the kernel's when it gives one, else the Oort cloud is a sphere and the rest are discs. */
export function cloudShape(c: Pick<LeftoverCloud, "kind" | "shape">): "disc" | "sphere" {
  if (c.shape === "sphere" || c.shape === "shell") return "sphere";
  if (c.shape === "disc" || c.shape === "ring" || c.shape === "thick-disc") return "disc";
  return c.kind === "oort" ? "sphere" : "disc";
}

/**
 * A V3 belt's shape. V3 has no shape, so a belt named for the Oort cloud, or one whose inner edge lies beyond
 * 1,000 AU (where the Galaxy's tides have stirred every orbit's tilt), is a sphere.
 */
export function v3BeltShape(name: string, band: [number, number] | undefined): "disc" | "sphere" {
  return /\boort\b/i.test(name) || (band !== undefined && band[0] > 1000) ? "sphere" : "disc";
}

/**
 * Belts, discs and the Oort cloud round the star from F5's clouds, and each world's ring hung on its world (VP-R3: one
 * ring per world, whose zones and gaps the kernel's `ring_structure` works out from the run). Trojans belong to their
 * worlds and are not drawn here.
 */
export function cloudSubjects(clouds: readonly LeftoverCloud[], star: string | undefined, facts?: Readonly<Record<string, Record<string, Json>>>): SceneSubject[] {
  const out: SceneSubject[] = [];
  // A preview's clouds are not in the universe yet, so they cannot be named; one it holds goes by its given name.
  const called = (address: string, plain: string): { label: string; name: SceneFact } => {
    if (!facts) return { label: plain, name: { field: "name", label: "Name", value: plain, display: plain, editable: false, source: "derived" } };
    const label = heldName(facts[address]) ?? plain;
    return { label, name: nameFact(facts[address], label) };
  };
  let oort: SceneSubject | undefined;
  for (const c of clouds) {
    if (c.kind === "ring" && c.around_address && c.a_max_au > c.a_min_au) {
      const rings = called(c.address, "Rings");
      out.push({
        address: c.address,
        kind: "belt",
        label: rings.label,
        subtitle: "Leftovers of formation · a ring round its world",
        parent: c.around_address,
        ring: { inner_m: c.a_min_au * AU_M, outer_m: c.a_max_au * AU_M, tau: null, albedo: null, cloud: c.address },
        facts: [rings.name],
        stamps: ["generated"],
        tags: [],
      });
      continue;
    }
    if (c.around || !(c.a_max_au > c.a_min_au) || c.kind === "scattered-disc") continue;
    const name = c.kind === "oort" ? "Oort cloud" : c.kind.replace(/-/g, " ").replace(/^./, (x) => x.toUpperCase());
    const shape = cloudShape(c);
    // A system has one Oort cloud: F5 can fill it from several stirred belts, and those reservoirs are drawn as one shell.
    const same = c.kind === "oort" ? oort : undefined;
    if (same) {
      same.clouds!.push(c.address);
      same.band_au = [Math.min(same.band_au![0], c.a_min_au), Math.max(same.band_au![1], c.a_max_au)];
      same.subtitle = `Leftovers of formation · a sphere round the system, ${roughAu(same.band_au[0])} to ${roughAu(same.band_au[1])} AU`;
      continue;
    }
    const its = called(c.address, name);
    const span = `${roughAu(c.a_min_au)} to ${roughAu(c.a_max_au)} AU`;
    out.push({
      address: c.address,
      kind: "belt",
      label: its.label,
      subtitle: `Leftovers of formation · ${shape === "sphere" ? `a sphere round the system, ${span}` : span}`,
      ...((c.host ?? star) ? { parent: c.host ?? star } : {}),
      band_au: [c.a_min_au, c.a_max_au],
      shape,
      facts: [its.name],
      stamps: ["generated"],
      tags: [],
    });
    if (c.kind === "oort") (oort = out[out.length - 1]!).clouds = [c.address];
  }
  return out;
}

const roughAu = (a: number) => (a >= 100 ? sayNumber(a, 0, { decimals: 0 }) : sayNumber(a, 2));

/**
 * A belt's band on the chart, in AU from its star: its inner and outer edges when the save gives them at orbital scale
 * (V3 belts carry radiusInnerKm and radiusOuterKm), else a band of ±10 % about its orbit. Undefined when neither is known.
 */
export function beltBand(sma_m: number | undefined, inner_m: number | undefined, outer_m: number | undefined): [number, number] | undefined {
  if (inner_m !== undefined && outer_m !== undefined && outer_m > inner_m && outer_m > 1e9) return [inner_m / AU_M, outer_m / AU_M];
  if (sma_m !== undefined && sma_m > 0) return [(sma_m * 0.9) / AU_M, (sma_m * 1.1) / AU_M];
  return undefined;
}
function f(field: string, label: string, value: number | string, unit?: string, source: SceneFact["source"] = "authored", kernel?: SceneFact["kernel"]): SceneFact {
  // Shown to three figures; but what a person set is kept whole, so 5,123 km does not read back as 5,120 (ED16).
  const v = typeof value === "number" ? round(value) : value;
  const whole = typeof value === "number" && source === "authored" && kernel ? roundTo(value, 12) : v;
  // A value the universe holds at a kernel field can be typed over (it becomes the GM's, authored); one the physics
  // works out from others cannot.
  const editable = !!kernel && source !== "derived";
  return { field, label, value: whole, ...(unit ? { unit } : {}), display: unit ? `${v} ${unit}` : String(v), editable, source, ...(kernel ? { kernel } : {}) };
}
/** The kernel field a shown value is held at, and how many SI units one shown unit is. */
const at = (field: string, per_unit = 1): SceneFact["kernel"] => ({ field, per_unit });
const SURFACE_T = "planet.surface_temperature";
/** Where a thing's name is held, the one that wins first (the kernel's `typed_common`): a typed common name, its own, a V3 save's. */
const NAME_HELD = ["name.common", "name", "v3.name"] as const;
/** The name a thing's facts hold, or null when nobody has given it one. */
export function heldName(row: Readonly<Record<string, Json>> | undefined): string | null {
  for (const k of NAME_HELD) {
    const v = row?.[k];
    if (typeof v === "string" && v) return v;
  }
  return null;
}
/**
 * A thing's name as its card's own line, typed over like any figure: a star, a world, a moon, a belt or the system
 * itself. `shown` is what it goes by. A thing nobody has named has nothing to go back to, so Undo takes the name away
 * again (`unset`) rather than writing the stand-in down.
 */
export function nameFact(row: Readonly<Record<string, Json>> | undefined, shown: string): SceneFact {
  const field = typeof row?.["name.common"] === "string" && row["name.common"] ? "name.common" : "name";
  const unset = !(typeof row?.[field] === "string" && row[field]);
  return { field: "name", label: "Name", value: shown, display: shown, editable: true, source: "authored", kernel: { field, per_unit: 1, ...(unset ? { unset } : {}) } };
}
/** Spread phases so bodies do not stack: a deterministic step of the golden angle. */
const phase = (i: number) => (i * 137.507764) % 360;
const sizeTag = (m_earth: number) => (m_earth < 0.5 ? "size:small" : m_earth < 10 ? "size:medium" : "size:large");

// ── V3 import ──

export interface ImportedSystem {
  address: string;
  name: string;
  bodies: number;
}

/** The systems an import holds, in save order. */
export function importedSystems(r: V3Imported): ImportedSystem[] {
  const keys = Object.keys(r.facts);
  return keys
    .filter((a) => kindOf(a) === "sys")
    .map((a) => ({ address: a, name: String(r.facts[a]?.["name"]?.value ?? r.facts[a]?.["v3.name"]?.value ?? a), bodies: keys.filter((k) => k.startsWith(a + "/")).length }));
}

// A V3 role SSE4 has no word for must never fall through to "planet": round a planet that reads as a moon (a ship
// came in as one, 15 Dec 2026), so ships and stations keep their own kinds.
const ROLE_KIND: Record<string, string> = { star: "star", planet: "planet", moon: "moon", belt: "belt", ring: "belt", construct: "station", station: "station", ship: "ship", barycenter: "barycentre", barycentre: "barycentre" };

/** One imported system as a scene the chart can draw. Values are the save's own (authored); honesty marks become stamps. */
export function sceneFromImport(r: V3Imported, system: string): SystemScene {
  const facts = r.facts;
  const num = (a: string, k: string) => {
    const v = facts[a]?.[k]?.value;
    return typeof v === "number" ? v : undefined;
  };
  const str = (a: string, k: string) => {
    const v = facts[a]?.[k]?.value;
    return typeof v === "string" ? v : undefined;
  };
  const role = (a: string) => str(a, "v3.roleHint") ?? str(a, "body.kind") ?? (a.includes("/craft:") ? "construct" : "planet");
  // Stars first, the rest in address order (V3 keys sort `body:@` before `star:@`).
  const inside = starsFirst(Object.keys(facts).filter((a) => a.startsWith(system + "/")), role);
  const stars = inside.filter((a) => role(a) === "star");
  const primary = stars.find((a) => !str(a, "parent")) ?? stars[0];
  let i = 0;
  const subjects: SceneSubject[] = inside.map((a) => {
    const kind = ROLE_KIND[role(a)] ?? "planet";
    const name = str(a, "name") ?? str(a, "v3.name") ?? lastOf(a);
    const mass = num(a, "body.mass");
    const radius = num(a, "body.radius");
    const sma = num(a, "orbit.semi_major_axis");
    const parent = str(a, "parent") ?? str(a, "orbit.host");
    const out: SceneFact[] = [f("name", "Name", name)];
    if (kind === "star") {
      if (mass !== undefined) out.push(f("mass_sun", "Mass", mass / M_SUN, "M☉"));
      if (radius !== undefined) out.push(f("radius_sun", "Radius", radius / R_SUN_M, "R☉"));
      const t = num(a, "star.effective_temperature");
      if (t !== undefined) out.push(f("teff_k", "Surface", t, "K"));
    } else {
      if (sma !== undefined) out.push(f("a_au", "Orbit", sma / AU_M, "AU"));
      const e = num(a, "orbit.eccentricity");
      if (e !== undefined) out.push(f("eccentricity", "Eccentricity", e));
      if (mass !== undefined) out.push(f("mass_earth", "Mass", mass / M_EARTH, "M⊕"));
      if (radius !== undefined) out.push(f("radius_earth", "Radius", radius / R_EARTH_M, "R⊕"));
      const day = num(a, "body.rotation_period");
      if (day !== undefined) out.push(f("day_h", "Day", day / 3600, "h"));
    }
    const marked = r.report.honesty_marks.includes(a);
    const band = kind === "belt" && (!parent || parent === primary) ? beltBand(sma, num(a, "body.radius_inner"), num(a, "body.radius_outer")) : undefined;
    return {
      address: a,
      kind,
      label: name,
      subtitle: `Imported from V3 · ${role(a)}`,
      ...(a !== primary && parent ? { parent } : {}),
      ...(band ? { band_au: band, shape: v3BeltShape(name, band) } : a !== primary && sma !== undefined ? { orbit: { a_au: sma / AU_M, phase_deg: phase(i++) } } : {}),
      facts: out,
      stamps: ["authored", "imported", ...(marked ? ["impossible"] : [])],
      tags: mass !== undefined && kind !== "star" ? [sizeTag(mass / M_EARTH)] : [],
    };
  });
  const age = num(system, "system.age");
  const now_yr = age !== undefined ? age / Number(YEAR_S) : 4.6e9;
  const far = Math.max(1, ...subjects.filter((s) => s.orbit && s.parent === primary).map((s) => s.orbit!.a_au));
  return {
    schema: "sse.scene.system/0",
    fixture: false,
    universe: { id: r.universe.replace(/^u:/, ""), seed: str(system, "v3.seed") ?? r.universe },
    system,
    title: str(system, "name") ?? str(system, "v3.name") ?? "Imported system",
    subtitle: `Imported from a V3 ${r.report.source_kind}${r.report.v3_app_version ? ` (V3 ${r.report.v3_app_version})` : ""} · preview, not yet in the campaign`,
    now_yr,
    span_yr: [0, Math.max(now_yr * 2, 1e10)],
    surveyed_to_au: Math.ceil(far * 1.5),
    subjects,
    events: [],
  };
}

/** The report in a few plain lines, for the screen's summary. */
export function reportSummary(rep: ImportReport): { line: string; outside: ImportDifference[]; within: number } {
  const outside = rep.differences.filter((d) => !d.within);
  const c = rep.counts;
  const parts = [`${c.systems ?? 0} ${c.systems === 1 ? "system" : "systems"}`, `${c.bodies ?? 0} bodies`, `${c.facts ?? 0} facts`];
  return { line: parts.join(", "), outside, within: rep.differences.length - outside.length };
}

// ── Formation ──

/** The slice nearest a time, in Myr since formation. */
function sliceAt(r: FormationRan, t_myr: number) {
  let best = r.run.history.slices[0];
  for (const s of r.run.history.slices) if (Math.abs(s.t_myr - t_myr) < Math.abs((best?.t_myr ?? 0) - t_myr)) best = s;
  return best;
}

export function worldWords(w: FormationWorld): string {
  const m = w.mass_earth;
  const wet = w.water_fraction > 0.05;
  const kind =
    w.envelope === "giant"
      ? m > 50
        ? "gas giant"
        : "ice giant"
      : w.envelope === "kept"
        ? wet
          ? "water-rich world under a thin hydrogen veil"
          : "world under a thin hydrogen veil"
        : wet
          ? "water-rich world"
          : w.desiccated
            ? "dry rock"
            : w.envelope === "stripped"
              ? "rocky world, its first air stripped"
              : "rocky world";
  return `${round(m, 2)} M⊕ ${kind}`;
}

/** A formation run as a scene: the star at the system's age now, each world with its mass, orbit and surface. */
export function sceneFromFormation(r: FormationRan, seed: string): SystemScene {
  const h = r.run.history;
  const age_myr = h.inheritance.age_gyr * 1000;
  const slice = sliceAt(r, age_myr);
  const star = slice?.stars[0];
  const starAddr = h.stars[0]?.address ?? `${r.system}/star:0`;
  const many = h.stars.length > 1;
  const surf = new Map(r.surfaces.map((s) => [s.address, s]));
  const value = (w: FormationWorld, k: string) => {
    const v = w.facts.find((x) => x.kind === k)?.value;
    return typeof v === "number" ? v : undefined;
  };
  const subjects: SceneSubject[] = [
    {
      address: starAddr,
      kind: "star",
      label: many ? "Star 1" : "Star",
      subtitle: star ? `${star.phase.replace(/-/g, " ")} star, ${round(star.mass, 2)} M☉` : "star",
      facts: [
        f("name", "Name", many ? "Star 1" : "Star"),
        ...(star ? [f("mass_sun", "Mass", star.mass, "M☉", "derived"), f("luminosity_sun", "Luminosity now", star.luminosity, "L☉", "derived"), f("radius_sun", "Radius", star.radius, "R☉", "derived"), f("teff_k", "Surface", star.teff, "K", "derived")] : []),
      ],
      stamps: ["generated"],
      tags: [],
    },
  ];
  // Companions, drawn round the primary as the universe will hold them once adopted (orbit host star 0).
  h.stars.forEach((c, k) => {
    if (k === 0 || !c.orbit) return;
    const now = slice?.stars[k];
    const name = `Star ${k + 1}`;
    subjects.push({
      address: c.address,
      kind: "star",
      label: name,
      subtitle: now ? `companion, ${now.phase.replace(/-/g, " ")} star, ${round(now.mass, 2)} M☉` : "companion star",
      parent: starAddr,
      orbit: { a_au: c.orbit.semi_major_axis_au, phase_deg: phase(k + 100) },
      facts: [
        f("name", "Name", name),
        f("a_au", "Orbit", c.orbit.semi_major_axis_au, "AU", "derived"),
        f("eccentricity", "Eccentricity", c.orbit.eccentricity, undefined, "derived"),
        ...(now ? [f("mass_sun", "Mass", now.mass, "M☉", "derived"), f("luminosity_sun", "Luminosity now", now.luminosity, "L☉", "derived"), f("radius_sun", "Radius", now.radius, "R☉", "derived"), f("teff_k", "Surface", now.teff, "K", "derived")] : []),
      ],
      stamps: ["generated"],
      tags: [],
    });
  });
  // BX6: a world grown round a companion is addressed under that star and circles it.
  const hostOf = (address: string) => {
    const ns = parentAddress(address);
    return h.stars.some((x) => x.address === ns) ? ns : starAddr;
  };
  r.run.worlds.forEach((w, i) => {
    const a = value(w, "orbit.semi_major_axis");
    const s = surf.get(w.address);
    const name = `World ${i + 1}`;
    const pinned = r.pinned?.matches.find((m) => m.world === w.address);
    subjects.push({
      address: w.address,
      kind: "planet",
      label: name,
      subtitle: worldWords(w) + (s?.regime_label ? ` · ${s.regime_label.toLowerCase()}` : ""),
      parent: hostOf(w.address),
      ...(a !== undefined ? { orbit: { a_au: a / AU_M, phase_deg: phase(i) } } : {}),
      facts: [
        f("name", "Name", name),
        ...(a !== undefined ? [f("a_au", "Orbit", a / AU_M, "AU", "derived")] : []),
        ...((e) => (e !== undefined ? [f("eccentricity", "Eccentricity", e, undefined, "derived")] : []))(value(w, "orbit.eccentricity")),
        f("mass_earth", "Mass", w.mass_earth, "M⊕", "derived"),
        f("radius_earth", "Radius", w.radius, "R⊕", "derived"),
        ...(s ? [f("surface_k", "Surface", s.t_surface_now_k, "K", "derived")] : []),
      ],
      stamps: ["generated", ...(pinned ? ["authored"] : []), ...(s?.speculative ? ["speculative"] : [])],
      tags: [sizeTag(w.mass_earth)],
    });
  });
  // Belts, discs and the Oort cloud round the star (F5 leftovers).
  subjects.push(...cloudSubjects(r.run.leftovers?.clouds ?? [], starAddr));
  for (const o of r.run.others ?? []) subjects.push(...cloudSubjects(o.leftovers.clouds, o.host));
  const events = [...h.events, ...r.run.events]
    .filter((e) => e.text)
    .map((e, i) => ({ id: `f${i}`, at_yr: e.t_myr * 1e6, label: e.text!.length > 60 ? e.text!.slice(0, 57) + "…" : e.text!, tone: "past" as const }));
  const far = Math.max(1, ...subjects.filter((s) => s.orbit).map((s) => s.orbit!.a_au));
  return {
    schema: "sse.scene.system/0",
    fixture: false,
    universe: { id: "generated", seed },
    system: r.system,
    title: `Seed "${seed}"`,
    subtitle: `Grown by the ${r.run.block} formation pipeline · preview, not yet in the campaign`,
    now_yr: age_myr * 1e6,
    span_yr: [0, Math.max(age_myr * 2e6, 1e10)],
    surveyed_to_au: Math.ceil(far * 1.5),
    subjects,
    events,
  };
}

/** How many of a run's worlds a companion star grew in its own disc (BX6: they are addressed under that star). */
export function companionWorlds(r: FormationRan): number {
  const stars = new Set(r.run.history.stars.slice(1).map((s) => s.address));
  return r.run.worlds.filter((w) => stars.has(parentAddress(w.address))).length;
}

/** Why a run made no worlds, in words, when the growth stage says so. */
export function noWorldsWhy(r: FormationRan): string | null {
  if (r.run.worlds.length) return null;
  const gone = r.run.growth.events.find((e) => (e.type ?? e.kind) === "gas-gone");
  const g0 = r.run.history.inheritance.fuv_g0;
  return gone
    ? `No worlds formed: the disc's gas was gone after ${round(gone.t_myr, 2)} Myr${g0 > 1000 ? `, stripped by a bright neighbour (far-UV field ${Math.round(g0)} G₀)` : ""}. Try another seed, or pin the star's mass.`
    : "No worlds formed in this run.";
}

// ── Adopting (V13 part 2) ──

/** `adopt`'s answer: the events written, the systems they hold, how many facts, the new state hash. */
export interface Adopted {
  type: "adopted";
  events: string[];
  systems: string[];
  facts: number;
  state_hash: string;
}
/** One line of the kernel's `systems` list. */
export interface ListedSystem {
  system: string;
  source: "v3" | "formation" | "facts" | string;
  name?: string;
  addresses: string[];
  adopted_event?: string;
}
/** A listed system's title: its own name, else the seed a grown system's address was made from. */
export function listedTitle(x: ListedSystem): string {
  if (x.name) return x.name;
  const tail = lastOf(x.system);
  return x.source === "formation" && tail.startsWith("sys:@") ? `Seed "${tail.slice(5).replace(/-/g, " ")}"` : tail;
}
/** Whether a listed system goes on the campaign's lists of systems when it is reopened. One grown or imported does. One
 * known only by its facts does when it stands on its own under the universe's root with a name, as a catalogue's or a
 * pack's system does once entered (the Solar System, Samsa); a star drawn in the galaxy that somebody noted a fact on
 * (`…/halo:…/cell:…/sys:…`) does not. */
export function isCampaignSystem(x: Pick<ListedSystem, "system" | "source" | "name">, universe: string): boolean {
  if (x.source !== "facts") return true;
  const root = `u:${universe}/`;
  return !!x.name && x.system.startsWith(`${root}sys:`) && !x.system.slice(root.length).includes("/");
}
/** `resolved_system`'s answer: the system as the universe now holds it. */
/** Where a fact came from, as `resolved_system` says it. */
export interface FactEvidence {
  evidence: string;
  by: string;
  /** On a star's luminosity: what its size and heat give instead, W, where they are as well stated and disagree. */
  size_and_heat_w?: number;
  /** What the record says, where the kernel reads another. */
  was?: number;
  /** On a catalogued surface temperature that no longer holds: what has changed since. */
  scaled_by?: ("star" | "orbit" | "albedo")[];
}

/** The law of a star's light: what the kernel says set a size, heat or light that gave way to the other two. */
const STAR_LIGHT = "sse.star.luminosity";

const SCALED_BY = { star: "its star's light", orbit: "its distance from its star", albedo: "how much light it sends back" };

/** What changed since a world's temperature was catalogued, in words. */
function scaledWords(by: NonNullable<FactEvidence["scaled_by"]>): string {
  const what = by.map((x) => SCALED_BY[x]);
  const list = what.length > 1 ? `${what.slice(0, -1).join(", ")} and ${what.at(-1)}` : (what[0] ?? "something it depends on");
  return `Catalogued at {other}. Scaled to {now} because ${list} ${what.length > 1 ? "have" : "has"} changed since: worked out, not measured.`;
}

export interface SystemResolved {
  type: "system_resolved";
  system: string;
  source: "formation" | "v3" | "facts" | string;
  at_s?: number;
  facts: Record<string, Record<string, Json>>;
  /** Per fact: its evidence label and the kind of event that set it (kernel 7c1ed04). */
  evidence?: Record<string, Record<string, FactEvidence>>;
  spec?: import("./fate.ts").SystemSpec;
  /**
   * The universe second the system was born (time design section 4, `system.birth`), exact: a screen that counts
   * time from the star's birth draws universe second `birth_s + age`. Absent when the kernel has no spec for it. Kept as
   * its exact digits (past 2^53 a JSON number would round it), so the reply stays plain JSON: read it with `BigInt`.
   */
  birth_s?: string;
  surfaces: { address: string; kind: string; t_surface_now_k: number; regime_label?: string; speculative: boolean; locked?: boolean }[];
  tiles: Json[];
  refused: Json[];
  /** F5's leftover clouds for a grown system (kernel PR 64); omitted when empty and for V3 and facts systems. */
  clouds?: LeftoverCloud[];
}

/** What a body of a belt or cloud goes by until someone names it: "Comet, 3.4 km". */
export const smallLabel = (kind: string, diameter_km: number): string => `${kind === "comet" ? "Comet" : "Asteroid"}, ${sayNumber(diameter_km, 2)} km`;
/** The kinds of body there are too many of for a map to show them all. */
const SMALL: ReadonlySet<string> = new Set(["asteroid", "comet"]);
/** A body of a belt or cloud, on record because somebody picked it. */
const ofCloud = (a: string) => a.includes("/cloud:") && a.includes("/obj:");

/**
 * A system the universe holds, as a scene: read back with `resolved_system`
 * after `adopt` (or after a look-ahead's write-back), so the chart draws the
 * kernel's facts, not the preview it was made from. Names come from the save
 * (v3.name); a grown system's bodies are "Star", "World 1" and on, by orbit.
 * `at_s` is the date it was read at, when that is not the campaign's now.
 */
export function sceneFromResolved(r: SystemResolved, title?: string, at_s?: bigint): SystemScene {
  const facts = r.facts;
  const val = (a: string, k: string) => facts[a]?.[k];
  const num = (a: string, k: string) => (typeof val(a, k) === "number" ? (val(a, k) as number) : undefined);
  const str = (a: string, k: string) => (typeof val(a, k) === "string" ? (val(a, k) as string) : undefined);
  const system = r.system;
  const role = (a: string) => str(a, "v3.roleHint") ?? (str(a, "body.kind") ? str(a, "body.kind")! : /\/star:[^/]*$/.test(a) ? "star" : a.includes("/craft:") ? "construct" : a.includes("/cloud:") ? "belt" : "planet");
  const inside = starsFirst(Object.keys(facts).filter((a) => a.startsWith(system + "/")), role);
  // Swallowed by its star, or set loose by its collapse (BV4): gone from the system.
  const gone = (a: string) => val(a, "body.engulfed") === true || val(a, "body.unbound") === true;
  const bodies = inside.filter((a) => !gone(a) && (num(a, "body.mass") !== undefined || role(a) !== "planet"));
  const stars = bodies.filter((a) => role(a) === "star");
  // The primary goes round nothing. A catalogued companion (a door's sheet) has no record parent either, only its
  // orbit host, so a star without a parent is not enough: in Alpha Centauri, B's address sorts before A's.
  const free = (a: string) => !str(a, "parent") && !str(a, "orbit.host");
  const primary = stars.find((a) => free(a) && num(a, "body.mass") !== undefined) ?? stars.find((a) => !str(a, "parent") && num(a, "body.mass") !== undefined) ?? stars[0];
  const grown = r.source === "formation";
  const worldOrder = bodies.filter((a) => role(a) !== "star" && !ofCloud(a)).sort((x, y) => (num(x, "orbit.semi_major_axis") ?? 0) - (num(y, "orbit.semi_major_axis") ?? 0));
  const surf = new Map(r.surfaces.map((s) => [s.address, s]));
  const nameOf = (a: string) => heldName(facts[a]) ?? (role(a) === "star" ? (stars.length > 1 ? `Star ${stars.indexOf(a) + 1}` : "Star") : ofCloud(a) ? smallLabel(role(a), (2 * (num(a, "body.radius") ?? 0)) / 1000) : `World ${worldOrder.indexOf(a) + 1}`);
  // Each value is marked by the evidence the kernel holds for it: set in the save (authored, or authored against the
  // physics), from a real catalogue, or the physics' own (resolved by formation, derived by ageing).
  const evOf = (a: string, k: string) => r.evidence?.[a]?.[k];
  const srcOf = (a: string, k: string): SceneFact["source"] => {
    const e = evOf(a, k)?.evidence;
    if (!e) return grown ? "derived" : "authored";
    return e === "authored" || e === "authored-impossible" || e === "narrative" ? "authored" : e === "catalogued" ? "catalogued" : e === "resolved" ? "resolved" : "derived";
  };
  const aged = (a: string) => Object.values(r.evidence?.[a] ?? {}).some((e) => e.by === "time.aged");
  // The save's own bookkeeping (v3.name, v3.id and so on) is authored by definition, so only physical values decide the
  // stamps, except V3's overrides and anomalies, which carry the honesty mark (authored-impossible).
  // Bookkeeping (names, text, provenance, labels, the parked V3 fields) says nothing about where a value came from.
  const bookkeeping = (k: string) => k === "name" || k.startsWith("name.") || k === "body.kind" || k === "description" || k.startsWith("description.") || k.startsWith("import.") || k.startsWith("tag.") || k.startsWith("observe.") || k.startsWith("v3.");
  const classes = (a: string) => new Set(Object.entries(r.evidence?.[a] ?? {}).filter(([k, e]) => !bookkeeping(k) || e.evidence === "authored-impossible").map(([, e]) => e.evidence));
  let i = 0;
  const subjects: SceneSubject[] = bodies
    .filter((a) => a === primary || num(a, "orbit.semi_major_axis") !== undefined || role(a) === "star" || (ROLE_KIND[role(a)] === "belt" && num(a, "body.radius_outer") !== undefined))
    .map((a) => {
      const kind = ROLE_KIND[role(a)] ?? "planet";
      const name = nameOf(a);
      const mass = num(a, "body.mass");
      const radius = num(a, "body.radius");
      const sma = num(a, "orbit.semi_major_axis");
      // A grown companion star's record parent is the system itself (formation writes every star under it); the body
      // it goes round is its orbit host. A parent that is the system names no body, so the host wins: otherwise the
      // companion belongs to no frame and no view draws it.
      const recordParent = str(a, "parent");
      const parent = (recordParent && recordParent !== system ? recordParent : undefined) ?? str(a, "orbit.host");
      const s = surf.get(a);
      const out: SceneFact[] = [nameFact(facts[a], name)];
      if (kind === "star") {
        // Its formal class as the kernel reads it at this date (sse_formation::spectral): a label, never physics.
        const sc = str(a, "star.spectral_class");
        if (sc) out.push(f("spectral", "Class", sc, undefined, "derived"));
        if (mass !== undefined) out.push(f("mass_sun", "Mass", mass / M_SUN, "M☉", srcOf(a, "body.mass"), at("body.mass", M_SUN)));
        // One of size, heat and light is always worked out from the other two, and which one follows what is typed: so each
        // can still be typed over.
        const typed = (x: SceneFact): SceneFact => (evOf(a, x.kernel!.field)?.by === STAR_LIGHT ? { ...x, editable: true } : x);
        if (radius !== undefined) out.push(typed(f("radius_sun", "Radius", radius / R_SUN_M, "R☉", srcOf(a, "body.radius"), at("body.radius", R_SUN_M))));
        const t = num(a, "star.effective_temperature");
        if (t !== undefined) out.push(typed(f("teff_k", "Surface", t, "K", srcOf(a, "star.effective_temperature"), at("star.effective_temperature"))));
        const l = num(a, "star.luminosity");
        const own = evOf(a, "star.luminosity")?.size_and_heat_w;
        const beside = own === undefined ? {} : { beside: { value: own / L_SUN_W, says: "Stated {now}; its size and heat give {other}. Its worlds are lit by the stated figure." } };
        if (l !== undefined) out.push({ ...typed(f("luminosity_sun", "Luminosity", l / L_SUN_W, "L☉", srcOf(a, "star.luminosity"), at("star.luminosity", L_SUN_W))), ...beside });
        const ph = str(a, "star.phase");
        if (ph) out.push(f("phase", "Phase", ph.replace(/[-_]/g, " "), undefined, srcOf(a, "star.phase")));
        // A companion's orbit's shape, and the gas a star in a close pair is giving its partner (GP3): what the
        // drawing of the pair reads (pair-look.ts), and a GM's fact.
        const se = num(a, "orbit.eccentricity");
        if (se !== undefined && a !== primary) out.push(f("eccentricity", "Eccentricity", se, undefined, srcOf(a, "orbit.eccentricity"), at("orbit.eccentricity")));
        const tr = num(a, "star.transfer_rate");
        if (tr !== undefined && tr > 0) out.push(f("transfer_msun_yr", "Gas given", (tr * constant("yr_julian")) / M_SUN, "M☉/yr", srcOf(a, "star.transfer_rate")));
      } else {
        if (sma !== undefined) out.push(f("a_au", "Orbit", sma / AU_M, "AU", srcOf(a, "orbit.semi_major_axis"), at("orbit.semi_major_axis", AU_M)));
        const e = num(a, "orbit.eccentricity");
        if (e !== undefined) out.push(f("eccentricity", "Eccentricity", e, undefined, srcOf(a, "orbit.eccentricity"), at("orbit.eccentricity")));
        if (mass !== undefined) out.push(f("mass_earth", "Mass", mass / M_EARTH, "M⊕", srcOf(a, "body.mass"), at("body.mass", M_EARTH)));
        if (radius !== undefined) out.push(f("radius_earth", "Radius", radius / R_EARTH_M, "R⊕", srcOf(a, "body.radius"), at("body.radius", R_EARTH_M)));
        const day = num(a, "body.rotation_period");
        if (day !== undefined) out.push(f("day_h", "Day", day / 3600, "h", srcOf(a, "body.rotation_period"), at("body.rotation_period", 3600)));
        // The world's oblateness in its gravity (J2): it moves the resonances that shape its rings (VP-R3).
        const j2 = num(a, "body.j2");
        if (j2 !== undefined) out.push(f("j2", "J2", j2, undefined, srcOf(a, "body.j2"), at("body.j2")));
        if (s) {
          // Stated in the record and shown as it stands there (the clock may have drifted it a hair), or worked out: then
          // "why?" is the climate flow's steps, which the kernel fills in from the world itself.
          const t = s.t_surface_now_k;
          const said = num(a, SURFACE_T);
          const scaled = evOf(a, SURFACE_T);
          const stated = at_s === undefined && !scaled?.scaled_by && evOf(a, SURFACE_T) && said !== undefined && Math.abs(said - t) <= 1e-3 * t;
          // The value goes on whole: rounded in kelvin first, 32.6 °C would read as 32.9 °C.
          const fact = { ...f("surface_k", "Surface", t, "K", stated ? srcOf(a, SURFACE_T) : "derived"), value: stated ? said! : t };
          const beside = scaled?.scaled_by && scaled.was !== undefined ? { beside: { value: scaled.was, says: scaledWords(scaled.scaled_by) } } : {};
          const steps = { flow: "sse.base.planet-climate", inputs: {}, world: { system, body: a }, ...(at_s === undefined ? {} : { at_s }), kind: SURFACE_T, shown: t };
          out.push(stated ? fact : { ...fact, ...beside, why: steps });
        }
      }
      // The GM's own pictures and the one it opens on (views/pictures): carried for the card, never shown as facts.
      for (const k of PICTURE_FIELDS) {
        const v = facts[a]?.[k];
        if (v !== undefined && v !== null) out.push({ field: k, label: k, value: v as Json, display: "", editable: false, source: "authored" });
      }
      const band = kind === "belt" && (!parent || parent === primary) ? beltBand(sma, num(a, "body.radius_inner"), num(a, "body.radius_outer")) : undefined;
      // A belt round a world, not the star, is its ring: edges from the world's centre, and what it is made of.
      const rin = num(a, "body.radius_inner");
      const rout = num(a, "body.radius_outer");
      const tlo = num(a, "ring.optical_depth_low");
      const thi = num(a, "ring.optical_depth_high");
      const ring = kind === "belt" && parent && parent !== primary && rin !== undefined && rout !== undefined && rout > rin ? { inner_m: rin, outer_m: rout, tau: num(a, "ring.optical_depth") ?? null, albedo: num(a, "ring.albedo") ?? num(a, "body.albedo") ?? null, ...(tlo !== undefined && thi !== undefined && thi >= tlo ? { tau_range: [tlo, thi] as [number, number] } : {}) } : undefined;
      // Axial tilt in radians: the kernel's, else the catalogue's obliquity (radians once through the door; over π/2
      // is a retrograde spin, the same lean).
      const tilt = num(a, "body.obliquity") ?? num(a, "body.obliquity");
      return {
        address: a,
        kind,
        ...(SMALL.has(role(a)) ? { small: role(a) as "asteroid" | "comet" } : {}),
        label: name,
        subtitle: `${grown ? "Grown" : r.source === "v3" ? "Imported from V3" : "From the universe's facts"} · ${kind === "star" && str(a, "star.spectral_class") ? starClassWords(str(a, "star.spectral_class")!, str(a, "star.class_family")) : SMALL.has(role(a)) ? role(a) : kind}${aged(a) ? " · aged by a kept look-ahead" : ""}${s?.regime_label ? ` · ${s.regime_label.toLowerCase()}` : ""}`,
        ...(a !== primary && parent ? { parent } : {}),
        ...(band ? { band_au: band, shape: v3BeltShape(name, band) } : a !== primary && sma !== undefined ? { orbit: { a_au: sma / AU_M, phase_deg: phase(i++) } } : {}),
        ...(ring ? { ring } : {}),
        ...(tilt !== undefined && kind !== "belt" ? { tilt_rad: tilt } : {}),
        ...(kind !== "star" && kind !== "belt" && num(a, "body.albedo") !== undefined ? { bond_albedo: num(a, "body.albedo")! } : {}),
        // The tides hold one face to its host (the kernel's surface record, `locked`): the Sizes lineup keeps it still.
        ...(s?.locked || val(a, "spin.host_locked") === true || val(a, "spin.star_locked") === true ? { locked: true } : {}),
        ...(kind === "star" && lightLeftOf(facts[a]) ? { light_left: lightLeftOf(facts[a])! } : {}),
        facts: out,
        stamps: r.evidence
          ? [...(grown ? ["generated"] : r.source === "v3" ? ["imported"] : []), ...(classes(a).has("authored") ? ["authored"] : []), ...(classes(a).has("catalogued") ? ["catalogued"] : []), ...(classes(a).has("authored-impossible") ? ["authored", "impossible"] : []), ...(s?.speculative ? ["speculative"] : [])].filter((x, j, all) => all.indexOf(x) === j)
          : grown ? ["generated", ...(s?.speculative ? ["speculative"] : [])] : ["authored", "imported"],
        tags: mass !== undefined && kind !== "star" ? [sizeTag(mass / M_EARTH)] : [],
      };
    });
  // A grown system's belts, discs and Oort cloud, from F5's clouds as the universe holds them.
  subjects.push(...cloudSubjects((r.clouds ?? []).filter((c) => !subjects.some((x) => x.address === c.address)), primary, facts));
  const age = num(system, "system.age");
  const now_yr = age !== undefined ? age / Number(YEAR_S) : 4.6e9;
  // A body picked out of the far cloud is thousands of times farther than the worlds: it does not stretch the chart.
  const far = Math.max(1, ...subjects.filter((s) => s.orbit && s.parent === primary && !ofCloud(s.address)).map((s) => s.orbit!.a_au));
  return {
    schema: "sse.scene.system/0",
    fixture: false,
    universe: { id: keyOf(rootOf(system)), seed: str(system, "v3.seed") ?? system },
    system,
    title: title ?? heldName(facts[system]) ?? lastOf(system),
    subtitle: `In the campaign · ${grown ? "grown by the formation pipeline" : r.source === "v3" ? "imported from V3" : "from its facts"} · read back from the universe`,
    now_yr,
    span_yr: [0, Math.max(now_yr * 2, 1e10)],
    surveyed_to_au: Math.ceil(far * 1.5),
    subjects,
    events: [],
  };
}
