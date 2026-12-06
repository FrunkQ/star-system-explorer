// GU3d: land at a labelled feature. A generated landform, river or cave carries one label from the kernel
// (crates/sse-surface/src/named.rs `Label`: a place-keyed id, its address, a name and whether it is notable or known
// from the start). Choosing one lands at its own place, never at the map's pick grid (the map snaps a click to
// 0.01 degrees, about 300 m on the Moon, so nobody could land at a cave mouth by clicking).

import type { GroundCharacterRead, FeatureLabel } from "./session.ts";

/** A labelled feature near a place, with where it is and how far. */
export interface NearbyFeature {
  label: FeatureLabel;
  lat_deg: number;
  lon_deg: number;
  /** Across (a river: its widest channel), m. */
  size_m: number;
  /** Great-circle distance from the asked place, m. */
  distance_m: number;
}

const RAD = Math.PI / 180;

/** Great-circle distance between two places on a sphere of radius `r_m`. */
export function arcM(lat1: number, lon1: number, lat2: number, lon2: number, r_m: number): number {
  const a = Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lon2 - lon1) * RAD) / 2) ** 2;
  return 2 * r_m * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * The labelled features in one or more ground reads round a place: landforms below and above the fact floor, and
 * rivers at their nearest point. Each id once (reads overlap); notable first, then nearest; at most `most`.
 */
export function nearbyFeatures(reads: readonly GroundCharacterRead[], lat: number, lon: number, r_m: number, most = 8): NearbyFeature[] {
  const out = new Map<string, NearbyFeature>();
  const add = (label: FeatureLabel | undefined, la: number, lo: number, size_m: number) => {
    if (!label) return;
    const d = arcM(lat, lon, la, lo, r_m);
    const was = out.get(label.id);
    if (!was || d < was.distance_m) out.set(label.id, { label, lat_deg: la, lon_deg: lo, size_m, distance_m: d });
  };
  for (const g of reads) {
    for (const p of [...(g.landforms?.landforms ?? []), ...(g.landforms?.stamped ?? [])]) add(p.label, p.lat_deg, p.lon_deg, p.size_m);
    for (const r of g.rivers ?? []) {
      const widest = r.vertices.reduce((m, v) => Math.max(m, v.channel_width_m), 0);
      for (const v of r.vertices) add(r.label, v.lat_deg, v.lon_deg, widest);
    }
  }
  return [...out.values()].sort((a, b) => Number(b.label.notable) - Number(a.label.notable) || a.distance_m - b.distance_m || a.label.id.localeCompare(b.label.id)).slice(0, most);
}
