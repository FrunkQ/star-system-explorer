// The one light system on the GPU (track LT; lights.ts holds the physics and its words). Any layer that draws lit
// surfaces through air takes these nodes: `lightOn` adds the lamps' light on a surface (to be multiplied by its
// albedo over π, like the sun's), `glowAlong` adds the light their beams scatter toward the eye in the air in front
// of a point. The ground (gpu-surface.ts, and the baked ground through its hooks), the lander's hull, and in time the
// world layer's night sides read the same nodes, so a lamp looks the same in a cave, on a plain at night and under a
// Venus-like sky, and nothing draws a light of its own.
//
// Positions are camera-relative (rendering rule 3: the eye at the origin); `set` turns each frame's lamps (site
// metres) into that frame and into the drawing's units (the star's light at the top of the air is 1).
import { Vector3, Vector4 } from "three";
import type { Node } from "three/webgpu";
import { atan, bool, dot, exp, float, Fn, If, length, max, smoothstep, sqrt, tan, uniform, vec3 } from "three/tsl";
import { GLOW_FLOOR } from "./hot-glow.ts";
import { beamEdges, glowPeak, lampCandela, lampRgb, lampsToDraw, MAX_GLOWS, MAX_LAMPS, type AirHere, type StageLight } from "./lights.ts";

type N3 = Node<"vec3">;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Steps along the eye's line per glowing lamp (equiangular, lights.ts `lampGlow`). */
export const GLOW_STEPS = 6;

export interface LampNodes {
  /** The lamps' light on a surface of unit normal n at camera-relative position p (multiply by albedo / π). */
  lightOn(n: N3, p: N3): N3;
  /**
   * The light the beams scatter toward the eye from the air between the eye and camera-relative point p. `when`, if
   * given, gates the march per pixel (the sky dome passes "above the near ground", which adds its own).
   */
  glowAlong(p: N3, when?: Node<"bool">): N3;
  /**
   * Each frame: the scene's lights, the eye (site metres), the star's lux at the top of the air over the drawing's
   * unit there (lights.ts `starLuxAtTop`, times the luminance of the drawn star colour), and the air at the eye.
   * `exposure` (the frame's): a lamp whose brightest glow would show under the bottom display step (lights.ts
   * `glowPeak`, hot-glow.ts GLOW_FLOOR) lights the ground but its glow is not marched; absent, every glow is drawn.
   * `clear`: the share of a lamp's glow that the weather between leaves (ground-weather.ts `pastDrops`); absent, all.
   * Returns how many lamps are drawn.
   */
  set(lights: readonly StageLight[], eye: readonly [number, number, number], lux_per_unit: number, air: AirHere, exposure?: number, clear?: (at: readonly [number, number, number]) => number): number;
}

export function createLampNodes(): LampNodes {
  // Per lamp: position (camera-relative) and intensity in units·m²/sr; aim and the beam's inner edge; colour and its
  // outer edge; the spread's square (in x). The loops run only over the lamps in use (uCount, uGlows), so a scene
  // with none pays one comparison a pixel, not eight lamps' sums (software GL and phones draw every pixel of them).
  const uPos = Array.from({ length: MAX_LAMPS }, () => uniform(new Vector4(0, 0, 0, 0)));
  const uAim = Array.from({ length: MAX_LAMPS }, () => uniform(new Vector4(0, 0, -1, -2)));
  const uCol = Array.from({ length: MAX_LAMPS }, () => uniform(new Vector4(1, 1, 1, -3)));
  const uS2 = Array.from({ length: MAX_LAMPS }, () => uniform(0));
  const uClear = Array.from({ length: MAX_GLOWS }, () => uniform(1));
  const uCount = uniform(0, "int");
  const uGlows = uniform(0, "int");
  const uExt = uniform(new Vector3(0, 0, 0));
  const uGas = uniform(new Vector3(0, 0, 0));
  const uHaze = uniform(new Vector3(0, 0, 0));
  const uG = uniform(0);

  const share = (aim: N, col: N, d: N): N => smoothstep(col.w, aim.w, dot(aim.xyz, d));
  const hg = (nu: N): N => {
    const b = max(float(1).add(uG.mul(uG)).sub(uG.mul(nu).mul(2)), 1e-4);
    return float(1).sub(uG.mul(uG)).div(b.mul(sqrt(b)).mul(4 * Math.PI));
  };

  // Inside Fn: an If built outside one is never emitted (gpu-face-roll.ts). One plain uniform per lamp, each lamp's sum
  // behind its own If on the count in use (no indexed uniform arrays: on WebGL2 only the first element arrived).
  const lightFn = Fn(([n, p]: [N, N]) => {
    const sum = vec3(0, 0, 0).toVar();
    for (let i = 0; i < MAX_LAMPS; i++) {
      If(uCount.greaterThan(i), () => {
        const pos = uPos[i]!;
        const v = p.sub(pos.xyz);
        const d2 = dot(v, v);
        const d = sqrt(max(d2, 1e-6));
        const dir = v.div(d);
        const cosT = max(dot(n, dir).negate(), float(0));
        const e = pos.w.mul(share(uAim[i]!, uCol[i]!, dir)).mul(cosT).div(d2.add(uS2[i]!).add(1e-6));
        sum.addAssign(uCol[i]!.xyz.mul(e).mul(exp(uExt.mul(d).negate())));
      });
    }
    return sum;
  });

  const glowFn = Fn(([p, when]: [N, N]) => {
    const sum = vec3(0, 0, 0).toVar();
    If(uGlows.greaterThan(0).and(when), () => {
      const far = length(p);
      const dir = p.div(max(far, 1e-3));
      for (let i = 0; i < MAX_GLOWS; i++) {
        If(uGlows.greaterThan(i), () => {
          const pos = uPos[i]!;
          const q = pos.xyz;
          const tc = dot(q, dir);
          const h0 = length(q.sub(dir.mul(tc)));
          const h = max(sqrt(h0.mul(h0).add(uS2[i]!)), 1e-3);
          const a = atan(tc.negate().div(h));
          const b = atan(far.sub(tc).div(h));
          const dth = b.sub(a).div(GLOW_STEPS);
          for (let k = 0; k < GLOW_STEPS; k++) {
            const th = a.add(dth.mul(k + 0.5));
            const t = tc.add(h.mul(tan(th)));
            const v = dir.mul(t).sub(q);
            const r = max(length(v), 1e-3);
            const from = v.div(r);
            const nu = dot(from, dir).negate();
            const ray = float(3 / (16 * Math.PI)).mul(nu.mul(nu).add(1));
            const sc = uGas.mul(ray).add(uHaze.mul(hg(nu)));
            const e = pos.w.mul(uClear[i]!).mul(share(uAim[i]!, uCol[i]!, from)).mul(dth).div(h);
            sum.addAssign(uCol[i]!.xyz.mul(sc).mul(e).mul(exp(uExt.mul(r.add(t)).negate())));
          }
        });
      }
    });
    return sum;
  });

  return {
    lightOn: (n, p) => lightFn(n, p) as N3,
    glowAlong: (p, when) => glowFn(p, when ?? bool(true)) as N3,
    set(lights, eye, lux_per_unit, air, exposure, clear) {
      const drawn = lux_per_unit > 0 ? lampsToDraw(lights, eye) : [];
      // The lamps whose glow shows go first (the glow loop runs over the first uGlows), the rest after; order is kept.
      const hazy = air.gas[1] + air.haze[1] > 0;
      const shows = drawn.map((l) => hazy && (exposure === undefined || (glowPeak(l, eye, air) / lux_per_unit) * (clear?.(l.at) ?? 1) * exposure >= GLOW_FLOOR));
      const lamps = [...drawn.filter((_, i) => shows[i]), ...drawn.filter((_, i) => !shows[i])];
      const glowing = Math.min(MAX_GLOWS, shows.filter(Boolean).length);
      for (let i = 0; i < MAX_LAMPS; i++) {
        const l = lamps[i];
        const pos = uPos[i]!.value;
        if (!l) {
          pos.set(0, 0, 0, 0);
          continue;
        }
        const [inner, outer] = beamEdges(l.beam_deg);
        const aim = l.aim ?? [0, 0, -1];
        const c = lampRgb(l.colour_k, l.colour_nm);
        pos.set(l.at[0] - eye[0], l.at[1] - eye[1], l.at[2] - eye[2], lampCandela(l) / lux_per_unit);
        uAim[i]!.value.set(aim[0], aim[1], aim[2], l.aim ? inner : -2);
        uCol[i]!.value.set(c[0], c[1], c[2], l.aim ? outer : -3);
        uS2[i]!.value = (l.spread_m ?? 0) ** 2;
        if (i < MAX_GLOWS) uClear[i]!.value = clear?.(l.at) ?? 1;
      }
      uExt.value.set(...air.ext);
      uGas.value.set(...air.gas);
      uHaze.value.set(...air.haze);
      uG.value = air.g;
      uCount.value = lamps.length;
      uGlows.value = glowing;
      return lamps.length;
    },
  };
}
