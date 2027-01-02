// The look through an aurora on the GPU (AU3): aurora-curtains.ts's shape, stepped along each pixel's look, shared by
// the globe's aurora (gpu-aurora.ts) and the ground's sky (gpu-aurora-sky.ts). A curtain is never drawn finer than a
// pixel or than the gap between two steps across it: it keeps its light and loses its edge, so a far oval is a smooth
// band and a near one shows its folds and rays.
import { Vector3, Vector4 } from "three";
import type { Node } from "three/webgpu";
import { If, Loop, abs, acos, atan, clamp, cos, cross, dot, exp, float, floor, fract, length, max, min, mix, mod, normalize, screenCoordinate, select, sin, smoothstep, sqrt, uniform, vec2, vec3 } from "three/tsl";
import type { AuroraDrawLayer } from "./aurora.ts";
import { CURTAINS_MAX, FOLDS, FWHM, GROUPED, GROUPS, LINES_MAX, MARCH_STEPS, OVALS_MAX, RAYS, REACH, SALT, SPREAD, STRETCHES, WANDER, WANDER_AT, ovalsOf, piecesRound, roundFrom } from "./aurora-curtains.ts";

type F = Node<"float">;
type V3 = Node<"vec3">;
/** A curtain is followed this many of its bell's widths out: past it, under a five-thousandth of its peak. */
const EDGE = 4.2;

export interface AuroraMarch {
  /** The layers, the magnetic axis and the way to the star, both in the frame the look is given in. False: nothing to draw. */
  set(layers: readonly AuroraDrawLayer[], axis: readonly number[], toSun: readonly number[]): boolean;
  /** The shell's outer radius as last set, globe radii. */
  high(): number;
  uHigh: F;
  /** The shell's inner radius as last set, globe radii: an eye over it has some of the glow between it and the ground. */
  low(): number;
  /**
   * Light along `d` from `p` (globe radii), for use inside an `Fn`; `seen(s)` is the smallest thing shown a distance s off.
   * `beyond`: what the air and the cloud leave of the part past the look's lowest place; the part before it, over them all, comes whole.
   */
  along(p: V3, d: V3, seen: (s: F) => F, beyond?: V3): V3;
}

/** The processor's `uneven` (aurora-curtains.ts): chance heights joined smoothly, `round` of the way round `pieces` of them, from the `salt`-th on. */
const uneven = (round: F, pieces: F, salt: F): F => {
  const chance = (n: F) => {
    const a = fract(n.mul(0.1031)).toVar();
    const b = a.mul(a.add(33.33)).toVar();
    return fract(b.mul(b.add(b))).mul(2).sub(1);
  };
  const x = round.mul(pieces).toVar();
  const n = floor(x).toVar();
  const t = x.sub(n).toVar();
  return mix(chance(mod(n, pieces).add(salt)), chance(mod(n.add(1), pieces).add(salt)), t.mul(t).mul(float(3).sub(t.mul(2))));
};

const uTurn = uniform(0);
/** Called before each drawing with its place in the mean at rest (finish.ts `accumulate`): each look takes the march's
 * steps elsewhere, by the golden ratio, so the mean has no grain. */
export function turnAuroraGrain(look: number | undefined): void {
  uTurn.value = look !== undefined && look > 0 ? (look * 0.6180339887) % 1 : 0;
}

export function makeAuroraMarch(steps = MARCH_STEPS): AuroraMarch {
  const uAxis = uniform(new Vector3(0, 0, 1));
  const uMid = uniform(new Vector3(0, 0, 0));
  const uSun = uniform(new Vector3(0, 0, 1));
  const uRound1 = uniform(new Vector3(1, 0, 0));
  const uRound2 = uniform(new Vector3(0, 1, 0));
  const uLow = uniform(1.01);
  const uHigh = uniform(1.05);
  const O = Array.from({ length: OVALS_MAX }, () => ({
    on: uniform(0),
    diffuse: uniform(0),
    colat: uniform(0.3),
    width: uniform(0.1),
    shift: uniform(0),
    bias: uniform(0),
    share: uniform(0),
    curtain: uniform(0.01),
    count: uniform(0),
    contrast: uniform(0),
    groups: uniform(1),
    pieces: RAYS.map(() => uniform(1)),
    // Each line: base and depth, then its light.
    lines: Array.from({ length: LINES_MAX }, () => ({ at: uniform(new Vector4(1, 1, 0, 0)), rgb: uniform(new Vector3(0, 0, 0)) })),
  }));
  let top = 1;
  let bottom = 1;

  const along = (p: V3, d: V3, seen: (s: F) => F, beyond?: V3): V3 => {
    const b = dot(p, d);
    const pp = dot(p, p);
    // (|p|² − r²) as a product keeps its figures near the shell, where the two are almost one.
    const pl = sqrt(pp);
    const over = (r: F) => b.mul(b).sub(pl.sub(r).mul(pl.add(r)));
    const topD = over(uHigh);
    const far = b.negate().add(sqrt(max(topD, 0)));
    const near = max(b.negate().sub(sqrt(max(topD, 0))), 0);
    const dip = over(uLow);
    const root = sqrt(max(dip, 0));
    const ground = b.lessThan(0).and(over(float(1)).greaterThan(0));
    const clear = dip.lessThanEqual(0).or(b.negate().add(root).lessThan(near));
    const m = clamp(b.negate(), near, far);
    // Two stretches from the lowest point outward: on the near side and on the far side (none where the ground is in the way).
    const a0 = select(clear, m, max(b.negate().sub(root), near)).toVar();
    const z0 = near.toVar();
    const a1 = select(clear, m, b.negate().add(root)).toVar();
    const z1 = select(clear, far, select(ground, a1, far)).toVar();
    const sum = vec3(0, 0, 0).toVar();
    // A grain in place of the bands even steps would leave: steady while things move, turned for each look at rest.
    const grain = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189).add(uTurn)).toVar();
    const was = O.map(() => float(-1).toVar());
    // A side with no length takes no steps (from the ground the near one never has any).
    const from0 = z0.equal(a0).select(steps, 0).toInt();
    // Nor has a look away from it by an eye over it, whose line meets the shell only behind the eye.
    const to1 = topD.greaterThan(0).and(far.greaterThan(near)).select(z1.equal(a1).select(steps, steps * 2), 0).toInt();
    Loop({ start: from0, end: to1, type: "int", condition: "<" }, ({ i }: { i: Node<"int"> }) => {
      const fi = float(i);
      const side = floor(fi.div(steps));
      const first = fi.sub(side.mul(steps)).toVar();
      const u = first.add(grain).div(steps);
      const a = mix(a0, a1, side);
      const z = mix(z0, z1, side);
      const run = z.sub(a);
      const ds = abs(run).mul(u).mul(2 / steps).toVar();
      If(ds.greaterThan(0), () => {
        const s = a.add(run.mul(u).mul(u)).toVar();
        const q = p.add(d.mul(s)).toVar();
        const r = length(q).toVar();
        const n = q.div(r).toVar();
        const night = smoothstep(float(0.05), float(-0.12), dot(n, uSun)).toVar();
        If(night.greaterThan(0), () => {
          // The ground this place's field line stands over (a dipole's r = L sin²θ).
          const na = dot(n, uAxis).toVar();
          const sgn = select(na.lessThan(0), float(-1), float(1)).toVar();
          const qp = n.sub(vec3(uAxis).mul(na)).div(sqrt(r)).toVar();
          const f = qp.add(vec3(uAxis).mul(sgn.mul(sqrt(max(float(1).sub(dot(qp, qp)), 0))))).toVar();
          const cosPhi = dot(qp, uMid).div(max(length(qp), 1e-6)).toVar();
          const px = seen(s).toVar();
          O.forEach((o, k) => {
            If(o.on.greaterThan(0.5), () => {
              const glow = float(1).toVar();
              If(o.diffuse.lessThan(0.5), () => {
                const centre = vec3(uAxis).mul(sgn.mul(cos(o.shift))).add(vec3(uMid).mul(sin(o.shift))).toVar();
                const from = (v: V3) => acos(clamp(dot(normalize(v), centre), -1, 1)).sub(o.colat);
                const c0 = from(f).toVar();
                const t = c0.div(o.width.div(FWHM));
                glow.assign(float(1).sub(o.share).mul(exp(t.mul(t).mul(-0.5))));
                // Curtains only where one can hang: the rest of the sky costs nothing more.
                If(o.count.greaterThan(0.5).and(abs(c0).lessThan(o.width.mul(REACH).add(o.curtain.add(px).mul(3)))), () => {
                  let g: V3 = f;
                  for (const w of FOLDS) g = g.add(vec3(...w.to).mul(o.width.mul(w.a).mul(sin(dot(f, vec3(...w.dir)).mul(float(w.k).div(o.width)).add(w.p)))));
                  const c = from(g).toVar();
                  // Across the curtain: half the step since the last place, and a pixel.
                  const gap = select(first.lessThan(0.5).or(was[k]!.lessThan(-0.99)), float(0), abs(c.sub(was[k]!))).mul(0.5);
                  was[k]!.assign(c);
                  const blur = sqrt(gap.mul(gap).add(px.mul(px))).toVar();
                  const wide = sqrt(o.curtain.mul(o.curtain).add(blur.mul(blur).mul((FWHM * FWHM) / 4))).toVar();
                  const along0 = dot(f, vec3(...STRETCHES[0]!.dir)).toVar();
                  const along1 = dot(f, vec3(...STRETCHES[1]!.dir)).toVar();
                  const ribbons = float(0).toVar();
                  const which = float(0).toVar();
                  for (let j = 0; j < CURTAINS_MAX; j++) {
                    const at = o.width.mul(float(j + 0.5).div(o.count).sub(0.5).mul(SPREAD).add(sin(along1.mul(float(1.7).div(o.width)).add(2.4 * j + WANDER_AT)).mul(WANDER)));
                    const x = c.sub(at).div(wide.div(FWHM)).toVar();
                    // A curtain is thin: most places are in none, and need neither its stretches nor its rays.
                    If(o.count.greaterThan(j + 0.5).and(abs(x).lessThan(EDGE)), () => {
                      let m2: F = float(1);
                      STRETCHES.forEach((w, n2) => {
                        m2 = m2.mul(sin((n2 ? along1 : along0).mul(float(w.k).div(o.width)).add(1.9 * j + w.k)).mul(w.a).add(1));
                      });
                      const b = m2.mul(exp(x.mul(x).mul(-0.5))).toVar();
                      // Where two curtains cross, the rays are the stronger one's.
                      If(b.greaterThan(ribbons), () => void which.assign(SALT.curtain * (j + 1)));
                      ribbons.addAssign(b);
                    });
                  }
                  If(ribbons.greaterThan(0), () => {
                    // Where along the oval, from 0 to 1 round it, and how far along it this step runs (a step is a box: its spread
                    // is its length over √12): no ray is drawn finer than that, nor than a pixel.
                    const turn = atan(dot(qp, uRound2), dot(qp, uRound1)).div(2 * Math.PI).toVar();
                    const round = select(turn.lessThan(0), turn.add(1), turn).toVar();
                    const runs = dot(d, normalize(cross(vec3(uAxis), n))).mul(ds).div(Math.sqrt(12)).toVar();
                    const least = length(vec2(px, runs)).mul(Math.PI).div(o.curtain).toVar();
                    const strong = uneven(round, o.groups, which).mul(0.5).add(0.5).mul(GROUPED.more).add(GROUPED.least).toVar();
                    let rays: F = float(1);
                    RAYS.forEach((w, n2) => {
                      const ks = least.div(w.c);
                      rays = rays.mul(float(1).add(exp(ks.mul(ks).mul(-0.5)).mul(strong.mul(w.a)).mul(uneven(round, o.pieces[n2]!, which.add(SALT.size * (n2 + 1))))));
                    });
                    glow.addAssign(o.contrast.mul(o.curtain.div(wide)).mul(rays).mul(ribbons));
                  });
                });
                glow.mulAssign(o.bias.mul(cosPhi).add(1));
              });
              for (const l of o.lines) {
                const y = max(r.sub(l.at.x).div(l.at.y), -4);
                const light = vec3(l.rgb).mul(glow.mul(night).mul(ds).mul(exp(y.negate().sub(exp(y.negate())))).div(l.at.y));
                sum.addAssign(beyond ? light.mul(mix(vec3(1, 1, 1), beyond, side)) : light);
              }
            });
          });
        });
      });
    });
    return sum;
  };

  return {
    along,
    uHigh: float(uHigh),
    high: () => top,
    low: () => bottom,
    set(layers, axis, toSun) {
      const { ovals, low, high } = ovalsOf(layers);
      top = high;
      bottom = low;
      uLow.value = low;
      uHigh.value = high;
      uAxis.value.set(axis[0]!, axis[1]!, axis[2]!);
      uSun.value.set(toSun[0]!, toSun[1]!, toSun[2]!);
      const [e1, e2] = roundFrom(uAxis.value.toArray());
      uRound1.value.set(e1[0]!, e1[1]!, e1[2]!);
      uRound2.value.set(e2[0]!, e2[1]!, e2[2]!);
      const sa = uSun.value.dot(uAxis.value);
      uMid.value.copy(uAxis.value).multiplyScalar(sa).sub(uSun.value);
      if (uMid.value.length() > 1e-6) uMid.value.normalize();
      else uMid.value.set(0, 0, 0);
      O.forEach((u, i) => {
        const o = ovals[i];
        u.on.value = o ? 1 : 0;
        if (!o) return;
        u.diffuse.value = o.diffuse ? 1 : 0;
        u.colat.value = o.colatitude;
        u.width.value = o.width;
        u.shift.value = o.shift;
        u.bias.value = o.bias;
        u.share.value = o.share;
        u.curtain.value = o.curtain;
        u.count.value = o.count;
        u.contrast.value = o.contrast;
        u.groups.value = piecesRound(o, GROUPS);
        RAYS.forEach((w, j) => (u.pieces[j]!.value = piecesRound(o, w.c)));
        u.lines.forEach((l, j) => {
          const x = o.lines[j];
          l.at.value.set(x?.base ?? 1, x?.depth ?? 1, 0, 0);
          l.rgb.value.set(...(x?.rgb ?? [0, 0, 0]));
        });
      });
      return ovals.length > 0;
    },
  };
}
