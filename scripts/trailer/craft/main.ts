// One craft from the packs, alone in sunlight, drawn as True draws it beside a world. Built and run by ../craft.mjs.
import { Color, Mesh, NeutralToneMapping, PerspectiveCamera, Scene, SphereGeometry, Vector3 } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { abs, cameraPosition, dot, float, max, mix, mx_fractal_noise_float, normalize, normalWorld, positionLocal, positionWorld, pow, smoothstep, uniform, vec3 } from "three/tsl";
import { STAR_LIGHT } from "../../../packages/renderer/src/star-light.ts";
import { createSpaceBuilt } from "../../../packages/renderer/src/gpu-space-built.ts";
import { poseOf, type PoseData } from "../../../packages/renderer/src/faces/face-look.ts";
import type { FaceWear } from "../../../packages/renderer/src/faces/face-patch.ts";
import { packDesigns, readLooks, spaceModel, type BuildRecipe, type SkinSpec } from "../../../packages/renderer/src/index.ts";
import { assemblyAt, type Assembly, type CraftDesign } from "../../../packages/renderer/src/assembly.ts";
import { rocketRecipe, type Rocket } from "../../../packages/renderer/src/rockets.ts";
import { openDevice } from "../../../packages/renderer/src/stage/device.ts";
import { stackPalette, type PartsPalette } from "../../../packages/ui-contract/src/index.ts";

type V3 = [number, number, number];
export interface Shot {
  design: string;
  /** Round the craft from its nose, and up, degrees; how far from `at`, metres, or in the craft's own radii below 0. */
  yaw: number;
  pitch: number;
  dist: number;
  at?: V3;
  sun: V3;
  fov: number;
  /** Which way is up in the picture, along the craft's own axes: [1, 0, 0] stands a rocket on its tail. */
  up?: V3;
  /** Its world: which way it lies, and its half width in the sky, degrees. Without one the craft is far from any. */
  world?: { down: V3; half_deg: number };
  /** What stands behind it, #rrggbb (absent: black), and how bright the light from all round is, over the usual. */
  back?: string;
  fill?: number;
  /** Hull wear over the design's own, 0 to 1. */
  wear?: number;
  /** Which of the design's states it is drawn in, counted from 0. Absent: the first. */
  state?: number;
  /** The Running lights slider, 0 to 1; absent: as the design has it. */
  lights?: number;
  /** A face to put on it, and its expression. */
  face?: FaceWear;
  mood?: PoseData;
  look?: [number, number];
  /** How long to go on timing it, ms. */
  time_ms: number;
}
interface Packs {
  parts: { provides: { other: { palette: PartsPalette } } };
  ships: { provides: { other: { ship_styles: Record<string, { skin: SkinSpec }> } & Parameters<typeof readLooks>[0] } };
  stack: unknown[];
  /** The parts of the historic craft, which their pack keeps in files of its own. */
  held: PartsPalette["parts"];
  rockets: Rocket[];
  assemblies: Assembly[];
}
/** A blue, clouded ball where the world is, so a craft is judged against something: a stand-in, not the app's world. */
function standInWorld() {
  const sun = uniform(new Vector3(0, 0, 1));
  const n = normalize(positionLocal);
  const warp = mx_fractal_noise_float(n.mul(3), 3);
  const cloud = smoothstep(-0.05, 0.5, mx_fractal_noise_float(n.mul(vec3(9, 9, 16)).add(warp.mul(2.2)), 6));
  const day = max(dot(n, sun), 0);
  const rim = pow(float(1).sub(abs(dot(normalize(cameraPosition.sub(positionWorld)), normalWorld))), 3);
  const material = new MeshBasicNodeMaterial();
  material.colorNode = mix(vec3(0.012, 0.035, 0.09), vec3(0.62, 0.64, 0.66), cloud).add(vec3(0.1, 0.2, 0.42).mul(rim)).mul(day).mul(STAR_LIGHT / Math.PI);
  const mesh = new Mesh(new SphereGeometry(1, 192, 96), material);
  return {
    mesh,
    at(p: V3, radius: number, to: V3) {
      mesh.position.set(...p);
      mesh.scale.setScalar(radius);
      sun.value.set(...to).normalize();
    },
  };
}

const w = window as unknown as { __open(width: number, height: number, packs: Packs): Promise<string>; __shot(s: Shot): Promise<{ ms: number; radius_m: number }> };
const RAD = Math.PI / 180;

w.__open = async (width, height, packs) => {
  const canvas = document.getElementById("c") as HTMLCanvasElement;
  const d = await openDevice(canvas, { antialias: true });
  if (!d) throw new Error("no picture device");
  d.renderer.setSize(width, height);
  d.renderer.toneMapping = NeutralToneMapping;
  const { palette } = packs.parts.provides.other;
  const all = stackPalette({ ...palette, parts: [...palette.parts, ...packs.held] }, packs.stack);
  const own = packs.ships.provides.other;
  const skin = Object.values(own.ship_styles)[0]!.skin;
  const designs = packDesigns(packs.stack);
  const built = createSpaceBuilt(d.renderer, d.backend);
  const scene = new Scene();
  scene.background = new Color(0);
  scene.add(built.group);
  const stand = standInWorld();
  scene.add(stand.mesh);
  const gl = (d.renderer as unknown as { backend: { gl?: WebGL2RenderingContext; device?: { queue: { onSubmittedWorkDone(): Promise<void> } } } }).backend;
  /** Wait until the card has drawn what it was asked for. */
  const done = async () => (gl.device ? gl.device.queue.onSubmittedWorkDone() : void gl.gl?.readPixels(0, 0, 1, 1, gl.gl.RGBA, gl.gl.UNSIGNED_BYTE, new Uint8Array(4)));

  w.__shot = async (s) => {
    // A rocket as its launch record stacks it, or a station on a day of its building, by their own ids.
    const [kind, id, day] = s.design.split(":");
    const made = kind === "rocket" ? rocketRecipe(packs.rockets.find((r) => r.id === id)!, all).build : kind === "assembly" ? assemblyAt(packs.assemblies.find((a) => a.id === id)!, day ?? "2026-01-01").build : null;
    const design: { build: BuildRecipe; states?: CraftDesign["states"] } | undefined = made ? { build: made } : designs.find((x) => x.id === s.design) ?? designs.find((x) => x.id.endsWith(`.${s.design}`));
    if (!design) throw new Error(`no design ${s.design}: ${designs.map((x) => x.id).join(", ")}`);
    const b = design.build;
    const plain = s.wear === undefined ? b : { ...b, looks: { ...b.looks, livery: { ...b.looks?.livery, wear: s.wear } } };
    const lit = s.lights === undefined ? plain : { ...plain, running_lights: s.lights };
    const build = s.face ? { ...lit, looks: { ...lit.looks, face: s.face } } : lit;
    (scene.background as Color).set(s.back ?? "#000000");
    const state = design.states?.[s.state ?? 0];
    const m = spaceModel(build, all, skin, [readLooks(own)], state && !state.spin ? { state } : null);
    if (!m) throw new Error(`${s.design} has no parts here`);
    const [a, e] = [s.yaw * RAD, s.pitch * RAD];
    const out = new Vector3(Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e));
    // Standing, the turn is round its own axis from its top (z), and the height is up it.
    if (s.up?.[0]) out.set(out.z, out.y, out.x);
    const at = new Vector3(...(s.at ?? m.centre_m)).sub(new Vector3(...m.centre_m));
    const eye = at.addScaledVector(out, s.dist < 0 ? -s.dist * m.radius_m : s.dist);
    const camera = new PerspectiveCamera(s.fov, width / height, 0.5, 3e5);
    camera.up.set(...(s.up ?? [0, 0, 1]));
    camera.lookAt(out.clone().negate());
    camera.updateMatrixWorld();
    const down = new Vector3(...(s.world?.down ?? [0, 0, -1])).normalize().toArray() as V3;
    const far = 1e5;
    if (s.world) stand.at(down.map((v, i) => v * far + [-eye.x, -eye.y, -eye.z][i]!) as V3, far * Math.sin(s.world.half_deg * RAD), s.sun);
    stand.mesh.visible = !!s.world;
    built.set([{ id: JSON.stringify([s.design, s.lights, s.wear, s.face]), model: m, rel: [-eye.x, -eye.y, -eye.z], per_m: 1, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], light: { star: 1, world: [0.11, 0.12, 0.145].map((v) => v * (s.fill ?? 1)) as V3 }, lux: 1e5, sun: s.sun, down, t_s: null, turned_s: 0, ...(s.mood ? { face: { pose: poseOf(s.mood), ...(s.look ? { look: s.look } : {}) } } : {}) }], camera.near, height / (s.fov * RAD), camera, s.world ? { rel: down.map((v, i) => v * far + [-eye.x, -eye.y, -eye.z][i]!) as V3, radius: far * Math.sin(s.world.half_deg * RAD) } : null);
    for (let i = 0; i < 4; i++) await d.renderer.renderAsync(scene, camera);
    await done();
    // Each frame is waited for, and the middling one taken: a card still waking up, or a queue, tells nothing of the shader.
    const times: number[] = [];
    for (const t0 = performance.now(); times.length < 5 || (performance.now() - t0 < s.time_ms && times.length < 1000); ) {
      const t = performance.now();
      await d.renderer.renderAsync(scene, camera);
      await done();
      times.push(performance.now() - t);
    }
    return { ms: times.sort((x, y) => x - y)[times.length >> 1]!, radius_m: m.radius_m };
  };
  return d.backend;
};
