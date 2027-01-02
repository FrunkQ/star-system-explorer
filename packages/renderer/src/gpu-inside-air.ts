// The view from inside a world's air (from-here.ts `drawInside`), drawn by the card on the one renderer (UR7c). The same
// table of lines of sight, the same billows at the same places, the same exposure: only who does the sums differs, so a
// picture is as fine as the screen and moves with it, where the processor drew 640 by 360 and half that on the way.
// `tests/ui/inside-air/check.mjs` holds the two to each other.
import { DataTexture, FloatType, LinearSRGBColorSpace, NearestFilter, NoBlending, NoToneMapping, RGBAFormat, Vector2, Vector3, Vector4 } from "three";
import { Fn, If, Loop, abs, acos, clamp, dot, exp, float, floor, int, ivec2, max, min, mix, normalize, pow, screenUV, select, sign, sqrt, textureLoad, uint, uniform, vec2, vec3, vec4, length } from "three/tsl";
import { MeshBasicNodeMaterial, QuadMesh, type WebGPURenderer } from "three/webgpu";
import { FALL_STEPS, facing, INSIDE_DRAWN, insideNumbers, TABLE_A, TABLE_E, type FaceSeen, type FromHere, type InsideView, type SkyTable } from "./from-here.ts";

// three's node types do not follow arithmetic across vectors: one loose type, as the other shader files here keep.
type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The smaller of two whole numbers (three types `min` for broken ones alone). */
const least = min as unknown as (a: N, b: N) => N;

const { THINS, BILLOW_EDGE, LEAST_SINE, RINGS, RING_WIDER, RINGS_TO } = INSIDE_DRAWN;
/** Four blocks of the table, one under the other, and under them what falls takes out by height. */
const BLOCKS = ["before", "through", "cloud", "gap"] as const;
const FALL_ROW = TABLE_E * BLOCKS.length;

/** The same repeatable hash as from-here.ts `hash2`: whole numbers that wrap, so the billows lie where the processor lays them. */
const hash2 = Fn(([x, y]: [N, N]) => {
  const h: N = uint(int(x)).mul(uint(0x27d4eb2d)).bitXor(uint(int(y)).mul(uint(0x165667b1))).toVar();
  h.assign(h.bitXor(h.shiftRight(uint(15))).mul(uint(0x85ebca6b)));
  h.assign(h.bitXor(h.shiftRight(uint(13))).mul(uint(0xc2b2ae35)));
  return float(h.bitXor(h.shiftRight(uint(16)))).div(4294967296);
});
const noise = Fn(([p]: [N]) => {
  const i: N = floor(p).toVar();
  const f: N = p.sub(i).toVar();
  const u: N = f.mul(f).mul(f.mul(-2).add(3));
  const at = (x: number, y: number): N => hash2(i.x.add(x), i.y.add(y));
  return mix(mix(at(0, 0), at(1, 0), u.x), mix(at(0, 1), at(1, 1), u.x), u.y);
});
const billow = Fn(([p]: [N]) => {
  const s: N = float(0).toVar();
  for (let o = 0, amp = 0.5, f = 1; o < 4; o++, amp *= 0.5, f *= 2.03) s.addAssign(noise(p.mul(f).add(vec2(o * 17.3, -o * 9.1))).mul(amp));
  return clamp(s.div(0.9375).sub(0.5).mul(2.2).add(0.5), 0, 1);
});
const cloudy = (b: N, cover: N): N => clamp(b.sub(float(1).sub(cover)).add(BILLOW_EDGE).div(2 * BILLOW_EDGE), 0, 1);

export interface InsideAirGpu {
  /** Draw the view over the whole canvas, as the screen shows it. */
  draw(fh: FromHere, table: SkyTable, view: InsideView, w: number, h: number): void;
  dispose(): void;
}

export function createInsideAirGpu(renderer: WebGPURenderer): InsideAirGpu {
  // The picture is in the screen's own values already (from-here.ts `shown`).
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  const rows = FALL_ROW + FALL_STEPS / TABLE_A;
  const data = new Float32Array(TABLE_A * rows * 4);
  const tex = new DataTexture(data, TABLE_A, rows, RGBAFormat, FloatType);
  tex.minFilter = tex.magFilter = NearestFilter;

  const v3 = () => uniform(new Vector3());
  const [fwd, right, up, sun, disc, white, gas] = [v3(), v3(), v3(), v3(), v3(), v3(), v3()] as N[];
  const tan: N = uniform(new Vector2());
  const at: N = uniform(new Vector2());
  const [exposure, sunCos] = [uniform(1), uniform(1)] as N[];
  // A face: (which: 0 none, 1 a face, 2 inside; how far over the eye; cover; size), and (laid x, y, thickness, place).
  const v4 = () => uniform(new Vector4());
  const faces = [0, 1].map(() => [v4(), v4()] as N[]);
  // What falls: foot, base, share, and whether any does.
  const fall: N = v4();

  const sample = (block: number, e: N, a: N): N => {
    const at4 = (de: number, da: number): N => textureLoad(tex, ivec2(least(int(a).add(da), int(TABLE_A - 1)), least(int(e).add(de), int(TABLE_E - 1)).add(block * TABLE_E))).xyz;
    const [fe, fa] = [e.fract(), a.fract()];
    return mix(mix(at4(0, 0), at4(0, 1), fa), mix(at4(1, 0), at4(1, 1), fa), fe);
  };
  const fallsAt = (k: N): N => {
    const one = (n: N): N => textureLoad(tex, ivec2(n.mod(int(TABLE_A)), n.div(int(TABLE_A)).add(FALL_ROW))).x;
    const c: N = clamp(k, 0, FALL_STEPS - 1);
    return mix(one(int(c)), one(least(int(c).add(1), int(FALL_STEPS - 1))), c.fract());
  };

  /** How deep the shafts under the deck above are along a look, and how far off the most of them (from-here.ts `shaftsOn`). */
  const shafts = Fn(([d]: [N]) => {
    const [f0, f1] = faces[0]!;
    const dz: N = select(abs(d.z).lessThan(LEAST_SINE), select(d.z.lessThan(0), -LEAST_SINE, LEAST_SINE), d.z).toVar();
    const deep: N = float(0).toVar();
    const far: N = float(0).toVar();
    If(fall.w.greaterThan(0.5).and(fall.x.lessThan(0).or(dz.greaterThan(0))), () => {
      const t: N = max(0, fall.x.div(dz)).toVar();
      const end: N = select(dz.greaterThan(0), fall.y.div(dz), fall.x.div(dz)).toVar();
      const flat: N = max(1e-4, length(d.xy)).toVar();
      const size: N = f0.w;
      const ring: N = size.mul(RINGS_TO * RING_WIDER ** (1 - RINGS)).toVar();
      Loop({ start: int(0), end: int(RINGS), type: "int", condition: "<=" }, ({ i }: { i: N }) => {
        If(t.lessThan(end), () => {
          const last: N = i.equal(int(RINGS));
          const to: N = select(last, end, min(end, max(t, ring.div(flat)))).toVar();
          const mid: N = t.add(to).mul(0.5).toVar();
          const there: N = fall.z.toVar();
          If(last.not(), () => {
            const p: N = d.xy.mul(mid).add(at).div(size).toVar();
            there.assign(cloudy(billow(p.add(f1.xy)), fall.z));
            there.mulAssign(noise(p.mul(11)).mul(1.2).add(0.4));
          });
          const k: N = dz.mul(mid).sub(fall.x).div(fall.y.sub(fall.x)).mul(FALL_STEPS - 1);
          const tau: N = there.mul(fallsAt(k)).mul(max(0, to.sub(t))).toVar();
          deep.addAssign(tau);
          far.addAssign(tau.mul(mid));
          t.assign(to);
        });
        ring.mulAssign(RING_WIDER);
      });
    });
    return vec2(deep, far.div(max(deep, 1e-30)));
  });

  const picture = Fn(() => {
    // From the top left corner of the picture.
    const q: N = screenUV;
    const d: N = normalize(fwd.add(right.mul(q.x.mul(2).sub(1).mul(tan.x))).add(up.mul(float(1).sub(q.y.mul(2)).mul(tan.y)))).toVar();
    const cs: N = clamp(dot(d, sun), -1, 1).toVar();
    const e: N = sign(d.z).mul(sqrt(abs(d.z))).add(1).mul((TABLE_E - 1) / 2).toVar();
    const a: N = acos(cs).mul((TABLE_A - 1) / Math.PI).toVar();
    const climbs: N = d.z.greaterThanEqual(0);
    const f0: N = select(climbs, faces[0]![0], faces[1]![0]).toVar();
    const f1: N = select(climbs, faces[0]![1], faces[1]![1]).toVar();
    const c: N = float(0).toVar();
    If(f0.x.greaterThan(1.5), () => {
      const p: N = vec2(d.x.mul(4).add(d.z.mul(3.1)).add(f1.w.mul(31.7)), d.y.mul(4).sub(d.z.mul(2.7)).sub(f1.w.mul(11.3))).add(at.div(f1.z));
      c.assign(f0.z.mul(float(1).sub(billow(p).mul(THINS))));
    }).ElseIf(f0.x.greaterThan(0.5), () => {
      const reach: N = abs(f0.y).div(max(abs(d.z), LEAST_SINE));
      c.assign(cloudy(billow(d.xy.mul(reach).add(at).div(f0.w).add(f1.xy)), f0.z));
    });
    const v: N = sample(0, e, a).toVar();
    If(f0.x.greaterThan(0.5), () => {
      v.addAssign(sample(1, e, a).mul(mix(sample(3, e, a), sample(2, e, a), c)));
    });
    v.addAssign(select(cs.greaterThan(sunCos), disc.mul(select(d.z.greaterThan(0), float(1).sub(c), float(1))), vec3(0)));
    const s: N = shafts(d).toVar();
    If(s.x.greaterThan(0), () => {
      v.addAssign(white.sub(v).mul(float(1).sub(exp(s.x.negate()))).mul(exp(gas.mul(s.y).negate())));
    });
    // from-here.ts `shown`.
    const x: N = v.mul(exposure).mul(Math.PI);
    const t: N = clamp(x.div(x.div(4).add(1)), 0, 1).toVar();
    return vec4(mix(t.mul(12.92), pow(max(t, 1e-9), vec3(1 / 2.4)).mul(1.055).sub(0.055), t.greaterThan(0.0031308)), 1);
  });
  const material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  material.blending = NoBlending;
  material.fragmentNode = picture();
  const quad = new QuadMesh(material);

  const put = (into: N[], f: FaceSeen | null) => {
    into[0].value.set(f ? (f.inside ? 2 : 1) : 0, f?.up_m ?? 0, f?.cover ?? 0, f?.size_m ?? 1);
    into[1].value.set(f?.laid[0] ?? 0, f?.laid[1] ?? 0, f?.thick_m ?? 1, f?.i ?? 0);
  };
  let held: SkyTable | null = null;
  return {
    draw(fh, table, view, w, h) {
      const n = insideNumbers(fh, table, view);
      if (held !== table) {
        held = table;
        BLOCKS.forEach((b, k) => {
          const from = table[b];
          for (let i = 0; i < TABLE_E * TABLE_A; i++) for (let c = 0; c < 3; c++) data[(k * TABLE_E * TABLE_A + i) * 4 + c] = from[i * 3 + c]!;
        });
        for (let k = 0; k < FALL_STEPS; k++) data[(FALL_ROW * TABLE_A + k) * 4] = n.falls?.per_m[k] ?? 0;
        tex.needsUpdate = true;
      }
      const axes = facing(view);
      [fwd, right, up].forEach((u, k) => u.value.fromArray(axes[k]!));
      const ty = Math.tan(view.fov / 2);
      tan.value.set((ty * w) / h, ty);
      at.value.set(...(view.at ?? [0, 0]));
      sun.value.fromArray(view.sun);
      disc.value.fromArray(n.disc);
      white.value.fromArray(n.white);
      gas.value.fromArray(n.gas_per_m);
      [exposure.value, sunCos.value] = [n.exposure, n.sun_cos];
      put(faces[0]!, n.up);
      put(faces[1]!, n.down);
      fall.value.set(n.falls?.foot_m ?? 0, n.falls?.base_m ?? 1, n.falls?.share ?? 0, n.falls ? 1 : 0);
      quad.render(renderer);
    },
    dispose() {
      material.dispose();
      tex.dispose();
    },
  };
}
