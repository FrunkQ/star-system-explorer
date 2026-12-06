// World stacks (P4, `sse.world-stack/1`): the shells, regions and features
// on, in and above a world, as plain data. The kernel builds one for any body
// from its own results and words it (the "above, on and within" ladder comes
// with every read); the Cutaway view draws it. Physics checks belong to the
// kernel, and so does the ladder: there is no second copy of it here.

export interface WorldShell {
  key: string;
  kind: string;
  name: string;
  top_m: number;
  bottom_m: number;
  within?: string;
  properties?: Record<string, number>;
  /** Text-valued properties: `main_gas` on the air. */
  labels?: Record<string, string>;
  provides?: string[];
}
export type Extent = { type: "global" } | { type: "cap"; from_lat_deg: number } | { type: "band"; min_lat_deg: number; max_lat_deg: number } | { type: "unmapped" };
export interface WorldRegion {
  key: string;
  kind: string;
  name: string;
  on: string;
  extent: Extent;
  top_m?: number;
  bottom_m?: number;
  provides?: string[];
}
export interface WorldFeature {
  key: string;
  kind: string;
  name?: string;
  in?: string;
  altitude_m: number;
  lat_deg?: number;
  lon_deg?: number;
  properties?: Record<string, number>;
  /** Text-valued properties: a cloud deck's `condensate`. */
  labels?: Record<string, string>;
  provides?: string[];
}
export interface WorldStack {
  format: "sse.world-stack/1";
  body: string;
  name: string;
  radius_m: number;
  /** The world's age the stack describes, Myr since it formed (built stacks). */
  age_myr?: number;
  /** What altitude 0 is: "ground", or a giant's "1 bar level". */
  datum?: string;
  shells: WorldShell[];
  regions: WorldRegion[];
  features: WorldFeature[];
}

export function checkWorldStack(w: unknown): string[] {
  const x = w as Partial<WorldStack>;
  const out: string[] = [];
  if (!x || x.format !== "sse.world-stack/1") return ["format must be sse.world-stack/1"];
  if (!(typeof x.radius_m === "number" && x.radius_m > 0)) out.push("radius_m must be positive");
  for (const s of x.shells ?? []) if (!(s.top_m > s.bottom_m)) out.push(`shell ${s.key}: top must be above bottom`);
  const keys = new Set([...(x.shells ?? []), ...(x.regions ?? []), ...(x.features ?? [])].map((o) => o.key));
  for (const r of x.regions ?? []) if (!keys.has(r.on)) out.push(`region ${r.key}: on unknown ${r.on}`);
  for (const f of x.features ?? []) if (f.in && !keys.has(f.in)) out.push(`feature ${f.key}: in unknown ${f.in}`);
  return out;
}

/** The kernel's format_km: "+400", "0", "−0.4", "−2,900" (U+2212 minus). */
export function formatKm(alt_m: number): string {
  const km = alt_m / 1000;
  if (km === 0) return "0";
  const a = Math.abs(km);
  const body = a === Math.trunc(a) ? String(a).replace(/\B(?=(\d{3})+(?!\d))/g, ",") : a.toFixed(1);
  return (km > 0 ? "+" : "\u2212") + body;
}

const KIND_PHRASE: Record<string, string> = { lava_tube_city: "lava-tube city", magma_chamber: "magma chamber", ice_shell: "ice shell", sub_ice_ocean: "sub-ice ocean", aerostat_band: "aerostat band", polar_cap: "polar cap", cloud_deck: "cloud deck", inner_core: "inner core" };
export const kindPhrase = (k: string) => KIND_PHRASE[k] ?? k.replace(/_/g, " ");

export interface LadderLine {
  key: string;
  depth: string;
  text: string;
  where: string;
}

/** Counts by kind for regions the stack only counts (plates, biomes): "9 plates, 3 biomes". */
export function regionCounts(w: WorldStack): string {
  const c = new Map<string, number>();
  for (const r of w.regions) c.set(r.kind, (c.get(r.kind) ?? 0) + 1);
  return [...c].map(([k, n]) => `${n} ${k.replace(/_/g, " ")}${n === 1 ? "" : k.endsWith("s") ? "" : "s"}`).join(", ");
}

/**
 * Display radius of a height, 0 at the centre and 1 at the top of the
 * highest shell (features above every shell, such as stations, come out
 * above 1 and the view puts them in the margin). `scale` "true" keeps
 * proportions. "log" gives the air above the surface the outer fifth,
 * linear in height, and spreads depth below the surface on a log scale, so
 * a 3 km ice lid and a 35 km crust show on a 6000 km world (the depth axis
 * says so).
 */
export function cutRadius(w: WorldStack, altitude_m: number, scale: "true" | "log"): number {
  const top = Math.max(0, ...w.shells.map((s) => s.top_m));
  const R = w.radius_m;
  if (scale === "true") return Math.max(0, (R + altitude_m) / (R + top));
  const surf = top > 0 ? 0.8 : 1;
  if (altitude_m >= 0) return top > 0 ? surf + (1 - surf) * (altitude_m / top) : 1 + altitude_m / R;
  const d_km = Math.min(R, -altitude_m) / 1000;
  return Math.max(0, surf * (1 - Math.log10(1 + d_km) / Math.log10(1 + R / 1000)));
}

/** `read_world_stack`'s answer (physics track, K-physics-ops.md): the stack, the kernel's ladder and physics notes. */
export interface WorldStackRead {
  type: "world_stack_read";
  body: string;
  /** "built" (from the body's own results) or "given" (a stack checked). */
  source: "built" | "given";
  stack: WorldStack;
  ladder: LadderLine[];
  notes: string[];
  /** What a built stack leaves out, in words. */
  held?: string[];
  problems: { at: string; message: string }[];
  invalid: { at: string; message: string }[];
}
