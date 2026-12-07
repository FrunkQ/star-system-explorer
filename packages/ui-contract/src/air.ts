// The Air box's mix (ED8, editing design section 11A): the whole air as shares by volume that always sum to one. The
// kernel reads `atmosphere.composition.<gas>` (volume fractions) for the climate's gas mix (SOL5), so the box writes
// those fields. Setting one gas's share trades it against the rest, which keep their proportions, so nothing needs fixing
// up by hand; the change is one set of fields, one Undo. Gases under 1% are traces, said in ppm.
import type { Json } from "./json.ts";
import { toSI, type SolSheet } from "./sol.ts";
import { constant } from "./sheet.ts";

export const MIX_FIELD = "atmosphere.composition.";
/** Under this share a gas is a trace (a chip in ppm, not a band of the bar). */
export const TRACE = 0.01;

export interface MixGas {
  gas: string;
  share: number;
}

/** A body's air mix from its facts, largest first (ties by name); empty when it has none. */
export function airMix(facts: Record<string, Json>): MixGas[] {
  const out: MixGas[] = [];
  for (const [k, v] of Object.entries(facts)) {
    if (!k.startsWith(MIX_FIELD) || typeof v !== "number" || !(v >= 0)) continue;
    out.push({ gas: k.slice(MIX_FIELD.length), share: v });
  }
  return out.sort((a, b) => b.share - a.share || (a.gas < b.gas ? -1 : a.gas > b.gas ? 1 : 0));
}

/**
 * Set one gas's share and trade it against the rest, which keep their proportions (a new gas joins the same way).
 * Returns every gas's new share; the sum is one. A share of one leaves only that gas (the others at zero, kept so
 * Undo has them to put back).
 */
export function retrade(mix: readonly MixGas[], gas: string, share: number): MixGas[] {
  const s = Math.min(1, Math.max(0, share));
  const rest = mix.filter((g) => g.gas !== gas);
  const left = rest.reduce((t, g) => t + g.share, 0);
  const out = rest.map((g) => ({ gas: g.gas, share: left > 0 ? (g.share / left) * (1 - s) : rest.length ? (1 - s) / rest.length : 0 }));
  out.push({ gas, share: rest.length ? s : 1 });
  return out.sort((a, b) => b.share - a.share || (a.gas < b.gas ? -1 : a.gas > b.gas ? 1 : 0));
}

/** The fields a retrade writes, for one change: only those that moved. */
export function mixEdits(before: readonly MixGas[], after: readonly MixGas[]): { field: string; before: number | null; value: number }[] {
  const was = new Map(before.map((g) => [g.gas, g.share]));
  return after.filter((g) => was.get(g.gas) !== g.share).map((g) => ({ field: MIX_FIELD + g.gas, before: was.get(g.gas) ?? null, value: g.share }));
}

/** A gas's formula as written (CO₂, N₂, SO₂): the id's letters upper-cased, its digits as subscripts. */
export function formulaOf(gas: string): string {
  const sub = "₀₁₂₃₄₅₆₇₈₉";
  const els = ["he", "ne", "ar", "kr", "xe", "cl", "na"];
  let out = "";
  for (let i = 0; i < gas.length; i++) {
    const c = gas[i]!;
    if (c >= "0" && c <= "9") out += sub[Number(c)];
    else if (els.includes(gas.slice(i, i + 2))) ((out += c.toUpperCase() + gas[i + 1]), i++);
    else out += c.toUpperCase();
  }
  return out;
}

/** Each substance's plain name from the data sheet's substances on the stack (`provides.reference.substances`). */
export function substanceNames(packs: readonly unknown[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of packs) {
    const subs = (p as { provides?: { reference?: { substances?: { id?: string; names?: { plain?: string } }[] } } })?.provides?.reference?.substances;
    for (const s of subs ?? []) if (s.id && s.names?.plain) out.set(s.id, s.names.plain);
  }
  return out;
}

/** An air to start from (design 11A, Kinds for air): a catalogued world's own pressure and mix. */
export interface AirKind {
  id: string;
  /** "Like Mars". */
  label: string;
  pressure_pa: number;
  mix: MixGas[];
  /** Where the figures come from (the Sol sheet's source id). */
  src: string;
}

/**
 * Kinds for air from the catalogued Solar System (packs/base-sol): every body with a measured pressure and mix gives
 * one, so the figures are real and cited, never typed here. Thickest first.
 */
export function airKinds(sol: SolSheet | null): AirKind[] {
  if (!sol) return [];
  const out: AirKind[] = [];
  for (const b of sol.bodies) {
    const p = b.values["atmosphere.surface_pressure"];
    if (!p || typeof p.v !== "number") continue;
    const mix: MixGas[] = [];
    for (const [k, v] of Object.entries(b.values)) if (k.startsWith(MIX_FIELD) && typeof v.v === "number") mix.push({ gas: k.slice(MIX_FIELD.length), share: v.v });
    if (!mix.length) continue;
    out.push({ id: b.id, label: `Like ${b.name}`, pressure_pa: toSI(p, `${b.id} atmosphere.surface_pressure`), mix: mix.sort((a, c) => c.share - a.share), src: p.src });
  }
  return out.sort((a, b) => b.pressure_pa - a.pressure_pa);
}

/**
 * The edits that give a body a kind's air (or a pasted clip's): its pressure, when it has one, and every gas of the
 * kind, and every gas it has now that the kind lacks set to nothing, so the mix is the kind's alone. One change.
 */
export function airKindEdits(facts: Record<string, Json>, k: { pressure_pa: number | null; mix: readonly MixGas[] }): { field: string; value: number; before: Json }[] {
  const out: { field: string; value: number; before: Json }[] = [];
  if (k.pressure_pa !== null) out.push({ field: "atmosphere.surface_pressure", value: k.pressure_pa, before: facts["atmosphere.surface_pressure"] ?? null });
  const now = airMix(facts);
  const has = new Set(k.mix.map((g) => g.gas));
  for (const g of k.mix) out.push({ field: MIX_FIELD + g.gas, value: g.share, before: facts[MIX_FIELD + g.gas] ?? null });
  for (const g of now) if (!has.has(g.gas) && g.share > 0) out.push({ field: MIX_FIELD + g.gas, value: 0, before: g.share });
  return out.filter((e) => e.before !== e.value);
}

/**
 * The substances "Add a gas" can offer, from the data sheet on the stack: not an ion, with phase data that puts it in
 * the air somewhere (a triple point, critical point or vapour pressure), and none boiling above 300 K at one bar
 * (rocket fuels and peroxide are liquids). Plus `also` (gases a catalogued air holds, which the sheet may name only).
 */
export function gasNames(packs: readonly unknown[], also: Iterable<string> = []): Map<string, string> {
  const all = substanceNames(packs);
  const out = new Map<string, string>();
  for (const p of packs) {
    type Ph = Record<string, { v?: number } | undefined>;
    const subs = (p as { provides?: { reference?: { substances?: { id?: string; phases?: Ph }[] } } })?.provides?.reference?.substances;
    for (const s of subs ?? []) {
      if (!s.id || /[+-]/.test(s.id) || !all.has(s.id)) continue;
      const ph = s.phases ?? {};
      const boils = ph.boiling_point_k?.v;
      const airy = ["triple_point_k", "critical_point_k", "vapour_pressure", "saturated_liquid"].some((k) => ph[k]) || (typeof boils === "number" && boils <= 300);
      if (airy && !(typeof boils === "number" && boils > 300)) out.set(s.id, all.get(s.id)!);
    }
  }
  for (const g of also) if (!out.has(g)) out.set(g, all.get(g) ?? formulaOf(g));
  return out;
}

/** The data sheet's substances not yet in the air, by plain name: what "Add a gas" offers. */
export function gasesToAdd(names: ReadonlyMap<string, string>, mix: readonly MixGas[]): { gas: string; name: string }[] {
  const has = new Set(mix.filter((g) => g.share > 0).map((g) => g.gas));
  return [...names].filter(([id]) => !has.has(id)).map(([gas, name]) => ({ gas, name })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

// ---------------------------------------------------------------- Copy air, Paste air (parity audit P4, row A8)
//
// SSE3 let a GM copy a world's atmosphere and paste it onto another, to carry an interesting trace gas across or make a
// strangely coloured giant, and told what temperature the recipe needs. Here the clip is the air as data: the mix by
// volume and the pressure (none for a world with no ground, whose mix is read at its 1 bar level), plus the source's
// temperatures, so the target can say what it needs (audit question 3, answered yes). Pasting goes through the same
// change a gas-by-gas edit uses: one set of fields, one Undo.

/** The air on the clipboard. */
export interface AirClip {
  /** Format tag, so a clip kept in the browser from an older build is not misread. */
  kind: "sse.air/1";
  /** The world it came from, by name ("Neptune"). */
  from: string;
  /** Its surface pressure, Pa; null for a world with no ground (its mix is the 1 bar level's). */
  pressure_pa: number | null;
  mix: MixGas[];
  /** Its temperature at the ground (or 1 bar level), K, when known. */
  t_k: number | null;
  /** Its emission temperature, K, when known (sets how cold the top of its weather gets). */
  teff_k: number | null;
  /** Colourants set by hand on the source (`atmosphere.colourant.<id>`, times what its air would make), when any. */
  colourants?: Record<string, number>;
}

/** A world's air as a clip, or null when it has no mix to copy. */
export function airClip(facts: Record<string, Json>, from: string, t_k: number | null, teff_k: number | null): AirClip | null {
  const mix = airMix(facts).filter((g) => g.share > 0);
  if (!mix.length) return null;
  const p = facts["atmosphere.surface_pressure"];
  const c: AirClip = { kind: "sse.air/1", from, pressure_pa: typeof p === "number" && p > 0 ? p : null, mix, t_k: t_k && t_k > 0 ? t_k : null, teff_k: teff_k && teff_k > 0 ? teff_k : null };
  const tints = colourantFactors(facts);
  if (Object.keys(tints).length) c.colourants = tints;
  return c;
}

/** A clip read back from text (the browser's keep, or the system clipboard), or null when it is not one. */
export function readAirClip(text: string | null | undefined): AirClip | null {
  if (!text) return null;
  try {
    const c = JSON.parse(text) as Partial<AirClip>;
    if (c?.kind !== "sse.air/1" || typeof c.from !== "string" || !Array.isArray(c.mix)) return null;
    const mix = c.mix.filter((g): g is MixGas => typeof g?.gas === "string" && typeof g.share === "number" && g.share > 0);
    if (!mix.length) return null;
    const num = (x: unknown) => (typeof x === "number" && x > 0 ? x : null);
    const out: AirClip = { kind: "sse.air/1", from: c.from, pressure_pa: num(c.pressure_pa), mix, t_k: num(c.t_k), teff_k: num(c.teff_k) };
    const tints: Record<string, number> = {};
    for (const [id, v] of Object.entries(c.colourants ?? {})) if (/^[a-z0-9_]+$/.test(id) && typeof v === "number" && v >= 0 && Number.isFinite(v)) tints[id] = v;
    if (Object.keys(tints).length) out.colourants = tints;
    return out;
  } catch {
    return null;
  }
}

/** Where a copied air is kept in the browser, so it crosses worlds, systems and universes (every Copy air shares it). */
export const AIR_CLIP_KEEP = "sse4.air-clip";

/** The clip kept in this browser, or null (none, or a private window that keeps nothing). */
export function keptAirClip(): AirClip | null {
  try {
    return readAirClip(localStorage.getItem(AIR_CLIP_KEEP));
  } catch {
    return null;
  }
}

/** Keep a clip in the browser and offer it to the system clipboard as text; nothing is written to the universe. */
export function keepAirClip(c: AirClip): void {
  const text = JSON.stringify(c);
  try {
    localStorage.setItem(AIR_CLIP_KEEP, text);
  } catch {
    /* private window: the clip lasts while the page is open */
  }
  void globalThis.navigator?.clipboard?.writeText(text).catch(() => {});
}

/** The 1 bar level a world with no ground is read at, Pa. */
export const ONE_BAR_PA = 1e5;

/**
 * The edits that paste a clip onto a world, and what to say about the pressure. The mix is the clip's alone. The
 * pressure is the clip's; a clip from a world with no ground carries none, so the world keeps its own, and a world with
 * neither (airless ground) gets the 1 bar level the mix was read at. A world with no ground of its own keeps no surface
 * pressure.
 */
export function pasteEdits(facts: Record<string, Json>, clip: AirClip, deck: boolean): { edits: { field: string; value: number; before: Json }[]; pressure: "clip" | "own" | "one-bar" | "none" } {
  const own = facts["atmosphere.surface_pressure"];
  const hasOwn = typeof own === "number" && own > 0;
  const [p, pressure]: [number | null, "clip" | "own" | "one-bar" | "none"] = deck ? [null, "none"] : clip.pressure_pa !== null ? [clip.pressure_pa, "clip"] : hasOwn ? [null, "own"] : [ONE_BAR_PA, "one-bar"];
  const edits = airKindEdits(facts, { pressure_pa: p, mix: clip.mix });
  // The colourants set by hand travel with the air; the target's own hand-set ones the clip lacks go back to nature.
  const tints = clip.colourants ?? {};
  for (const [id, v] of Object.entries(tints)) if (facts[COLOURANT_FIELD + id] !== v) edits.push({ field: COLOURANT_FIELD + id, value: v, before: facts[COLOURANT_FIELD + id] ?? null });
  for (const [id, v] of Object.entries(colourantFactors(facts))) if (!(id in tints) && v !== 1) edits.push({ field: COLOURANT_FIELD + id, value: 1, before: v });
  return { edits, pressure };
}

// ---------------------------------------------------------------- Colour from its trace gases (TC1)
//
// What tints a giant beyond its gases and clouds is a colourant: a haze or chromophore its air makes in starlight, each a
// row of the weather pack (`weather_giants.colourants`) with a material on the data sheet. The kernel works out how much
// each makes from the air (its parent gases, the light, the temperature where it is made) and says why one does not form.
// The world keeps only a factor per colourant, `atmosphere.colourant.<id>`: times what nature makes (1 is nature), or,
// where nature makes none, times the reference world's amount.

export const COLOURANT_FIELD = "atmosphere.colourant.";

/** A world's hand-set colourant factors from its facts. */
export function colourantFactors(facts: Record<string, Json>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(facts)) if (k.startsWith(COLOURANT_FIELD) && typeof v === "number" && v >= 0) out[k.slice(COLOURANT_FIELD.length)] = v;
  return out;
}

/** A colourant the kernel says the air makes (the weather climate answer's `colourants`). */
export interface ColourantMade {
  id: string;
  name: string;
  /** Optical depth through the belts at `at_nm`. */
  optical_depth: number;
  at_nm: number;
  /** What the air makes before any hand-set factor (0 when nature makes none). */
  natural: number;
  set_by_hand: number | null;
  why: string;
}

/** A colourant the air does not make, and why (the answer's `colour_why_not`; id `metal_poor` is the heavy-material note). */
export interface ColourantNot {
  id: string;
  name: string;
  why: string;
}

// ---------------------------------------------------------------- What it needs to look like the source
//
// A pasted air looks like its source where the same gases condense into cloud and haze, and that is set by temperature
// (the pressure and mix came with the paste). Each gas is asked of the kernel's own phase reading (`phase_at`, from the
// data sheet's triple points, vapour curves and phase tables) at its partial pressure at two levels of the air:
// - the ground, or the 1 bar level of a world with no ground;
// - the top of the weather, where an air thicker than 0.1 bar stops convecting (Robinson and Catling 2014, Nature
//   Geoscience 7, 12, doi:10.1038/ngeo2020: a common 0.1 bar tropopause), at the warmer of the radiative skin temperature, T_eff / 2^(1/4), and the dry adiabat from the
//   ground, T (0.1 bar / p)^(2/7). T_eff is the kernel climate's own emission temperature (sunlight absorbed plus heat
//   from inside, `emissionK`). The skin is the grey-air limit and 2/7 is a diatomic gas's R/c_p; both are in the fudge
//   register (`air-paste-levels`). Without an emission temperature only the ground is asked.
// A gas condenses on a world when either level is colder than its condensation temperature there. The margin is how
// much colder (or warmer) the world must be for the gas to behave as it does on the source.

/** The top of the weather in an air thicker than this, Pa (Robinson and Catling 2014). */
export const TOP_PA = 1e4;
/** R/c_p of a diatomic ideal gas, for the dry adiabat. */
export const ADIABAT = 2 / 7;
/** Gases under this share are not asked about (below it a gas tints nothing). */
export const NEED_FLOOR = 1e-6;

export interface AirLevel {
  where: "ground" | "top";
  p_pa: number;
  t_k: number;
}

/** The levels a world's air is asked at (above). */
export function airLevels(p_pa: number | null, t_k: number, teff_k: number | null): AirLevel[] {
  const p = p_pa ?? ONE_BAR_PA;
  const out: AirLevel[] = [{ where: "ground", p_pa: p, t_k }];
  if (p > TOP_PA && teff_k && teff_k > 0) {
    const skin = teff_k / Math.pow(2, 0.25);
    const adiabat = t_k * Math.pow(TOP_PA / p, ADIABAT);
    out.push({ where: "top", p_pa: TOP_PA, t_k: Math.min(t_k, Math.max(skin, adiabat)) });
  }
  return out;
}

/**
 * A world's emission temperature, K, from the kernel climate's own result (`weather` want "climate", its `core`): the
 * sunlight absorbed in each band, weighted by the band's area, plus the heat from inside, as sigma T^4. Null when the
 * result has no bands.
 */
export function emissionK(core: unknown): number | null {
  const c = core as { lat_deg?: number[]; annual?: { lat_deg?: number[]; absorbed_w_m2?: number[] }; conditions?: { internal_flux_w_m2?: number } } | null;
  const lat = c?.annual?.lat_deg ?? c?.lat_deg;
  const a = c?.annual?.absorbed_w_m2;
  if (!lat?.length || !a || a.length !== lat.length) return null;
  let w = 0;
  let sum = 0;
  for (let i = 0; i < lat.length; i++) {
    const cw = Math.cos((lat[i]! * Math.PI) / 180);
    w += cw;
    sum += cw * a[i]!;
  }
  const f = sum / w + (c?.conditions?.internal_flux_w_m2 ?? 0);
  return w > 0 && f > 0 ? Math.pow(f / constant("sigma_SB"), 0.25) : null;
}

/** The kernel's phase of a substance at a pressure and temperature (`phase_at`): the phase id, or null with no data. */
export type PhaseOf = (gas: string, p_pa: number, t_k: number) => Promise<string | null>;

/** A phase id that is a gas (`ch4.vapour`, `h2o.supercritical`). */
export const isGasPhase = (phase: string) => /\.(vapour|gas|supercritical|ionic_fluid)$/.test(phase);

/**
 * The temperature below which a gas condenses at a partial pressure, K, by bisection on the kernel's phase reading;
 * Infinity when it is condensed even at 5,000 K, 0 when it is a gas even at 2 K, null when the sheet has no phases for it.
 */
export async function condensesBelow(phase: PhaseOf, gas: string, p_pa: number): Promise<number | null> {
  let lo = 2;
  let hi = 5000;
  const gasAt = async (t: number) => {
    const ph = await phase(gas, p_pa, t);
    return ph === null ? null : isGasPhase(ph);
  };
  const top = await gasAt(hi);
  if (top === null) return null;
  if (!top) return Infinity;
  if (await gasAt(lo)) return 0;
  for (let i = 0; i < 18; i++) {
    const mid = Math.sqrt(lo * hi);
    if (await gasAt(mid)) hi = mid;
    else lo = mid;
  }
  return Math.sqrt(lo * hi);
}

/** One gas's answer: does it condense on the source and here, and by how many kelvin here would have to change. */
export interface AirNeed {
  gas: string;
  there: boolean;
  here: boolean;
  /** Kelvin colder (there but not here) or warmer (here but not there) the world must be; 0 when they agree. */
  by_k: number;
}

/** Where a world stands for the check: its pressure after the paste and its temperatures. */
export interface AirPlace {
  p_pa: number | null;
  t_k: number;
  teff_k: number | null;
}

/**
 * What the world needs to look like the clip's source: each gas of the clip (above the floor) that the sheet has
 * phases for, whether it condenses there and here, and the margin. Gases that agree are kept, so the words can say
 * the look carries over.
 */
export async function airNeeds(clip: AirClip, here: AirPlace, phase: PhaseOf): Promise<AirNeed[]> {
  if (clip.t_k === null) return [];
  const thereLv = airLevels(clip.pressure_pa, clip.t_k, clip.teff_k);
  const hereLv = airLevels(here.p_pa, here.t_k, here.teff_k);
  const memo = new Map<string, Promise<number | null>>();
  const below = (gas: string, p: number) => {
    const k = `${gas}@${p}`;
    if (!memo.has(k)) memo.set(k, condensesBelow(phase, gas, p));
    return memo.get(k)!;
  };
  const out: AirNeed[] = [];
  for (const g of clip.mix) {
    if (g.share < NEED_FLOOR) continue;
    const t = await Promise.all(thereLv.map((l) => below(g.gas, g.share * l.p_pa)));
    const h = await Promise.all(hereLv.map((l) => below(g.gas, g.share * l.p_pa)));
    if (t.some((x) => x === null) || h.some((x) => x === null)) continue;
    const there = thereLv.some((l, i) => l.t_k < t[i]!);
    const hereNow = hereLv.some((l, i) => l.t_k < h[i]!);
    let by = 0;
    // Too warm: the coldest margin over the levels (the level that comes nearest to condensing).
    if (there && !hereNow) by = Math.min(...hereLv.map((l, i) => l.t_k - h[i]!));
    // Too cold: every level must warm past its condensation temperature.
    else if (!there && hereNow) by = Math.max(...hereLv.map((l, i) => h[i]! - l.t_k));
    out.push({ gas: g.gas, there, here: hereNow, by_k: Number.isFinite(by) ? by : 0 });
  }
  return out;
}

/** The answer in plain words, one sentence per gas that differs, or one that says the look carries over. */
export function needWords(needs: readonly AirNeed[], from: string, nameOf: (gas: string) => string, kelvin: (k: number) => string): string[] {
  const out: string[] = [];
  const name = (g: string) => nameOf(g).charAt(0).toUpperCase() + nameOf(g).slice(1);
  for (const n of needs) {
    if (n.there && !n.here) out.push(n.by_k > 0 && Number.isFinite(n.by_k) ? `${name(n.gas)} will not condense here: ${kelvin(n.by_k)} too warm (it makes cloud on ${from}).` : `${name(n.gas)} will not condense here as it does on ${from}.`);
    else if (!n.there && n.here) out.push(n.by_k > 0 && Number.isFinite(n.by_k) ? `${name(n.gas)} condenses here, where it stays a gas on ${from}: ${kelvin(n.by_k)} too cold to keep it in the air.` : `${name(n.gas)} condenses here, where it stays a gas on ${from}.`);
  }
  if (out.length) return out;
  const same = needs.filter((n) => n.there).map((n) => nameOf(n.gas));
  if (same.length) return [`It should take ${from}'s look: ${same.join(", ")} ${same.length > 1 ? "condense" : "condenses"} here as on ${from}.`];
  if (needs.length) return [`Nothing in this air condenses on ${from} or here, so it looks like ${from}'s clear air, coloured by its gases.`];
  return [];
}
