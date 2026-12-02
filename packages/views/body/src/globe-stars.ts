// Y5c: the sky's stars behind a world's globe (the Body screen and the panel globe), from the one sky store every True
// view shares (sky backdrop design section 3). The stars are turned from galactic into the system's frame and then
// into the world's own (x toward its longitude 0, z its pole, the axes its spin model gives at the drawn time), so they
// turn with the globe as it is dragged; each step of the sky fades up as an eye adapts.
import { adaptingWeights, starsBehind, type GlobeStars } from "../../../renderer/src/index.ts";
import { skyStore, type KeptSky, type SceneSubject, type SkyReader } from "../../../ui-contract/src/index.ts";

type V3 = [number, number, number];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * A world's own axes in its system's frame: its spin model's (x to longitude 0, z its pole) where it has one; else the
 * pole leaned by its tilt toward the frame's x, with longitude 0 at the pole's foot (no spin model says where its
 * longitude 0 points: fudge register, "Stars behind a globe without a spin model").
 */
export function worldAxes(s: Pick<SceneSubject, "tilt_rad"> & { orbit?: { axes?: [V3, V3] } | null }): { x: V3; y: V3; z: V3 } {
  const ax = s.orbit?.axes;
  if (ax) {
    const z = norm(ax[1]);
    const x = norm(ax[0]);
    return { x, y: cross(z, x), z };
  }
  const t = s.tilt_rad ?? 0;
  const z: V3 = [Math.sin(t), 0, Math.cos(t)];
  const x: V3 = [Math.cos(t), 0, -Math.sin(t)];
  return { x, y: cross(z, x), z };
}

/** The kept stars in the world's own frame, with their light (stars-behind.ts, the one conversion). */
export function globeStarsOf(sky: KeptSky, axes: { x: V3; y: V3; z: V3 }): { dirs: Float32Array; share: Float32Array } {
  const { dirs: d, share } = starsBehind(sky);
  const dirs = new Float32Array(d.length);
  const { x, y, z } = axes;
  for (let i = 0; i < d.length; i += 3) {
    const a = d[i]!;
    const b = d[i + 1]!;
    const c = d[i + 2]!;
    dirs[i] = a * x[0] + b * x[1] + c * x[2];
    dirs[i + 1] = a * y[0] + b * y[1] + c * y[2];
    dirs[i + 2] = a * z[0] + b * z[1] + c * z[2];
  }
  return { dirs, share };
}

/**
 * Watch the sky from `system` for a globe of `subject`: `set` hears the stars to draw as each step arrives and as it
 * fades up, then stops being called once settled. Returns the call that stops watching.
 */
export function watchGlobeStars(r: SkyReader, system: string, subject: Pick<SceneSubject, "address" | "tilt_rad"> & { orbit?: { axes?: [V3, V3] } | null }, long: boolean, set: (s: GlobeStars | null) => void): () => void {
  const opened = typeof performance !== "undefined" ? performance.now() : 0;
  let raf = 0;
  let base: { sky: KeptSky; dirs: Float32Array; share: Float32Array } | null = null;
  const axes = worldAxes(subject);
  const draw = (t: number) => {
    raf = 0;
    if (!base) return;
    const w = adaptingWeights(base.sky, t, opened);
    set({ key: `${base.sky.key}|${base.sky.points.n}|${subject.address}`, dirs: base.dirs, share: base.share, long, ...(w.weight ? { weight: w.weight, version: w.version } : {}) });
    if (!w.settled && typeof requestAnimationFrame === "function") raf = requestAnimationFrame(draw);
  };
  const stop = skyStore.read(r, system, (sky) => {
    base = { sky, ...globeStarsOf(sky, axes) };
    if (raf) cancelAnimationFrame(raf);
    draw(typeof performance !== "undefined" ? performance.now() : 0);
  });
  return () => {
    stop();
    if (raf) cancelAnimationFrame(raf);
  };
}
