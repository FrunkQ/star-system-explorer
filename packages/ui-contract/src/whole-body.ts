// The whole-body step (one lens design 3.6, LN2): the floor every 3D, True and Wireframe view draws for every lens.
// Each body is one brightness in the lens's band, worked out by the kernel's light model (`read_light`, sse-light
// emit.rs): its own glow, the starlight it reflects (which reaches it through the one light door, LD1), auroral radio,
// coronae. Nothing here works light out for itself: it asks for each body's power in each band of the master sheet,
// adds the bands seen in the view band, spreads it over the body's disc and lays the bodies on a log scale from the
// brightest in view. A body with none is dark, and that is an answer ("dark is an answer").
//
// Presentation only: never in the state hash.
import { SHEET_BANDS } from "./sheet.ts";
import { sourceView } from "./view-lens.ts";
import type { ViewBand } from "./view-controls.ts";

/** How finely a view draws a lens (design 3.6): marks, whole body, mapped from maps it holds, or the band's own path. */
export type LensStep = "marks" | "whole-body" | "mapped" | "full";
export const STEP_WORDS: Record<LensStep, string> = {
  marks: "each mark painted by its light",
  "whole-body": "each body one brightness, from its light in that band",
  mapped: "mapped across each body from what it is made of",
  full: "drawn along the light's own path",
};

/** One body as `read_light` takes it (sse_light::emit::Conditions): conditions, never a kind. */
export interface LightConditions {
  address: string;
  name?: string;
  radius_m: number;
  own_luminosity_w?: number;
  bond_albedo?: number;
  lit_by?: { address: string; luminosity_w: number; t_k: number; distance_m: number }[];
}
/** One body as `read_light` answers (sse_light::emit::BodyLight): its power in each sheet band. */
export interface BodyLightRead {
  address: string;
  light: { bands: { band: string; power_w: number }[]; total_w: number };
}

/** A body the 3D views know: what read_light needs, read off what they already hold. */
export interface WholeBodyIn {
  id: string;
  parent: string | null;
  radius_m?: number | null;
  /** Its own luminosity, W (a star's output); absent for a world that has none of its own. */
  luminosity_w?: number | null;
  /** Its surface or effective temperature, K. */
  t_k?: number | null;
  bond_albedo?: number | null;
  /** Its distance from its star now, m. */
  distance_m?: number | null;
}

/** The conditions for read_light: each world lit by the star at the root of its branch, at its distance. */
export function lightConditions(bodies: readonly WholeBodyIn[]): LightConditions[] {
  const byId = new Map(bodies.map((b) => [b.id, b]));
  const root = (b: WholeBodyIn): WholeBodyIn | undefined => {
    let x: WholeBodyIn | undefined = b;
    while (x && x.parent) x = byId.get(x.parent);
    return x === b ? undefined : x;
  };
  const out: LightConditions[] = [];
  for (const b of bodies) {
    if (!(b.radius_m && b.radius_m > 0)) continue;
    const star = root(b);
    const lit = star && star.luminosity_w && star.t_k && b.distance_m ? [{ address: star.id, luminosity_w: star.luminosity_w, t_k: star.t_k, distance_m: b.distance_m }] : [];
    out.push({ address: b.id, radius_m: b.radius_m, ...(b.luminosity_w ? { own_luminosity_w: b.luminosity_w } : {}), ...(b.bond_albedo !== null && b.bond_albedo !== undefined ? { bond_albedo: b.bond_albedo } : {}), ...(lit.length ? { lit_by: lit } : {}) });
  }
  return out;
}

const VIEW_OF_BAND = new Map(SHEET_BANDS.filter((b) => b.kind === "light").map((b) => [b.id, sourceView({ band: b.id })]));

/** A body's power in a view band: the sheet bands seen in it, added. */
export function powerIn(read: BodyLightRead, band: ViewBand): number {
  let w = 0;
  for (const p of read.light.bands) if (VIEW_OF_BAND.get(p.band) === band && p.power_w > 0) w += p.power_w;
  return w;
}

/** How many decades below the brightest in view a whole-body picture reaches before a body is drawn dark. */
export const WHOLE_BODY_DECADES = 8;

/**
 * Each body's level in a band, 0 (dark) to 1 (the brightest in view), by surface brightness (power over its disc) on a
 * log scale `decades` deep. Brightness, not total power: a giant world is not brighter for being larger, as on a
 * picture. Bodies with no reading are left out (the view draws them as it can and says so).
 */
export function wholeBodyLevels(reads: readonly BodyLightRead[], radii: ReadonlyMap<string, number>, band: ViewBand, decades = WHOLE_BODY_DECADES): Map<string, number> {
  const sb = new Map<string, number>();
  for (const r of reads) {
    const rad = radii.get(r.address);
    if (!(rad && rad > 0)) continue;
    sb.set(r.address, powerIn(r, band) / (Math.PI * rad * rad));
  }
  const top = Math.max(0, ...sb.values());
  const out = new Map<string, number>();
  for (const [a, v] of sb) out.set(a, top > 0 && v > 0 ? Math.max(0, 1 + Math.log10(v / top) / decades) : 0);
  return out;
}
