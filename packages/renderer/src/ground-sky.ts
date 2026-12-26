// How the sky's light falls on ground that is not level (NG1). The sky is brighter toward the sun, most of all with dust
// in the air and the sun low, so a slope that faces it takes more sky light than one that turns its back, though the sun
// itself is hidden or worn to nothing by the air. Without this every slope in shade took the same light whichever way
// it faced, and a hillside under a dusty dusk had no shape at all.
//
// To first order in the tilt, light on a surface of unit normal n under a sky of radiance L is E_z plus F · n across,
// F the sky's light weighted by how far across each direction lies. A wall faces half the sky, so both parts are taken
// by (1 + n_z) / 2: exact for a level ground, a gentle slope and an even sky.

/** Directions summed over: rings of elevation, and points a ring over half the turn (the sky is the same either side of the sun). */
const RINGS = 12;
const ROUND = 12;

/**
 * F over E_z per colour: how far the sky's light leans toward the sun's heading. `sky` gives its radiance along a unit
 * direction with the sun at a unit direction, both in a frame with z up; `sun_z` is the sun's height as a sine.
 */
export function skyLean(sky: (d: readonly number[], sun: readonly number[], out: number[]) => void, sun_z: number): [number, number, number] {
  const sun = [Math.sqrt(Math.max(0, 1 - sun_z * sun_z)), 0, sun_z];
  const E = [0, 0, 0];
  const F = [0, 0, 0];
  const L = [0, 0, 0];
  for (let i = 0; i < RINGS; i++) {
    // Rings even in z²: each carries the same share of the light an even sky lays on level ground.
    const z = Math.sqrt((i + 0.5) / RINGS);
    const s = Math.sqrt(1 - z * z);
    for (let k = 0; k < ROUND; k++) {
      const a = ((k + 0.5) / ROUND) * Math.PI;
      const x = s * Math.cos(a);
      sky([x, s * Math.sin(a), z], sun, L);
      for (let c = 0; c < 3; c++) ((E[c] = E[c]! + L[c]!), (F[c] = F[c]! + (L[c]! * x) / z));
    }
  }
  return [0, 1, 2].map((c) => (E[c]! > 0 ? F[c]! / E[c]! : 0)) as [number, number, number];
}
