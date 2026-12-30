// One dressed megastructure, alone in sunlight, drawn by the app's own hull (gpu-hull.ts). Built and run by ../hull.mjs.
import { Color, NeutralToneMapping, PerspectiveCamera, Scene, Vector3 } from "three";
import { createHulls, type HullDrawer } from "../../../packages/renderer/src/gpu-hull.ts";
import { readHullTables, wear, type HullDress } from "../../../packages/renderer/src/hull-dress.ts";
import { hullOf, plus, standAt, unit, usualFeatures, cross, type HullShape, type V3 } from "../../../packages/renderer/src/hull-sheets.ts";
import { HullTiles } from "../../../packages/renderer/src/hull-tiles.ts";
import { openDevice } from "../../../packages/renderer/src/stage/device.ts";

export interface Shot {
  shape: HullShape;
  dress: HullDress;
  /** What is looked at: a carved place by its feature's id, or a place on the hull by turn and height (0 to 1); absent, the middle. */
  of?: string | [number, number];
  /** The nth port near there instead, looked at along its own way out. */
  port?: number;
  /** How far from it, metres, or in the hull's own radii below 0; and which way, degrees: up from the hull there (90 is straight above) and round. */
  dist: number;
  pitch: number;
  yaw: number;
  /** Turn the eye from it toward the horizon, degrees. */
  lift?: number;
  sun: V3;
  round_star?: boolean;
  fov?: number;
  exposure?: number;
  time_ms: number;
}
const w = window as unknown as { __open(width: number, height: number, other: Parameters<typeof readHullTables>[0], full?: boolean): Promise<string>; __shot(s: Shot): Promise<{ ms: number; tiles: number; blocks: number; walk_ms: number; alt_m: number }> };
const RAD = Math.PI / 180;

w.__open = async (width, height, other, full) => {
  const canvas = document.getElementById("c") as HTMLCanvasElement;
  const d = await openDevice(canvas, { antialias: true });
  if (!d) throw new Error("no picture device");
  d.renderer.setSize(width, height);
  d.renderer.toneMapping = NeutralToneMapping;
  const { tables, why } = readHullTables(other);
  if (!tables) throw new Error(why.join("; "));
  const hulls: HullDrawer = createHulls(tables, full ? "webgpu" : d.backend);
  const scene = new Scene();
  scene.background = new Color(0);
  scene.add(hulls.group);
  const gl = (d.renderer as unknown as { backend: { gl?: WebGL2RenderingContext; device?: { queue: { onSubmittedWorkDone(): Promise<void> } } } }).backend;
  const done = async () => (gl.device ? gl.device.queue.onSubmittedWorkDone() : void gl.gl?.readPixels(0, 0, 1, 1, gl.gl.RGBA, gl.gl.UNSIGNED_BYTE, new Uint8Array(4)));
  w.__shot = async (s) => {
    const worn = wear(s.dress, tables);
    const features = s.dress.features ?? usualFeatures(s.shape, worn);
    const hull = hullOf(s.shape, worn, features);
    let [at, n, t]: [V3, V3, V3] = [[0, 0, 0], [0, 0, 1], [1, 0, 0]];
    if (typeof s.of === "string") {
      const c = hull.carved[features.findIndex((f) => f.id === s.of)]!;
      n = c.kind === "slot" ? c.mid : c.n;
      at = c.kind === "slot" ? plus(c.c, n, c.lip) : c.c;
      t = c.kind === "slot" ? cross(c.n, n) : unit(cross([0, 0, 1], Math.abs(n[2]) > 0.99 ? [1, 0, 0] : n));
    } else if (s.of) {
      // Up the hull by its first face's sheets.
      const own = hull.sheets.filter((x) => x.part < 0);
      const v = s.of[1] * own.length;
      const st = standAt(own[Math.min(own.length - 1, Math.floor(v))]!, s.of[0], v % 1);
      [at, n, t] = [st.p, st.n, unit(st.t)];
      if (s.port !== undefined) {
        const sheet = own[Math.min(own.length - 1, Math.floor(v))]!;
        const tiles = new HullTiles(hull, worn.seed, worn.districts);
        const many = 2 ** sheet.plot_level;
        const ports = Array.from({ length: 6 }, (_, i) => tiles.ports(tiles.plot(sheet, Math.floor(s.of![0] as number * sheet.round * many) + i, Math.floor((v % 1) * many)))).flat();
        const one = ports.sort((a, b) => b.wide_m - a.wide_m)[s.port % ports.length]!;
        [at, n, t] = [one.at, one.out, one.along];
      }
    }
    const b = cross(n, t);
    const [e, a] = [s.pitch * RAD, s.yaw * RAD];
    const way = plus(plus([n[0] * Math.sin(e), n[1] * Math.sin(e), n[2] * Math.sin(e)], t, Math.cos(e) * Math.cos(a)), b, Math.cos(e) * Math.sin(a));
    const dist = s.dist < 0 ? -s.dist * hull.radius_m : s.dist;
    const eye = plus(at, way, dist);
    // Near the hull, no nearer than a tenth of the height over it.
    const alt = s.shape.type === "ball" ? Math.max(2, Math.hypot(...eye) - s.shape.radius_m) : dist * Math.sin(e);
    const camera = new PerspectiveCamera(s.fov ?? 45, width / height, Math.max(0.2, alt * 0.08), dist + 3 * hull.radius_m);
    camera.up.set(...n);
    const l = (s.lift ?? 0) * RAD;
    const ahead = unit(plus(way, n, -way[0] * n[0] - way[1] * n[1] - way[2] * n[2]));
    if (l) {
      const down = Math.atan2(way[0] * n[0] + way[1] * n[1] + way[2] * n[2], Math.hypot(...plus(way, n, -(way[0] * n[0] + way[1] * n[1] + way[2] * n[2])))) - l;
      const f = plus([-ahead[0] * Math.cos(down), -ahead[1] * Math.cos(down), -ahead[2] * Math.cos(down)], n, -Math.sin(down));
      camera.lookAt(new Vector3(...f));
    } else camera.lookAt(new Vector3(-way[0], -way[1], -way[2]));
    camera.updateMatrixWorld();
    d.renderer.toneMappingExposure = s.exposure ?? 1;
    const px = height / (2 * Math.tan(((s.fov ?? 45) * RAD) / 2));
    hulls.set([{ id: "one", shape: s.shape, dress: s.dress, rel: [-eye[0], -eye[1], -eye[2]], per_m: 1, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], light: { star: 1, world: [0.012, 0.013, 0.016] }, sun: s.sun, round_star: s.round_star, down: [0, 0, -1] }], px, camera, true);
    for (let i = 0; i < 2; i++) d.renderer.render(scene, camera);
    await done();
    const times: number[] = [];
    for (const t0 = performance.now(); s.time_ms > 0 && (times.length < 5 || performance.now() - t0 < s.time_ms); ) {
      const t1 = performance.now();
      d.renderer.render(scene, camera);
      await done();
      times.push(performance.now() - t1);
    }
    return { ms: times.sort((x, y) => x - y)[times.length >> 1] ?? 0, ...hulls.counts, alt_m: alt };
  };
  return d.backend;
};
