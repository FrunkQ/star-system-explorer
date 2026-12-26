// A world's air as the atmosphere pass needs it (R2): scattering
// coefficients at three wavelengths and a scale height. The physics lives in
// the kernel (light track, `read_air_optics`: Rayleigh cross-sections per gas
// with dispersion and King factors from the base-light pack, n = P / kT,
// H = kT / (mu m_u g)); this file only builds the request from a body's facts
// and turns the answer into the renderer's numbers. Gases the kernel's table
// lacks are left out and listed, never invented. Aerosols and absorption are
// not modelled yet (docs/fudges.md).
import { constant, type Json } from "../../ui-contract/src/index.ts";

export const REFERENCES = [
  { text: "Bucholtz, A. (1995). Rayleigh-scattering calculations for the terrestrial atmosphere. Applied Optics 34(15), 2765-2773.", doi: "10.1364/AO.34.002765" },
  { text: "Nishita, T., Sirai, T., Tadamura, K., Nakamae, E. (1993). Display of the Earth taking into account atmospheric scattering. SIGGRAPH 93, 175-182.", doi: "10.1145/166117.166140" },
  { text: "Hillaire, S. (2020). A scalable and production ready sky and atmosphere rendering technique. Computer Graphics Forum 39(4), 13-22.", doi: "10.1111/cgf.14050" },
];

/** The three wavelengths the renderer carries (red, green, blue), metres. */
export const WAVELENGTHS_M = [680e-9, 550e-9, 440e-9] as const;

/** Gases the kernel's `read_air_optics` knows (base-light pack), by the formula the facts use. */
export const KERNEL_GASES: Readonly<Record<string, string>> = { N2: "n2", O2: "o2", Ar: "ar", CO2: "co2", H2: "h2", He: "he", CH4: "ch4", H2O: "h2o", NH3: "nh3", SO2: "so2", CO: "co", Ne: "ne" };

export interface AirFacts {
  pressure_pa: number;
  temperature_k: number;
  gravity_m_s2: number;
  radius_m: number;
  /** Mole fractions by formula; need not sum to 1 (they are normalised). */
  composition: Record<string, number>;
  /** The kernel's optics for this air (`read_air_optics`), once asked. Without it nothing is drawn. */
  optics?: Air | null;
}

export interface Air {
  /** Rayleigh scattering at the surface, per metre, at the three wavelengths. */
  rayleigh_m: [number, number, number];
  scale_height_m: number;
  /** Molecules per m^3 at the surface. */
  density_m3: number;
  /** Mean molecular mass in atomic mass units. */
  mean_molar_mass: number;
  /** Optical depth straight up, per wavelength. */
  zenith_depth: [number, number, number];
  /**
   * LT3: what the gas absorbs at the surface (or a giant's reference level), per metre, red, green, blue: each
   * absorbing gas's band cross-sections from `light_through_gas`, at its mole fraction, times the air's density
   * (true-air.ts `readGasAbsorb`). Extinction only: absorbed light is not scattered on. Absent: none read.
   */
  absorb_m?: [number, number, number];
  /**
   * HZ1: the same absorption wavelength by wavelength within each colour (true-air.ts CHANNEL_NM), whose means are
   * `absorb_m`. A band that takes all its light leaves the clear gaps beside it alone, which a mean over a long path hides.
   */
  absorb_bands_m?: [number[], number[], number[]];
  /**
   * HZ1: the share of the gas above each height, one entry every ABOVE_STEP_M from the ground, cooling as dry air does
   * on the way up (true-air.ts `dryAirAbove`). Absent, one temperature all the way (`gasInFront`).
   */
  above?: number[];
  /** Gases in the mix the kernel's table lacks (left out, and said). */
  unknown_gases: string[];
  /** The share of the mix left out because it is unknown. */
  unknown_share: number;
}

/** A gas by its formula, from the kernel's name for it; one the light does not know keeps the name. */
export const formulaOf = (id: string): string => Object.keys(KERNEL_GASES).find((g) => KERNEL_GASES[g] === id) ?? id;

/** The `read_air_optics` request entry for a body's facts: known gases renormalised, the rest set aside. Null when nothing is known. */
export function airRequest(address: string, f: AirFacts): { air: Json; unknown_gases: string[]; unknown_share: number } | null {
  if (!(f.pressure_pa > 0 && f.temperature_k > 0 && f.gravity_m_s2 > 0)) return null;
  const entries = Object.entries(f.composition).filter(([, x]) => x > 0);
  const total = entries.reduce((a, [, x]) => a + x, 0);
  const known = entries.filter(([g]) => KERNEL_GASES[g]);
  const knownTotal = known.reduce((a, [, x]) => a + x, 0);
  if (!knownTotal) return null;
  return {
    air: { address, gases: known.map(([g, x]) => ({ gas: KERNEL_GASES[g]!, fraction: x / knownTotal })), surface_pressure_pa: f.pressure_pa, surface_temperature_k: f.temperature_k, gravity_m_s2: f.gravity_m_s2 },
    unknown_gases: entries.filter(([g]) => !KERNEL_GASES[g]).map(([g]) => g),
    unknown_share: total ? 1 - knownTotal / total : 0,
  };
}

/** The renderer's air from one `read_air_optics` answer (asked at the three default wavelengths). */
export function airFromOptics(o: { mean_molecular_mass_kg: number; scale_height_m: number; surface_density_m3: number; at: { wavelength_m: number; beta_per_m: number; tau: number }[] }, req: { unknown_gases: string[]; unknown_share: number }): Air {
  const pick = (lam: number) => o.at.reduce((b, x) => (Math.abs(x.wavelength_m - lam) < Math.abs(b.wavelength_m - lam) ? x : b));
  const at = WAVELENGTHS_M.map(pick);
  return {
    rayleigh_m: at.map((x) => x.beta_per_m) as [number, number, number],
    scale_height_m: o.scale_height_m,
    density_m3: o.surface_density_m3,
    mean_molar_mass: o.mean_molecular_mass_kg / constant("m_u"),
    zenith_depth: at.map((x) => x.tau) as [number, number, number],
    unknown_gases: req.unknown_gases,
    unknown_share: req.unknown_share,
  };
}

/** The air to draw: the kernel's optics when they have been read, else none. */
export function air(f: AirFacts): Air | null {
  return f.optics ?? null;
}

/**
 * A world's surface pressure in pascals: a V3 import's `atmosphere.surface_pressure`, else the kernel's and the catalogue's
 * `atmosphere.surface_pressure` (base-sol). Zero when neither is known.
 */
export function surfacePressureOf(facts: Record<string, Json> | undefined): number {
  for (const k of ["atmosphere.surface_pressure", "atmosphere.surface_pressure"]) {
    const p = facts?.[k];
    if (typeof p === "number" && p > 0) return p;
  }
  return 0;
}

/** The kernel's gas ids back to the names compositions use (n2 → N2). */
const GAS_NAMES: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(KERNEL_GASES).map(([name, id]) => [id, name]));

/**
 * A world's gas mix by mole fraction: a V3 import's `v3.atmosphere.composition`, else an `atmosphere.composition_label`
 * fact, else the sheet's facts one per gas (`atmosphere.composition.n2` and so on), else the main gas alone (`atmosphere.main`, as base-sol and the kernel give it) standing for the whole mix
 * until the data sheet carries a fuller one (fudge register). Null when nothing is known or the main gas is "none".
 */
export function gasMixOf(facts: Record<string, Json> | undefined): Record<string, number> | null {
  const v3 = (facts?.["v3.atmosphere"] as { composition?: Record<string, number> } | undefined)?.composition;
  if (v3 && Object.keys(v3).length) return v3;
  const own = facts?.["atmosphere.composition_label"];
  if (own && typeof own === "object" && !Array.isArray(own) && Object.keys(own).length) {
    const out: Record<string, number> = {};
    for (const [g, x] of Object.entries(own)) if (typeof x === "number") out[GAS_NAMES[g.toLowerCase()] ?? g] = x;
    if (Object.keys(out).length) return out;
  }
  // The data sheet's own mix: one fact per gas, `atmosphere.composition.<sheet substance id>` = mole fraction.
  const per: Record<string, number> = {};
  for (const [k, x] of Object.entries(facts ?? {})) {
    if (!k.startsWith("atmosphere.composition.") || typeof x !== "number" || !(x > 0)) continue;
    const id = k.slice("atmosphere.composition.".length);
    per[GAS_NAMES[id.toLowerCase()] ?? id] = x;
  }
  if (Object.keys(per).length) return per;
  const main = facts?.["atmosphere.main"];
  if (typeof main !== "string" || !main || main === "none") return null;
  return { [GAS_NAMES[main.toLowerCase()] ?? main]: 1 };
}

/** The air facts of one body from `resolved_system` facts and its surface record, or null when it has no air. */
export function airFactsOf(facts: Record<string, Json> | undefined, surface: { gravity_m_s2?: number; t_surface_now_k?: number; reference_radius_m?: number } | undefined): AirFacts | null {
  if (!facts) return null;
  const p = surfacePressureOf(facts);
  if (!(p > 0)) return null;
  const comp = gasMixOf(facts);
  const g = surface?.gravity_m_s2;
  const t = surface?.t_surface_now_k;
  const r = surface?.reference_radius_m ?? (typeof facts["body.radius"] === "number" ? (facts["body.radius"] as number) : undefined);
  if (!comp || !g || !t || !r) return null;
  return { pressure_pa: p, temperature_k: t, gravity_m_s2: g, radius_m: r, composition: comp };
}
