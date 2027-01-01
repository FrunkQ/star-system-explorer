// The Atlas's catalogue of fact fields (atlas design section 12.6, check 2): which fields an edition may name, and how
// each numeric one is said through the figures door (figures.ts `say`). The scene carries SI; this table only says
// which quantity a field is and what it is about, so the units engine picks AU for an orbit and Earth masses for a
// planet. Nothing here formats a number.
import { say, type About, type FigureKind } from "../figures.ts";
import type { Depth } from "../depth.ts";
import { describeFact, fact, wordsFor, type PlayerFact, type PlayerSubject, type Vocab } from "../player-scene.ts";

export interface FieldFigure {
  kind: FigureKind;
  /** Which figure of the subject it is ("orbit", "size", "mass", "light"), for the established unit. */
  what?: string;
}

/** Numeric fields of a player scene and the quantity each one is. */
export const FIGURE_FIELDS: Readonly<Record<string, FieldFigure>> = {
  "star.luminosity": { kind: "power", what: "light" },
  "body.mass": { kind: "mass", what: "mass" },
  "body.radius": { kind: "length", what: "size" },
  "orbit.semi_major_axis": { kind: "length", what: "orbit" },
  "orbit.period": { kind: "time" },
  "atmosphere.surface_pressure": { kind: "pressure" },
  "planet.surface_temperature": { kind: "temperature" },
  "surface.liquid_fraction": { kind: "share" },
  "interior.core_mass_fraction": { kind: "share" },
  "interior.water_mass_fraction": { kind: "share" },
  "body.surface_gravity": { kind: "gravity" },
  "body.bulk_density": { kind: "density" },
  "body.escape_velocity": { kind: "speed" },
  "body.rotation_period": { kind: "time" },
  "body.obliquity": { kind: "angle" },
  "body.albedo": { kind: "share" },
  "body.radius_inner": { kind: "length", what: "orbit" },
  "body.radius_outer": { kind: "length", what: "orbit" },
  "orbit.inclination": { kind: "angle" },
  "surface.ice_fraction": { kind: "share" },
  "hydrosphere.water_mass": { kind: "mass", what: "water" },
  "star.effective_temperature": { kind: "temperature" },
  "star.metallicity_z": { kind: "share" },
  "system.age": { kind: "time" },
  "construct.length": { kind: "length", what: "size" },
  "construct.mass": { kind: "mass", what: "mass" },
  "construct.cargo_capacity": { kind: "mass" },
  "construct.power": { kind: "power" },
};

/** Pure numbers with no quantity behind them (an eccentricity): said by the vocabulary's own digits, no unit. */
export const RATIO_FIELDS: readonly string[] = ["orbit.eccentricity", "star.feh", "ring.optical_depth"];

/**
 * The same figure on the GM's card (AT8): the system scene names its lines in display units ("year_d", "surface_k"),
 * the player scene in SI. Where a figure's Why lives on the card, in the order to look. Not a conversion: the Atlas
 * only reads which card line carries the figure's derivation and where its value came from.
 */
export const CARD_FIELDS: Readonly<Record<string, readonly string[]>> = {
  "body.mass": ["body.mass", "mass_earth", "mass_sun"],
  "body.radius": ["body.radius", "radius_earth", "radius_sun"],
  "star.luminosity": ["star.luminosity", "luminosity_sun"],
  "orbit.semi_major_axis": ["orbit.semi_major_axis", "a_au"],
  "orbit.period": ["orbit.period", "year_d"],
  "planet.surface_temperature": ["planet.surface_temperature", "surface_k"],
  "star.effective_temperature": ["star.effective_temperature", "teff_k"],
  "body.rotation_period": ["body.rotation_period", "day_h"],
  "orbit.eccentricity": ["orbit.eccentricity", "eccentricity"],
};

/** The card lines that may carry a figure field, in order: the table's, else the field itself. */
export function cardFieldsOf(field: string): readonly string[] {
  return CARD_FIELDS[field] ?? [field];
}

/** Fields that are counts: said as a whole number, no unit. */
export const COUNT_FIELDS: readonly string[] = ["settlements.count", "settlements.population", "society.tech_level", "construct.crew_max", "station.crew"];

/** Text fields an edition may name (their words come from the vocabulary layer). */
export const TEXT_FIELDS: readonly string[] = ["name", "body.kind", "class", "body.size_label", "body.colour", "star.spectral_type", "atmosphere.composition_label", "atmosphere.makeup", "surface.class", "story.hazards", "story.resources",
  "description", "star.phase", "sea.liquid", "life.present", "life.stage", "life.survey.summary", "life.survey.hazard", "interior.subsurface_ocean", "settlements.label", "society.starport", "construct.design"];

/** True when an edition may name this field: catalogued here, or a story line. */
export function isCatalogued(field: string): boolean {
  return field in FIGURE_FIELDS || COUNT_FIELDS.includes(field) || RATIO_FIELDS.includes(field) || TEXT_FIELDS.includes(field) || field.startsWith("story.");
}

/** The figures engine's scale class for a subject, from what the audience knows of its kind and class. */
export function classOf(s: PlayerSubject): string {
  const k = fact(s, "body.kind")?.value;
  const c = fact(s, "class")?.value;
  if (k === "star") return "star";
  if (k === "moon") return "moon";
  if (k === "ring") return "ring";
  if (k === "belt" || k === "system") return "system";
  if (k === "station" || k === "ship" || k === "vehicle" || k === "construct") return "construct";
  if (typeof c === "string" && /giant|jupiter|neptune|puff|brown-dwarf/.test(c)) return "giant";
  return "planet";
}

/** One fact as the Atlas shows it: its state, its text, and for a figure what the figures door was asked. */
export type FactShown =
  | { state: "known"; text: string; figure?: { si: number; kind: FigureKind; about: About } }
  | { state: "band"; text: string; figure: { si: [number, number]; kind: FigureKind; about: About } }
  | { state: "gap" };

export interface SayIn {
  vocab: Vocab;
  depth?: Depth;
}

/** Whole numbers for counts (no unit, no rounding to say). */
function countText(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n));
}

/**
 * A fact for the Atlas. A fact the audience has not been given, whether the scene carries a placeholder for it or
 * carries nothing, is the same `gap`: the Atlas never reads a placeholder, because the kernel only writes one where a
 * value exists (design section 5: a gap is drawn from the template, never from the value).
 */
export function showFact(s: PlayerSubject, field: string, opts: SayIn): FactShown {
  const f: PlayerFact | undefined = fact(s, field);
  if (!f || (f.value === undefined && !f.band)) return { state: "gap" };
  if (typeof f.value === "boolean") return { state: "known", text: wordsFor(opts.vocab, field).values?.[String(f.value)] ?? (f.value ? "yes" : "no") };
  const fig = FIGURE_FIELDS[field];
  // A star's figure on its system's page (worked.ts, `of`) is said as the star's own.
  const about: About = { class: "of" in f ? "star" : classOf(s), ...(fig?.what ? { what: fig.what } : {}) };
  // A book never says "about": its figures are rounded, and a reader takes that as read (Alex, 1 Jan 2027).
  const sayOpts = { depth: opts.depth ?? "science", about: false };
  if (fig && f.band) {
    const lo = say(f.band[0], fig.kind, about, sayOpts);
    const hi = say(f.band[1], fig.kind, about, { ...sayOpts, hold: lo.rung });
    return { state: "band", text: `${lo.number} to ${hi.text}`, figure: { si: [f.band[0], f.band[1]], kind: fig.kind, about } };
  }
  if (fig && typeof f.value === "number") {
    return { state: "known", text: say(f.value, fig.kind, about, sayOpts).text, figure: { si: f.value, kind: fig.kind, about } };
  }
  if (COUNT_FIELDS.includes(field) && typeof f.value === "number") return { state: "known", text: countText(f.value) };
  if (typeof f.value === "number") {
    // An uncatalogued number: the vocabulary's own reading. No shipped template names one (a test holds this).
    return { state: "known", text: describeFact(opts.vocab, f).text };
  }
  return { state: "known", text: describeFact(opts.vocab, f).text };
}

/**
 * The label a line has: the edition's `line.<field>` word, else the vocabulary's. A page kind may have its own word for
 * a field (`orbit.period@moon`: a moon's time round is no year).
 */
export function lineLabel(labels: Record<string, string>, vocab: Vocab, field: string, kind = ""): string {
  return labels[`line.${field}@${kind}`] ?? labels[`line.${field}`] ?? vocab.fields[`${field}@${kind}`]?.label ?? wordsFor(vocab, field).label;
}
