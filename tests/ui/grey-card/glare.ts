// One bright point, a pixel wide, drawn through the finish at one place after another: how much light the whole picture
// shows for each. The glare must not depend on where between a blur's samples the point falls, nor flare at the edge.
import { Color, Mesh, MeshBasicNodeMaterial, OrthographicCamera, PlaneGeometry, Scene, WebGPURenderer } from "three/webgpu";
import { startFinish } from "../../../packages/renderer/src/finish.ts";

const W = 960;
const H = 540;
const toLinear = (b: number) => (b / 255 <= 0.04045 ? b / 255 / 12.92 : ((b / 255 + 0.055) / 1.055) ** 2.4);

export async function glareAt(spots: readonly (readonly [number, number])[]): Promise<number[]> {
  const c = document.createElement("canvas");
  const renderer = new WebGPURenderer({ canvas: c, forceWebGL: true, antialias: false });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  await renderer.init();
  const finish = startFinish(renderer);
  const scene = new Scene();
  scene.background = new Color(0);
  const camera = new OrthographicCamera(0, W, H, 0, -1, 1);
  const material = new MeshBasicNodeMaterial();
  material.color.setRGB(2000, 2000, 2000);
  const point = new Mesh(new PlaneGeometry(1, 1), material);
  scene.add(point);
  const seen = document.createElement("canvas");
  seen.width = W;
  seen.height = H;
  const g = seen.getContext("2d", { willReadFrequently: true })!;
  const out: number[] = [];
  for (const [x, y] of spots) {
    point.position.set(x + 0.5, H - y - 0.5, 0);
    // The blurs are drawn once per animation frame, so the second frame holds this place's own.
    for (let i = 0; i < 2; i++) {
      await new Promise(requestAnimationFrame);
      await new Promise((r) => setTimeout(r, 20));
      finish.render(scene, camera, { exposure: 1, pixel_deg: 50 / H });
    }
    g.drawImage(c, 0, 0);
    const d = g.getImageData(0, 0, W, H).data;
    let sum = 0;
    for (let i = 1; i < d.length; i += 4) sum += toLinear(d[i]!);
    out.push(sum);
  }
  return out;
}
