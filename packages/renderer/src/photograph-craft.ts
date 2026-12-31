// One craft on its own, drawn off screen as True draws it beside a world, on a clear canvas: a postcard of a flight lays
// it over the picture of the route (postcards/route-picture.ts). Presentation only.
import { NeutralToneMapping, PerspectiveCamera, Scene, Vector3 } from "three";
import { createSpaceBuilt } from "./gpu-space-built.ts";
import type { SpaceModel } from "./space-built.ts";
import { openDevice } from "./stage/device.ts";

type V3 = [number, number, number];

export interface CraftPhotoAsk {
  model: SpaceModel;
  /** Pixels across and down. */
  width: number;
  height: number;
  /** Where the eye is from the craft, along the craft's own axes, and which way is up in the picture. */
  from: V3;
  up: V3;
  /** Which way its star is, right, up and towards the eye in the picture. */
  sun: V3;
  fov_deg?: number;
  /** Room left round it, times its own reach: long booms go past what its hull reaches. */
  room?: number;
}

const FULL_SUN_LUX = 1e5;

/** The craft on a clear canvas, or null where the device draws no pictures. */
export async function photographCraft(o: CraftPhotoAsk): Promise<HTMLCanvasElement | null> {
  const canvas = document.createElement("canvas");
  const d = await openDevice(canvas, { alpha: true, antialias: true });
  if (!d) return null;
  const built = createSpaceBuilt(d.renderer, d.backend);
  try {
    d.renderer.setSize(o.width, o.height, false);
    d.renderer.setClearColor(0, 0);
    d.renderer.toneMapping = NeutralToneMapping;
    const fov = o.fov_deg ?? 24;
    const m = o.model;
    const out = new Vector3(...o.from).normalize();
    const far = (m.radius_m * (o.room ?? 1)) / Math.sin((fov * Math.PI) / 360);
    const eye = out.clone().multiplyScalar(far);
    const camera = new PerspectiveCamera(fov, o.width / o.height, Math.max(0.02, far * 0.05), far * 4);
    camera.up.set(...o.up);
    camera.lookAt(out.clone().negate());
    camera.updateMatrixWorld();
    const sun = new Vector3(...o.sun).applyQuaternion(camera.quaternion).normalize().toArray() as V3;
    const down = new Vector3(...o.up).negate().normalize().toArray() as V3;
    const scene = new Scene();
    scene.add(built.group);
    built.set([{ id: "craft", model: m, rel: [-eye.x, -eye.y, -eye.z], per_m: 1, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], light: { star: 1, world: [0.09, 0.1, 0.12] }, lux: FULL_SUN_LUX, sun, down, t_s: null, turned_s: 0 }], camera.near, o.height / ((fov * Math.PI) / 180), camera, null);
    // The first frames build its shaders and its surroundings; the last is the picture.
    for (let i = 0; i < 4; i++) await d.renderer.renderAsync(scene, camera);
    const kept = document.createElement("canvas");
    kept.width = o.width;
    kept.height = o.height;
    kept.getContext("2d")!.drawImage(canvas, 0, 0, o.width, o.height);
    return kept;
  } finally {
    built.dispose();
    d.renderer.dispose();
  }
}
