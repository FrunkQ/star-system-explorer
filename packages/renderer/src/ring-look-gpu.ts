// A kernel ring's light, worked out where it is drawn (rings.ts `ringLook`, the same sum): the ring's depths and grains
// go to the GPU once, and a frame sends only what the angles change. One TSL source for WebGPU and WebGL2.
import { exp, float, floor, clamp, min, mix, select, uniform, uv, vec3, vec4 } from "three/tsl";
import { kitTexture, load } from "./settle-kit.ts";
import { RING_LOOK_SCALE, ringAngles, type RingLookData } from "./rings.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The light across the ring at `u` (0 the inner edge, 1 the outer): colour over RING_LOOK_SCALE, linear and premultiplied, and in w the cover. */
export function ringLookNode(d: RingLookData, u: N = uv().x) {
  const n = d.tau.length;
  // Row 0: the grains' colour and the share that is dust; row 1: the depth.
  const data = new Float32Array(n * 8);
  for (let i = 0; i < n; i++) {
    data.set([d.rgb[i * 3]!, d.rgb[i * 3 + 1]!, d.rgb[i * 3 + 2]!, d.dust[i]!], i * 4);
    data[(n + i) * 4] = d.tau[i]!;
  }
  const tex = kitTexture(data, n, 2);
  const mu0 = uniform(1);
  const mu = uniform(1);
  const lit = uniform(1);
  const back = uniform(1);
  const fwd = uniform(1);
  const at = (i: N): N => {
    const c = load(tex, i, 0);
    const t = load(tex, i, 1).x;
    const down = exp(t.div(mu0).negate());
    const up = exp(t.div(mu).negate());
    const apart = mu0.sub(mu);
    const same = apart.abs().lessThan(1e-4);
    const face = mu0.mul(2).div(mu0.add(mu)).mul(float(1).sub(down.mul(up)));
    const through = select(same, t.mul(2).div(mu0).mul(down), mu0.mul(2).div(select(same, float(1), apart)).mul(down.sub(up)));
    const k = mix(back, fwd, c.w).mul(select(lit.greaterThan(0.5), face, through)).div(RING_LOOK_SCALE);
    return vec4(min(c.xyz.mul(k), vec3(1)), float(1).sub(up));
  };
  // Each pixel of the profile lit, then mixed with its neighbour.
  const x = u.mul(n).sub(0.5);
  const i = floor(x);
  return {
    node: mix(at(clamp(i, 0, n - 1)), at(clamp(i.add(1), 0, n - 1)), x.sub(i)) as N,
    set(normal: readonly number[], toLight: readonly number[], toEye: readonly number[]) {
      const a = ringAngles(d.phase, normal, toLight, toEye);
      mu0.value = a.mu0;
      mu.value = a.mu;
      lit.value = a.lit ? 1 : 0;
      back.value = a.back;
      fwd.value = a.fwd;
    },
    dispose: () => tex.dispose(),
  };
}
