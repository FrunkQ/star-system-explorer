// The shapes a view stands its worlds, lines and dots on, kept from one frame to the next. three.js gives every object it
// draws small graphics buffers of its own and lets them go only when the object says "dispose": a view that made a new
// Mesh for each world on every frame left hundreds of buffers a second behind it on WebGPU, and the graphics process grew
// by about 0.4 GB a minute with nothing moving (the PC, 30 Dec 2026). Here a shape drawn with a material last frame is
// drawn again with it this frame, wherever it now stands and whatever geometry it now wears.
import { type BufferGeometry, Line, type Material, Mesh, Object3D, Sprite } from "three";

export interface KeptShapes {
  mesh(geometry: BufferGeometry, material: Material): Mesh;
  line(geometry: BufferGeometry, material: Material): Line;
  /** A sprite, on three's own square or on `geometry`, drawn `count` times. */
  sprite(material: Material, geometry?: BufferGeometry, count?: number): Sprite;
  /** Once a frame, after it is drawn: let go what it did not use, but for one shape a material, for when it is back. */
  drawn(): void;
  dispose(): void;
  /** Shapes held now. */
  readonly size: number;
}

type Shape = Mesh | Line | Sprite;
interface Row {
  shapes: Shape[];
  used: number;
}

/** Tell three.js to free what it holds for an object. */
export const letGo = (x: Object3D): void => void (x as { dispatchEvent(e: { type: string }): void }).dispatchEvent({ type: "dispose" });

/**
 * Where a shape stands in the order things were put in the scene: what is drawn first of two at the same place, such as
 * a world's clouds and its air. three.js goes by the object's id for that, which a kept shape has from an earlier frame.
 */
export const turnOf = (x: Object3D): number => (x.userData.turn as number | undefined) ?? x.id;

interface Sorted {
  groupOrder: number | null;
  renderOrder: number | null;
  z: number | null;
  id: number | null;
  object: Object3D | null;
}
/** three.js's own two orders (RenderList.js), with `turnOf` for the last word. */
export const nearFirst = (a: Sorted, b: Sorted): number => a.groupOrder! - b.groupOrder! || a.renderOrder! - b.renderOrder! || a.z! - b.z! || turnOf(a.object!) - turnOf(b.object!);
export const farFirst = (a: Sorted, b: Sorted): number => a.groupOrder! - b.groupOrder! || a.renderOrder! - b.renderOrder! || b.z! - a.z! || turnOf(a.object!) - turnOf(b.object!);

export function keepShapes(): KeptShapes {
  const rows = new Map<Material, Row>();
  const take = <T extends Shape>(material: Material, is: (x: Shape) => x is T, make: () => T): T => {
    let row = rows.get(material);
    if (!row) {
      rows.set(material, (row = { shapes: [], used: 0 }));
      const gone = () => {
        material.removeEventListener("dispose", gone);
        rows.get(material)?.shapes.forEach(letGo);
        rows.delete(material);
      };
      material.addEventListener("dispose", gone);
    }
    let at = row.used;
    while (at < row.shapes.length && !is(row.shapes[at]!)) at++;
    const had = row.shapes[at] as T | undefined;
    const x = had ?? make();
    if (!had) row.shapes.push(x);
    // Those in use stand at the front.
    [row.shapes[at], row.shapes[row.used]] = [row.shapes[row.used]!, x];
    row.used++;
    if (had) {
      x.clear();
      x.position.set(0, 0, 0);
      x.quaternion.identity();
      x.scale.set(1, 1, 1);
      x.renderOrder = 0;
      x.visible = true;
      x.frustumCulled = true;
      x.material = material as never;
      x.userData = { turn: new Object3D().id };
    }
    return x;
  };
  return {
    mesh(geometry, material) {
      const m = take(material, (x): x is Mesh => x instanceof Mesh, () => new Mesh(geometry, material));
      m.geometry = geometry;
      return m;
    },
    line(geometry, material) {
      const l = take(material, (x): x is Line => x instanceof Line, () => new Line(geometry, material));
      l.geometry = geometry;
      return l;
    },
    sprite(material, geometry, count = 1) {
      const s = take(material, (x): x is Sprite => x instanceof Sprite, () => new Sprite(material as never));
      if (geometry) s.geometry = geometry;
      s.count = count;
      return s;
    },
    drawn() {
      for (const row of rows.values()) {
        for (const x of row.shapes.splice(Math.max(1, row.used))) letGo(x);
        row.used = 0;
      }
    },
    dispose() {
      for (const row of rows.values()) row.shapes.forEach(letGo);
      rows.clear();
    },
    get size() {
      let n = 0;
      for (const row of rows.values()) n += row.shapes.length;
      return n;
    },
  };
}
