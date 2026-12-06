// Lights people place (track LT, one light design): the record's `set_light` and `lights_in` in the screens' terms.
// A placed light is a small place of interest hung off a bigger one (a world, a generated feature, a construct), at
// `<parent>/light:<id>`, with the same numbers as a ship's light parts and a walker's own lamp; the renderer draws all
// three through one path (renderer lights.ts).

/** Where a placed light stands: on a world's ground, or in its parent's own frame. */
export type PlacedLightAt = { lat_deg: number; lon_deg: number; up_m?: number } | { x_m: number; y_m: number; z_m: number };

/** A light as the record holds it (kernel `lights_in`). */
export interface PlacedLight {
  light: string;
  parent: string;
  id: string;
  kind?: string;
  name?: string;
  flux_lm: number;
  beam_deg: number;
  colour_k?: number;
  spread_m?: number;
  at: PlacedLightAt;
  aim?: { az_deg: number; el_deg: number };
  on: boolean;
  since_s: number;
  until_s?: number;
  audience: unknown;
  writer: string;
  reason?: string;
  source?: string;
  event: string;
}

/** What `set_light` takes (the light's numbers and place; `on` false switches it off, `withdraw` takes it away). */
export interface LightDraft {
  parent: string;
  id: string;
  kind?: string;
  name?: string;
  flux_lm: number;
  beam_deg?: number;
  colour_k?: number;
  spread_m?: number;
  at: PlacedLightAt;
  aim?: { az_deg: number; el_deg: number };
  on?: boolean;
  audience?: unknown;
  writer?: string;
  reason?: string;
  withdraw?: boolean;
  at_s: number;
}

/** A placed light on a world's ground (not one in a construct's frame). */
export function onGround(l: PlacedLight): l is PlacedLight & { at: { lat_deg: number; lon_deg: number; up_m?: number } } {
  return "lat_deg" in l.at && "lon_deg" in l.at;
}

/** The next free id for a light the walker sets down: `lamp-1`, `lamp-2`... under one parent. */
export function nextLightId(existing: readonly PlacedLight[], parent: string, stem = "lamp"): string {
  const used = new Set(existing.filter((l) => l.parent === parent).map((l) => l.id));
  let n = 1;
  while (used.has(`${stem}-${n}`)) n++;
  return `${stem}-${n}`;
}
