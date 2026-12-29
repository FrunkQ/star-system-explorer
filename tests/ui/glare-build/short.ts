// The glare's own blur: three's Gaussian blur, but a tap past the picture's edge counts for nothing and the rest make up
// for it. Three reads the edge again for every such tap, so a galaxy or star in the outermost row of pixels counted for
// half the kernel, and flashed as a wide glow for the one frame it stood there.
import GaussianBlurNode, { type GaussianBlurNodeOptions } from "three/addons/tsl/display/GaussianBlurNode.js";
import { Fn, Loop, dFdx, dFdy, exp, int, float, min, step, texture, uv, vec2, vec4 } from "three/tsl";
import { type NodeBuilder, type NodeMaterial, type RenderTarget, type TextureNode, type UniformNode, type Vector2, type Node } from "three/webgpu";

/** What three's node keeps to itself and this one uses. */
interface Inside {
  _invSize: UniformNode<"vec2", Vector2>;
  _horizontalRT: RenderTarget;
  _hMaterial: NodeMaterial;
  _vMaterial: NodeMaterial;
}

/** How many of the blur's widths it is read out to. Three stops at 3, where it still has a hundredth of its height: round a
 * lamp a thousand times white that end showed, a glowing square (each way is blurred by itself, so its end is straight). */
const OUT_TO = 4.4;
/**
 * The blur's reads to one side, as wide as three's of `n` taps: the middle's share, then each read's place and share.
 * `paired`: two taps are one read between them, which the picture's own filtering mixes in their proportion. Only for a
 * picture of the blur's own size: in a larger one they fall between its points unevenly, and a lamp's glow came out barred.
 */
export function blurReads(n: number, paired: boolean): { middle: number; reads: { at: number; share: number }[] } {
  const wide = n / 3;
  const taps = 2 * Math.ceil((OUT_TO * wide) / 2);
  const w = Array.from({ length: taps + 1 }, (_, i) => Math.exp((-0.5 * i * i) / (wide * wide)));
  const sum = 2 * w.reduce((a, b) => a + b, 0) - 1;
  if (!paired) return { middle: 1 / sum, reads: w.slice(1).map((x, i) => ({ at: i + 1, share: x / sum })) };
  const reads = Array.from({ length: taps / 2 }, (_, k) => {
    const [i, a, b] = [2 * k + 1, w[2 * k + 1]!, w[2 * k + 2]!];
    return { at: i + b / (a + b), share: (a + b) / sum };
  });
  return { middle: 1 / sum, reads };
}

export class GlareBlurNode extends GaussianBlurNode {
  static get type() {
    return "GlareBlurNode";
  }
  private readonly taken: (c: Node<"vec4">) => Node<"vec4">;
  /** `taken`: what is blurred of each point of the picture, when not the point as it is. */
  constructor(from: TextureNode, reach: Node<"float">, sigma: number, options: GaussianBlurNodeOptions, taken = (c: Node<"vec4">) => c) {
    super(from, reach, sigma, options);
    this.taken = taken;
  }
  override setup(builder: NodeBuilder) {
    const out = super.setup(builder);
    const own = this as unknown as Inside;
    const reach = this.directionNode as Node<"float">;
    const blur = (from: TextureNode, along: Node<"vec2">, paired: boolean, taken = (c: Node<"vec4">) => c) =>
      Fn(() => {
        const { middle, reads } = blurReads(3 + 2 * this.sigma, paired);
        const at = uv();
        // Kept finite: a star can pass half-float's top, and an infinity times no weight is not a number.
        const read = (p: Node<"vec2">) => taken(min(from.sample(p), vec4(6e4)));
        const wide = (3 + 2 * this.sigma) / 3;
        const step1 = along.mul(reach).mul(own._invSize).toVar();
        const [dx, dy] = [dFdx(at).toVar(), dFdy(at).toVar()];
        const sum = vec4(read(at).mul(middle)).toVar();
        const held = float(middle).toVar();
        const near = (p: any) => taken(min((from.sample(p) as any).grad(dx, dy), vec4(6e4)));
        Loop({ start: int(0), end: int(reads.length), type: "int", condition: "<" } as any, ({ i }: any) => {
          const g = (n: any) => exp(n.mul(n).mul(-0.5 / (wide * wide))).mul(middle);
          const k = float(i);
          const [a, b] = paired ? [g(k.mul(2).add(1)).toVar(), g(k.mul(2).add(2)).toVar()] : [g(k.add(1)).toVar(), null];
          const share = b ? a.add(b).toVar() : a;
          const off = step1.mul(b ? k.mul(2).add(1).add(b.div(share)) : k.add(1)).toVar();
          for (const p of [at.add(off), at.sub(off)]) {
            const inside = step(0, p.x).mul(step(p.x, 1)).mul(step(0, p.y)).mul(step(p.y, 1)).mul(share).toVar();
            sum.addAssign(near(p).mul(inside));
            held.addAssign(inside);
          }
        });
        return sum.div(held);
      })();
    own._hMaterial.fragmentNode = blur(this.textureNode, vec2(1, 0), false, this.taken);
    own._vMaterial.fragmentNode = blur(texture(own._horizontalRT.texture, uv()), vec2(0, 1), true);
    return out;
  }
}
