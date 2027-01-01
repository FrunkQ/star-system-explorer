// The other worlds over a landing site, on the GPU: each a square facing the eye at the edge of the sky, wearing the
// still of it (ground-world-stills.ts). The sky's own air lies in front of it, so a moon by day is pale in the blue, and
// it hides the star, the stars and the band behind it. Each has its own material: no texture is added to the ground's.
import { ClampToEdgeWrapping, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, PlaneGeometry, RGBAFormat, SRGBColorSpace, UnsignedByteType, Vector3 } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { Fn, normalize, positionWorld, texture, uniform, uv, vec4 } from "three/tsl";
import type { WorldStill } from "./ground-world-stills.ts";

type V3 = [number, number, number];

/** One world over the site this frame. */
export interface DrawnWorld {
  id: string;
  still: WorldStill;
  /** Toward its middle, and the still's right and up, in the site's frame. */
  dir: V3;
  right: V3;
  up: V3;
  /** What a pixel of the still is worth in the drawing's light, per colour. */
  light: V3;
}

/** The most worlds worn as pictures at once; the rest are points of light. */
export const MOST_WORLDS = 6;
/** Nearer than the sky's dome and its stars, farther than any ground, m. */
const AT_M = 2.5e6;

/** `seen(d, behind)`: what the eye sees along `d` with `behind` past the air; `left(d)`: how much of it the land lets show. */
export function createGroundWorlds(seen: (d: Node<"vec3">, behind: Node<"vec3">) => Node<"vec3">, clear: (d: Node<"vec3">) => Node<"vec3">, left: (d: Node<"vec3">) => Node<"float">) {
  const group = new Group();
  const square = new PlaneGeometry(2, 2);
  const put = () => {
    const blank = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat);
    blank.colorSpace = SRGBColorSpace;
    blank.needsUpdate = true;
    const node = texture(blank, uv());
    const light = uniform(new Vector3(0, 0, 0));
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    mat.colorNode = Fn(() => {
      const d = normalize(positionWorld).toVar();
      const t = node.toVar();
      return vec4(seen(d, t.xyz.mul(light).mul(clear(d))), t.w.mul(left(d)));
    })();
    const mesh = new Mesh(square, mat);
    mesh.renderOrder = -0.5;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    group.add(mesh);
    return { node, light, mat, mesh, tex: blank as DataTexture, key: "" };
  };
  const pool: ReturnType<typeof put>[] = [];
  const turn = new Matrix4();
  return {
    group,
    materials: () => pool.map((p) => p.mat),
    /** True when a new one was made, whose shader is still to be built. */
    set(worlds: readonly DrawnWorld[]): void {
      const now = worlds.slice(0, MOST_WORLDS);
      while (pool.length < now.length) pool.push(put());
      pool.forEach((p, i) => {
        const w = now[i];
        p.mesh.visible = !!w;
        if (!w) return;
        if (p.key !== w.still.key) {
          p.key = w.still.key;
          p.tex.dispose();
          const n = w.still.width;
          // Row 0 is the picture's top; the square's v runs up.
          const rows = new Uint8Array(n * n * 4);
          for (let y = 0; y < n; y++) rows.set(w.still.data.subarray(y * n * 4, (y + 1) * n * 4), (n - 1 - y) * n * 4);
          const t = new DataTexture(rows, n, n, RGBAFormat, UnsignedByteType);
          t.colorSpace = SRGBColorSpace;
          t.magFilter = LinearFilter;
          t.minFilter = LinearMipmapLinearFilter;
          t.generateMipmaps = true;
          t.wrapS = t.wrapT = ClampToEdgeWrapping;
          t.needsUpdate = true;
          p.tex = t;
          p.node.value = t;
        }
        p.light.value.set(...w.light);
        const s = AT_M * w.still.tan;
        turn.makeBasis(new Vector3(...w.right), new Vector3(...w.up), new Vector3(-w.dir[0], -w.dir[1], -w.dir[2])).scale(new Vector3(s, s, s)).setPosition(w.dir[0] * AT_M, w.dir[1] * AT_M, w.dir[2] * AT_M);
        p.mesh.matrix.copy(turn);
        p.mesh.matrixWorldNeedsUpdate = true;
      });
    },
    dispose() {
      for (const p of pool) (p.tex.dispose(), p.mat.dispose());
      square.dispose();
    },
  };
}
