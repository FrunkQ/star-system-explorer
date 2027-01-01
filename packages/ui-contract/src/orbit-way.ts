// Which way a body is from what it goes round, and the ring its orbit draws:
// the one rule every view that draws a system in three dimensions shares.
// The kernel gives a body's place and velocity at a date; the two say which
// plane its orbit lies in, so a moon of a world on its side is drawn going
// over and under it. Between the kernel's answers the body runs on round that
// plane at the phase's own rate (picture-clock.ts `phaseAt`). A body with no
// place by date (a players' scene, a sketch) keeps its phase in the flat plane.
type V3 = [number, number, number];

export interface OnOrbit {
  phase_deg: number;
  /** Its place and velocity from its parent at `at_s`, when placed by date. */
  r_m?: V3 | undefined;
  v_m_s?: V3 | undefined;
  period_s?: number | undefined;
  at_s?: number | undefined;
}

/** The orbit's plane as two unit directions: toward the body at `at_s`, and a quarter turn on the way it goes. */
export function orbitPlane(o: OnOrbit): [V3, V3] {
  const t = (o.phase_deg * Math.PI) / 180;
  const flat: [V3, V3] = [[Math.cos(t), Math.sin(t), 0], [-Math.sin(t), Math.cos(t), 0]];
  const [r, v] = [o.r_m, o.v_m_s];
  const rn = r ? Math.hypot(...r) : 0;
  if (!r || !(rn > 0)) return flat;
  const u: V3 = [r[0] / rn, r[1] / rn, r[2] / rn];
  const along = v ? v[0] * u[0] + v[1] * u[1] + v[2] * u[2] : 0;
  const w: V3 = v ? [v[0] - along * u[0], v[1] - along * u[1], v[2] - along * u[2]] : [0, 0, 0];
  const wn = Math.hypot(...w);
  if (wn > 0) return [u, [w[0] / wn, w[1] / wn, w[2] / wn]];
  // No way on: level with the flat plane, as near as the place allows.
  const h = Math.hypot(u[0], u[1]);
  return h > 0 ? [u, [-u[1] / h, u[0] / h, 0]] : flat;
}

/** The unit direction to the body at clock time `t_s` (at `at_s`, or with no period, where the kernel last put it). */
export function orbitWay(o: OnOrbit, t_s?: number): V3 {
  const [u, w] = orbitPlane(o);
  const turning = o.period_s && Number.isFinite(o.period_s) && o.period_s > 0 && o.at_s !== undefined && t_s !== undefined;
  const a = turning ? (2 * Math.PI * (((t_s - o.at_s!) / o.period_s!) % 1)) : 0;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [c * u[0] + s * w[0], c * u[1] + s * w[1], c * u[2] + s * w[2]];
}

/** `n` + 1 unit directions round the orbit, the last the first again. */
export function orbitLoop(o: OnOrbit, n: number): V3[] {
  const [u, w] = orbitPlane(o);
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * 2 * Math.PI;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return [c * u[0] + s * w[0], c * u[1] + s * w[1], c * u[2] + s * w[2]] as V3;
  });
}
