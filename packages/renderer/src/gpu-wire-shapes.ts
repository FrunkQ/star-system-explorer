// What stands on the ground (the craft, the pads, a base) in the Wireframe looks (wire-look.ts), as the ground round it
// is: its feature edges in the look's ink, and in the two filled looks its faces under them, so what is behind is hidden.
import { AdditiveBlending, LineSegments, type BufferGeometry, type Material, type Mesh } from "three";
import { LineBasicNodeMaterial, MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { disposeWireEdges, WIRE_EDGE_STEPS, wireEdges, type WireLook } from "./wire-look.ts";
import { readWireDetail } from "../../ui-contract/src/index.ts";

/** The looks' colours (vec4): the lines, Flat's face and Flat lit's. */
export interface WirePaint {
  ink: Node<"vec4">;
  flat: Node<"vec4">;
  lit: Node<"vec4">;
}
/** Which look, and how much of it: a step of WIRE_DETAILS. */
export interface WireAsk {
  look: WireLook;
  detail?: number;
}
export const wireAskKey = (a: WireAsk | null): string => (a ? `${a.look}|${readWireDetail(a.detail)}` : "");

export function createWireShapes(paint: WirePaint) {
  const line = (add: boolean) => {
    const m = new LineBasicNodeMaterial({ transparent: true, depthWrite: false, ...(add ? { blending: AdditiveBlending } : {}) });
    m.colorNode = paint.ink;
    return m;
  };
  const fill = (c: Node<"vec4">) => {
    // A hair behind its own lines.
    const m = new MeshBasicNodeMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
    m.colorNode = c;
    return m;
  };
  // A shape with no faces to show still carries its lines, so it is not hidden: its material is.
  const none = new MeshBasicNodeMaterial();
  none.visible = false;
  const mats = { plain: line(false), add: line(true), flat: fill(paint.flat), lit: fill(paint.lit), none };
  const lines = new WeakMap<Mesh, LineSegments>();
  const known = new WeakSet<BufferGeometry>();
  return {
    /** Dress `mesh` for a Wireframe look; `open` never fills it (a flame). */
    show(mesh: Mesh, ask: WireAsk, open = false): void {
      const geo = mesh.geometry;
      if (!known.has(geo)) (known.add(geo), geo.addEventListener("dispose", () => disposeWireEdges(geo)));
      const edges = wireEdges(geo, WIRE_EDGE_STEPS[readWireDetail(ask.detail)]);
      let l = lines.get(mesh);
      if (!l) {
        l = new LineSegments(edges, mats.plain);
        l.frustumCulled = false;
        lines.set(mesh, l);
        mesh.add(l);
      }
      l.geometry = edges;
      l.visible = true;
      l.renderOrder = mesh.renderOrder;
      l.material = ask.look === "vector" ? mats.add : mats.plain;
      mesh.material = open || ask.look === "lines" || ask.look === "vector" ? mats.none : ask.look === "flat" ? mats.flat : mats.lit;
    },
    /** Back to its own material, its lines put away. */
    leave(mesh: Mesh, material: Material): void {
      const l = lines.get(mesh);
      if (l) l.visible = false;
      mesh.material = material;
    },
    dispose(): void {
      for (const m of Object.values(mats)) m.dispose();
    },
  };
}
