// The ship's own screen as a picture tube: the scene drawn at a tube's number of lines, then laid on the glass, bent as
// ui-contract crt-glass.ts says. The page's own filter (chart-grammar crt-glass.svelte.ts) bends words well enough, but its
// map has 256 steps, so on a 4K screen a line it bent went down in stairs two pixels high (the first look at the film on a
// real card, 29 Dec 2026). Here the place looked at is worked out for every pixel and read between the picture's own.
import { Color, HalfFloatType, LinearFilter, RenderTarget, Vector2, type Camera, type Scene } from "three";
import { MeshBasicNodeMaterial, QuadMesh, type Node, type WebGPURenderer } from "three/webgpu";
import { Fn, abs, dot, float, fwidth, length, max, mix, screenUV, smoothstep, texture, uniform, vec3, vec4 } from "three/tsl";
import { GLASS_MOST } from "../../ui-contract/src/index.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface TubeFrame {
  /** How curved its glass is, 0 to 1 (crt-glass.ts). */
  glass: number;
  /** The colour past its edge. */
  rim: string;
  /** A vector screen (ui-contract tube.ts): its beam draws the lines themselves, so there are no rows of a picture to keep to. */
  vector?: boolean;
}
export interface Tube {
  render(scene: Scene, camera: Camera, f: TubeFrame): void;
  dispose(): void;
}

/** The most lines the tube draws: on a finer screen each is as many pixels deep, so a drawn line keeps its weight. */
export const TUBE_LINES = 1080;
/** The tube's rounded corners, as shares of its width and height. */
const CORNER = 0.04;

/** The size of the tube's own picture for a screen this many pixels across and down. */
export function tubeSize(w: number, h: number, vector = false): [number, number] {
  const k = vector ? 1 : Math.min(1, TUBE_LINES / Math.max(1, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

export function createTube(renderer: WebGPURenderer): Tube {
  const rt = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: true, samples: 4, minFilter: LinearFilter, magFilter: LinearFilter });
  const drawn = texture(rt.texture);
  const uGlass = uniform(0);
  const uRim = uniform(new Color(0, 0, 0));
  const mat = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  mat.colorNode = Fn(() => {
    // `throughGlass`'s sum: where in the flat picture the eye sees through here, from -1 to 1 both ways.
    const g: N = (screenUV as N).mul(2).sub(1);
    const p: N = g.mul(float(1).add(uGlass.mul(dot(g, g)))).toVar();
    const past: N = max(abs(p).sub(1 - 2 * CORNER), 0).div(2 * CORNER);
    const edge: N = length(past);
    const soft: N = max(fwidth(edge), 1e-4);
    const inside: N = float(1).sub(smoothstep(float(1).sub(soft), float(1), edge)).toVar();
    return vec4(mix(vec3(uRim as N), (drawn.sample(p.mul(0.5).add(0.5)) as N).rgb, mix(float(1), inside, uGlass.greaterThan(0).select(float(1), float(0)))), 1);
  })() as Node<"vec4">;
  const quad = new QuadMesh(mat);
  const size = new Vector2();
  return {
    render(scene, camera, f) {
      renderer.getDrawingBufferSize(size);
      const [w, h] = tubeSize(size.x, size.y, f.vector);
      if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
      uGlass.value = GLASS_MOST * Math.min(1, Math.max(0, f.glass));
      uRim.value.set(f.rim);
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderer.setRenderTarget(was);
      quad.render(renderer);
    },
    dispose() {
      rt.dispose();
      mat.dispose();
    },
  };
}
