// How dirty a ground vehicle is (GV5; Alex, 31 Dec 2026: "Will they get dirty?"). It carries the colour of the ground it
// stands on, on its wheels and lower body first and further up the more it has been driven; wet ground throws mud, dark
// and soon, and dry ground dusts what faces up. Looks only: nothing reads it back. ground-built.ts draws it.
type V3 = [number, number, number];

export interface Dirt {
  /** The colour of what is on it, linear. */
  rgb: V3;
  /** How much of it there is, 0 to 1. */
  share: number;
  /** Mud (1) or dust (0). */
  wet: number;
}

/** What the look rests on, all authored (fudge register, GV5-dirt): the least and most one has that nobody has driven yet
 * (it came to stand there somehow), the distance that covers two thirds of what is left clean, km, on dry ground and on wet, and how
 * much of its light dry soil keeps once wet. */
export const DIRT = { least: 0.18, most: 0.45, dry_km: 25, wet_km: 4, damp: 0.6 };

const thrown = (id: string) => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** How dirty one is: `soil` the bare ground's colour under it, `wet` 0 to 1. The same vehicle looks the same on every screen. */
export function dirtOf(a: { id: string; driven_m: number; soil: V3; wet: number }): Dirt {
  const start = DIRT.least + (DIRT.most - DIRT.least) * thrown(a.id);
  const km = DIRT.dry_km + (DIRT.wet_km - DIRT.dry_km) * a.wet;
  const keeps = 1 - (1 - DIRT.damp) * a.wet;
  return { rgb: a.soil.map((v) => v * keeps) as V3, share: 1 - (1 - start) * Math.exp(-Math.max(0, a.driven_m) / (1000 * km)), wet: a.wet };
}

/** How far a ship's or a vehicle's log has it driven by a second, m: the way each drive went (driving.ts `drovePiece`). */
export function drivenIn(log: unknown, radius_m: number, at_s = Infinity): number {
  const rad = Math.PI / 180;
  let m = 0;
  for (const p of (log as { pieces?: { from_s?: number; state?: { drove?: [number, number, number][] } }[] } | null)?.pieces ?? []) {
    if (Number(p.from_s ?? 0) > at_s) continue;
    const way = p.state?.drove ?? [];
    for (let i = 1; i < way.length; i++) {
      const [a, b] = [way[i - 1]!, way[i]!];
      m += radius_m * rad * Math.hypot(b[1] - a[1], (b[2] - a[2]) * Math.cos(b[1] * rad));
    }
  }
  return m;
}
