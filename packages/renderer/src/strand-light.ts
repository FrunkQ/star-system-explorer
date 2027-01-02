// The light the strands of torn-apart galaxies add to the sky's glow, summed on the GPU for the picture (DL4).
//
// The kernel's whole glow map reads thousands of strand beads at every step of every sight line, most of its time and
// from high above a disc nearly all of it. For a picture it answers instead with the map without them and with its own
// tables (`sky_glow` with `strands_apart`): each bead's place, inverse covariance and height, a box round each eight,
// and what one solar mass a cubic kiloparsec adds at each step. This sums them, one sight line a pixel, as the kernel
// does (crates/sse-cosmos/src/remains.rs `Bead::density`; its test `the_strands_taken_apart_add_back_up` is this sum on
// the processor). Four data textures, WebGPU and WebGL2 from one source.
//
// Presentation only: the answer goes into the kept sky's glow (sky-store.ts), which only pictures read, never into the
// kernel or a save. A fact about the glow is the kernel's own whole map.
import type { DataTexture } from "three";
import type { MeshBasicNodeMaterial, WebGPURenderer } from "three/webgpu";
import { Break, Fn, If, Loop, abs, dot, exp, float, floor, int, log, max, min, screenCoordinate, select, sqrt, uniform, vec3, vec4 } from "three/tsl";
import type { StrandLight } from "../../ui-contract/src/index.ts";
import { drawFloats, kitTexture, load, raw } from "./settle-kit.ts";
import { cardNow, cardTurn } from "./device.ts";
import { openWorkDevice } from "./stage/device.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** Texels across a table's texture. */
const W = 1024;
/**
 * Boxes one fragment sums. From a disc's rim one sight line meets 600,000 bead steps: summed by one fragment, that
 * held the GPU past 80 ms and its driver dropped the draw without a word, reading back noughts (M1 Pro, 27 Dec 2026).
 * So a part is drawn as a pixel a column and a group of boxes a row, and the rows are added up here.
 */
const GROUP = 32;
/** Beads under one box, and how many spreads out a bead is read, squared (remains.rs `BOXED`, `FAR`). */
const BOXED = 8;
const FAR2 = 16;

/** Numbers in fours as a texture `W` across, the last row filled up with noughts. */
function table(data: Float32Array): DataTexture {
  const rows = Math.max(1, Math.ceil(data.length / 4 / W));
  const full = new Float32Array(rows * W * 4);
  full.set(data);
  return kitTexture(full, W, rows);
}
const at = (t: DataTexture, i: N): N => load(t, i.mod(W), i.div(W));

/** The strands' sums on one device, which `done` lets go. `most`: the most pixels one draw holds, asked before each. */
export function strandSums(renderer: WebGPURenderer, most = () => Infinity): StrandLight {
  let beads = table(new Float32Array());
  let boxes = beads;
  let count = 0;
  return {
    async add(part) {
      if (part.beads && part.boxes) {
        beads = table(part.beads);
        boxes = table(part.boxes);
        count = part.boxes.length / 8;
      }
      const n = part.steps_kpc.length;
      const pixels = part.dirs.length / 3;
      const bands = part.light.length / (pixels * n);
      if (bands > 3) throw new Error("the strands' light is summed for three bands at most");
      const d4 = new Float32Array(pixels * 4);
      for (let p = 0; p < pixels; p++) d4.set(part.dirs.subarray(p * 3, p * 3 + 3), p * 4);
      // Each step's light in up to three bands, and how far along it is.
      const l4 = new Float32Array(pixels * n * 4);
      for (let i = 0; i < pixels * n; i++) {
        l4.set(part.light.subarray(i * bands, (i + 1) * bands), i * 4);
        l4[i * 4 + 3] = part.steps_kpc[i % n]!;
      }
      const dirs = table(d4);
      const light = table(l4);
      const m = sumMaterial({ beads, boxes, dirs, light, count, steps: part.steps_kpc });
      try {
        const out = new Float64Array(pixels * bands);
        const rows = Math.max(1, Math.ceil(count / GROUP));
        // Row after row, however many a draw: the sums are added in one order, so they are the same numbers.
        for (let y = 0, n; y < rows; y += n) {
          n = Math.min(rows - y, Math.max(1, Math.floor(most() / pixels)));
          m.from.value = y;
          const px = await drawFloats(renderer, m.material, pixels, n);
          for (let i = 0; i < px.length; i += 4) {
            // The shader writes 1 in the fourth place: a draw the device dropped reads back noughts, a broken one no
            // number, and the kernel's own whole map is asked for instead.
            if (px[i + 3] !== 1) throw new Error("the device dropped the draw");
            for (let b = 0; b < bands; b++) out[((i / 4) % pixels) * bands + b]! += px[i + b]!;
          }
        }
        if (!out.every((x) => Number.isFinite(x) && x >= 0)) throw new Error("the strands' light read back broken");
        return Float32Array.from(out);
      } finally {
        m.material.dispose();
        dirs.dispose();
        light.dispose();
      }
    },
    done() {
      beads.dispose();
      boxes.dispose();
      renderer.dispose();
    },
  };
}

function sumMaterial(t: { beads: DataTexture; boxes: DataTexture; dirs: DataTexture; light: DataTexture; count: number; steps: Float32Array }): { material: MeshBasicNodeMaterial; from: { value: number } } {
  const n = t.steps.length;
  const count = uniform(t.count, "int");
  // The first row of this draw.
  const from = uniform(0, "int");
  const near = uniform(t.steps[0]!);
  // The steps are even in the log of distance.
  const each = uniform(Math.log(t.steps[n - 1]! / t.steps[0]!) / (n - 1));
  const m = raw();
  m.fragmentNode = Fn(() => {
    const p = int(floor(screenCoordinate.x)).toVar();
    const first = int(floor(screenCoordinate.y)).add(from).mul(GROUP).toVar();
    const last: N = (min as N)(first.add(GROUP), count).toVar();
    const sum = vec3(0).toVar();
    const d = at(t.dirs, p).xyz.toVar();
    // Which way along a box's sides the line runs; a side it runs along is met very far off, not at a nought divided.
    const slow = (x: N): N => select(abs(x).lessThan(1e-9), float(1e-9), x);
    const per = vec3(1).div(vec3(slow(d.x), slow(d.y), slow(d.z))).toVar();
    Loop({ start: first, end: last, type: "int", condition: "<", name: "box" } as N, ({ box }: N) => {
      const lo: N = at(t.boxes, box.mul(2)).xyz.mul(per).toVar();
      const hi: N = at(t.boxes, box.mul(2).add(1)).xyz.mul(per).toVar();
      const a: N = min(lo, hi).toVar();
      const b: N = max(lo, hi).toVar();
      const enter = max(max(a.x, a.y), max(a.z, 0));
      If(min(min(b.x, b.y), b.z).greaterThanEqual(enter), () => {
        Loop({ start: int(0), end: int(BOXED), type: "int", condition: "<", name: "bead" } as N, ({ bead }: N) => {
          const i = box.mul(BOXED).add(bead).mul(3).toVar();
          const c = at(t.beads, i).toVar();
          // A strand's last box may hold fewer.
          If(c.w.lessThanEqual(0), () => void Break());
          const own = at(t.beads, i.add(1)).xyz.toVar();
          const mix = at(t.beads, i.add(2)).xyz.toVar();
          const inv = (v: N): N => own.mul(v).add(vec3(mix.x.mul(v.y).add(mix.y.mul(v.z)), mix.x.mul(v.x).add(mix.z.mul(v.z)), mix.y.mul(v.x).add(mix.z.mul(v.y))));
          const spreads = (s: N): N => {
            const x = d.mul(s).sub(c.xyz).toVar();
            return dot(x, inv(x));
          };
          // Where the line passes nearest in spreads, and how far either way it stays in reach.
          const id = inv(d).toVar();
          const A = max(dot(d, id), 1e-20).toVar();
          const mid = dot(c.xyz, id).div(A).toVar();
          const left = float(FAR2 + 1).sub(spreads(mid)).toVar();
          If(left.greaterThan(0), () => {
            const reach = sqrt(left.div(A)).toVar();
            // A step more either way: the kernel's own test decides which are read.
            const step = (s: N): N => int(floor(log(max(s, near).div(near)).div(each)));
            const from: N = (max as N)(step(mid.sub(reach)).sub(1), int(0)).toVar();
            const to: N = (min as N)(step(mid.add(reach)).add(2), int(n - 1)).toVar();
            Loop({ start: from, end: to, type: "int", condition: "<=", name: "k" } as N, ({ k }: N) => {
              const l = at(t.light, p.mul(n).add(k)).toVar();
              const q = spreads(l.w).toVar();
              If(q.lessThanEqual(FAR2), () => void sum.addAssign(l.xyz.mul(c.w.mul(exp(q.mul(-0.5))))));
            });
          });
        });
      });
    });
    return vec4(sum, 1);
  })();
  return { material: m, from };
}

/** The strands' sums on a GPU of their own, off screen; null without a real graphics card. */
export async function openStrandLight(): Promise<StrandLight | null> {
  const d = await openWorkDevice({ hardware: true });
  if (!d) return null;
  const sums = strandSums(d.renderer, () => cardNow().pixels);
  return { add: (part) => cardTurn(() => sums.add(part)), done: sums.done };
}
