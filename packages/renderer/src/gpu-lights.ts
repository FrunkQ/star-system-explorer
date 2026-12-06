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
import { atan, dot, exp, float, Fn, If, int, length, Loop, max, smoothstep, sqrt, tan, uniform, uniformArray, vec3 } from "three/tsl";
import { beamEdges, lampCandela, lampRgb, lampsToDraw, MAX_GLOWS, MAX_LAMPS, type AirHere, type StageLight } from "./lights.ts";

type N3 = Node<"vec3">;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Steps along the eye's line per glowing lamp (equiangular, lights.ts `lampGlow`). */
export const GLOW_STEPS = 6;

export interface LampNodes {
  /** The lamps' light on a surface of unit normal n at camera-relative position p (multiply by albedo / π). */
  lightOn(n: N3, p: N3): N3;
  /** The light the beams scatter toward the eye from the air between the eye and camera-relative point p. */
  glowAlong(p: N3): N3;
  /**
   * Each frame: the scene's lights, the eye (site metres), the star's lux at the top of the air over the drawing's
   * unit there (lights.ts `starLuxAtTop`, times the luminance of the drawn star colour), and the air at the eye.
   * Returns how many lamps are drawn.
   */
  set(lights: readonly StageLight[], eye: readonly [number, number, number], lux_per_unit: number, air: AirHere): number;
}

export function createLampNodes(): LampNodes {
  // Per lamp: position (camera-relative) and intensity in units·m²/sr; aim and the beam's inner edge; colour and its
  // outer edge; the spread's square (in x). The loops run only over the lamps in use (uCount, uGlows), so a scene
  // with none pays one comparison a pixel, not eight lamps' sums (software GL and phones draw every pixel of them).
  const vec4s = () => Array.from({ length: MAX_LAMPS }, () => new Vector4());
  const uPos = uniformArray(vec4s(), "vec4");
  const uAim = uniformArray(vec4s(), "vec4");
  const uCol = uniformArray(vec4s(), "vec4");
  const uS2 = uniformArray(vec4s(), "vec4");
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

  // Inside Fn: a Loop or If built outside one is never emitted (gpu-face-roll.ts).
  const lightFn = Fn(([n, p]: [N, N]) => {
    const sum = vec3(0, 0, 0).toVar();
    Loop({ start: int(0), end: uCount, type: "int", condition: "<" }, ({ i }: { i: N }) => {
      const pos: N = (uPos as N).element(i);
      const aim: N = (uAim as N).element(i);
      const col: N = (uCol as N).element(i);
      const v = p.sub(pos.xyz);
      const d2 = dot(v, v);
      const d = sqrt(max(d2, 1e-6));
      const dir = v.div(d);
      const cosT = max(dot(n, dir).negate(), float(0));
      const e = pos.w.mul(share(aim, col, dir)).mul(cosT).div(d2.add((uS2 as N).element(i).x).add(1e-6));
      sum.addAssign(col.xyz.mul(e).mul(exp(uExt.mul(d).negate())));
    });
    return sum;
  });

  const glowFn = Fn(([p]: [N]) => {
    const sum = vec3(0, 0, 0).toVar();
    If(uGlows.greaterThan(0), () => {
      const far = length(p);
      const dir = p.div(max(far, 1e-3));
      Loop({ start: int(0), end: uGlows, type: "int", condition: "<" }, ({ i }: { i: N }) => {
        const pos: N = (uPos as N).element(i);
        const aim: N = (uAim as N).element(i);
        const col: N = (uCol as N).element(i);
        const q = pos.xyz;
        const tc = dot(q, dir);
        const h0 = length(q.sub(dir.mul(tc)));
        const h = max(sqrt(h0.mul(h0).add((uS2 as N).element(i).x)), 1e-3);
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
          const e = pos.w.mul(share(aim, col, from)).mul(dth).div(h);
          sum.addAssign(col.xyz.mul(sc).mul(e).mul(exp(uExt.mul(r.add(t)).negate())));
        }
      });
    });
    return sum;
  });

  return {
    lightOn: (n, p) => lightFn(n, p) as N3,
    glowAlong: (p) => glowFn(p) as N3,
    set(lights, eye, lux_per_unit, air) {
      const lamps = lux_per_unit > 0 ? lampsToDraw(lights, eye) : [];
      for (let i = 0; i < MAX_LAMPS; i++) {
        const l = lamps[i];
        const pos = uPos.array[i] as Vector4;
        if (!l) {
          pos.set(0, 0, 0, 0);
          continue;
        }
        const [inner, outer] = beamEdges(l.beam_deg);
        const aim = l.aim ?? [0, 0, -1];
        const c = lampRgb(l.colour_k);
        pos.set(l.at[0] - eye[0], l.at[1] - eye[1], l.at[2] - eye[2], lampCandela(l) / lux_per_unit);
        (uAim.array[i] as Vector4).set(aim[0], aim[1], aim[2], l.aim ? inner : -2);
        (uCol.array[i] as Vector4).set(c[0], c[1], c[2], l.aim ? outer : -3);
        (uS2.array[i] as Vector4).set((l.spread_m ?? 0) ** 2, 0, 0, 0);
      }
      uExt.value.set(...air.ext);
      uGas.value.set(...air.gas);
      uHaze.value.set(...air.haze);
      uG.value = air.g;
      uCount.value = lamps.length;
      uGlows.value = air.gas[1] + air.haze[1] > 0 ? Math.min(lamps.length, MAX_GLOWS) : 0;
      return lamps.length;
    },
  };
}
