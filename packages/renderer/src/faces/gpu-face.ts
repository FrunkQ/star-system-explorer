// A ship's face on the GPU (SF1): the sheet from face-patch.ts wearing the paint from face-look.ts. Its numbers are
// uniforms, so a change of mood is a few floats and no new shader, picture or shape. One draw a face; no texture.
import { BufferAttribute, BufferGeometry, FrontSide, Mesh, type Matrix4, Vector3, Vector4, type ColorRepresentation, Color } from "three";
import { MeshPhysicalNodeMaterial } from "three/webgpu";
import { attribute, float, length, fwidth, mix, normalLocal, step, transformNormalToView, uniform, vec3 } from "three/tsl";
import { TSL_T } from "../materials/gpu-material.ts";
import { CALM, eyeNumbers, eyePaint, type EyeOf, type FacePose, type FaceStyle } from "./face-look.ts";
import { FACE_IRIS, FACE_LID, facePlaces, faceSheet, type FaceSheet, type FaceWear } from "./face-patch.ts";
import type { PlacedPart } from "../ship-build.ts";

// TSL nodes carry their maths as methods; three's types for them are loose, so the node type stays loose here too.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The numbers a face is drawn from, as uniforms: shared by every face of one ship. */
export interface FaceUniforms {
  /** Put a pose on. `look`: where it looks, right and up as it faces us; absent: the pose's own. */
  set(p: FacePose, look?: readonly [number, number]): void;
  /** The paint at a point of the sheet: its colour, how much of the hull it covers, how wet, and the surface's lean in the build's frame. */
  paint(sheet: Pick<FaceSheet, "right" | "up">): { colour: N; cover: N; wet: N; lean: N };
}

export function faceUniforms(style: FaceStyle, ink: { iris: ColorRepresentation; lid: ColorRepresentation }): FaceUniforms {
  const eye = () => [0, 1, 2].map(() => uniform(new Vector4()));
  const [left, right] = [eye(), eye()];
  // Tight, cross, and where it looks; rings, trembling and cheeks.
  const [how, lines] = [uniform(new Vector4()), uniform(new Vector4())];
  const colour = (c: ColorRepresentation) => uniform(new Color(c));
  const [iris, lid] = [colour(ink.iris), colour(ink.lid)];
  const put = (to: typeof left, n: number[]) => to.forEach((u, i) => u.value.set(n[4 * i] ?? 0, n[4 * i + 1] ?? 0, n[4 * i + 2] ?? 0, n[4 * i + 3] ?? 0));
  return {
    set(p, look = p.look) {
      put(left, eyeNumbers(p.left));
      put(right, eyeNumbers(p.right));
      how.value.set(p.stroke === "tight" ? 1 : 0, p.stroke === "cross" ? 1 : 0, look[0], look[1]);
      lines.value.set(p.rings, p.tremble, p.blush, 0);
    },
    paint(sheet) {
      const at: N = attribute("face", "vec2");
      const side: N = step(0, at.x);
      const [a, b, c]: N[] = left.map((l, i) => mix(l as N, right[i]! as N, side));
      const e: EyeOf<N> = { w: a.x, h: a.y, out: a.z, up: a.w, top: b.x, bottom: b.y, slant: b.z, bow: b.w, iris: c.x, shut: c.y };
      const way = side.mul(2).sub(1);
      const [t, l]: [N, N] = [how, lines];
      const px = length(fwidth(at)).mul(0.7).max(1e-4);
      const p = eyePaint<N>(TSL_T, style, at.x.abs(), at.y, px, e, { tight: t.x, cross: t.y, look: [t.z.mul(way), t.w], rings: l.x, tremble: l.y, blush: l.z }, { iris: [(iris as N).r, (iris as N).g, (iris as N).b], lid: [(lid as N).r, (lid as N).g, (lid as N).b] });
      return { colour: vec3(...p.colour), cover: p.cover, wet: p.wet, lean: vec3(...sheet.right).mul(p.lean[0].mul(way)).add(vec3(...sheet.up).mul(p.lean[1])) };
    },
  };
}

export function sheetGeometry(s: FaceSheet): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(s.positions, 3));
  g.setAttribute("face", new BufferAttribute(s.at, 2));
  g.setIndex(new BufferAttribute(s.indices, 1));
  g.computeVertexNormals();
  return g;
}

/** A face glows by this share of what a white thing in full sunlight gives, so its mood can still be read on the night side (fudge register, SF1-glow). */
export const FACE_GLOW = 0.05;
/** The same on the ground, where the exposure follows the scene: a share of the screen's own white, on a hull and on a shield in the fire. */
export const FACE_SHOWN = { hull: 0.1, shield: 0.9 } as const;

/** The face as a material under three.js's own lights (space and the Shipyard). `white`: what a white surface gives back there. */
export function faceMaterial(u: FaceUniforms, sheet: FaceSheet, white: number): MeshPhysicalNodeMaterial {
  const m = new MeshPhysicalNodeMaterial({ side: FrontSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const p = u.paint(sheet);
  m.colorNode = p.colour;
  m.opacityNode = p.cover;
  m.roughnessNode = mix(float(0.62), float(0.07), p.wet);
  m.metalnessNode = float(0);
  m.normalNode = transformNormalToView(normalLocal.add(p.lean).normalize());
  m.emissiveNode = p.colour.mul(FACE_GLOW * white);
  return m;
}

/** A build's face, ready to be put on it. */
export interface HullFace {
  /** One mesh a face, each with the part it is on. */
  sheets: { key: string; mesh: Mesh<BufferGeometry, MeshPhysicalNodeMaterial> }[];
  set: FaceUniforms["set"];
  dispose(): void;
}

/**
 * A build's face over its hull (`hull`: loose triangles in the build's frame), null when there is nowhere to wear it.
 * `moved`: where its state has put a part, when that is not where it was built.
 */
export function hullFace(placed: readonly PlacedPart[], w: FaceWear, hull: readonly ArrayLike<number>[], white: number, moved?: ReadonlyMap<string, Matrix4>): HullFace | null {
  const u = faceUniforms(w.style ?? "cartoon", { iris: w.iris ?? FACE_IRIS, lid: w.lid ?? FACE_LID });
  const sheets = (facePlaces(placed, w) ?? []).flatMap((p) => {
    const m = moved?.get(p.key!);
    const way = (v: readonly [number, number, number]) => new Vector3(...v).transformDirection(m!).toArray() as [number, number, number];
    const sheet = faceSheet(m ? { ...p, at: new Vector3(...p.at).applyMatrix4(m).toArray() as [number, number, number], out: way(p.out), up: way(p.up) } : p, hull);
    if (!sheet) return [];
    const mesh = new Mesh(sheetGeometry(sheet), faceMaterial(u, sheet, white));
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    return [{ key: p.key!, mesh }];
  });
  if (!sheets.length) return null;
  u.set(CALM);
  return { sheets, set: u.set, dispose: () => sheets.forEach(({ mesh }) => (mesh.geometry.dispose(), mesh.material.dispose())) };
}
