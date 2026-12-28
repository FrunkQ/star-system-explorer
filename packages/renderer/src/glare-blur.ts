// The glare's own blur: three's Gaussian blur, but a tap past the picture's edge counts for nothing and the rest make up
// for it. Three reads the edge again for every such tap, so a galaxy or star in the outermost row of pixels counted for
// half the kernel, and flashed as a wide glow for the one frame it stood there.
import GaussianBlurNode, { type GaussianBlurNodeOptions } from "three/addons/tsl/display/GaussianBlurNode.js";
import { Fn, float, min, step, texture, uv, vec2, vec4 } from "three/tsl";
import { type NodeBuilder, type NodeMaterial, type RenderTarget, type TextureNode, type UniformNode, type Vector2, type Node } from "three/webgpu";

/** What three's node keeps to itself and this one uses. */
interface Inside {
  _invSize: UniformNode<"vec2", Vector2>;
  _horizontalRT: RenderTarget;
  _hMaterial: NodeMaterial;
  _vMaterial: NodeMaterial;
  _getCoefficients(n: number): number[];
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
    const weights = own._getCoefficients(3 + 2 * this.sigma);
    const reach = this.directionNode as Node<"float">;
    const blur = (from: TextureNode, along: Node<"vec2">, taken = (c: Node<"vec4">) => c) =>
      Fn(() => {
        const at = uv();
        // Kept finite: a star can pass half-float's top, and an infinity times no weight is not a number.
        const read = (p: Node<"vec2">) => taken(min(from.sample(p), vec4(6e4)));
        const sum = vec4(read(at).mul(weights[0]!)).toVar();
        const held = float(weights[0]!).toVar();
        for (let i = 1; i < weights.length; i++) {
          const off = along.mul(reach).mul(own._invSize).mul(i).toVar();
          for (const p of [at.add(off), at.sub(off)]) {
            const inside = step(0, p.x).mul(step(p.x, 1)).mul(step(0, p.y)).mul(step(p.y, 1)).mul(weights[i]!).toVar();
            sum.addAssign(read(p).mul(inside));
            held.addAssign(inside);
          }
        }
        return sum.div(held);
      })();
    own._hMaterial.fragmentNode = blur(this.textureNode, vec2(1, 0), this.taken);
    own._vMaterial.fragmentNode = blur(texture(own._horizontalRT.texture, uv()), vec2(0, 1));
    return out;
  }
}
