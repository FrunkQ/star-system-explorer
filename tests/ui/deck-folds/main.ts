// RC3: a rocky world's decks carried round its storms on the GPU (gpu-cloud-decks.ts, through deck-folds.ts
// `foldPlace` as TSL nodes) land where the processor's `carriedFrom` says, on WebGL2 always and WebGPU where the
// browser has it. The deck picture is cloud in alternate 10° bands of longitude, the sphere is seen from above the
// north pole, and a big low at 60° N winds the bands for half a day. Each pixel's cloud, read off the canvas, is held
// against the band the processor carries that pixel's place from. Built and run by tests/ui/deck-folds.e2e.mjs.
import { AmbientLight, Mesh, OrthographicCamera, RenderTarget, Scene, SphereGeometry } from "three";
import { WebGPURenderer } from "three/webgpu";
import { makeDeckMaterial } from "../../../packages/renderer/src/gpu-cloud-decks.ts";
import { carriedFrom } from "../../../packages/renderer/src/deck-folds.ts";
import type { CloudDecks } from "../../../packages/renderer/src/cloud-cover.ts";
import type { FlowTable } from "../../../packages/renderer/src/stirred-carry.ts";
import { airCheck, blockCheck, detailCheck, farCheck, lightCheck, type DetailOut, type LightOut } from "./detail.ts";

type Out = { backend?: string; checked?: number; wrong?: number; still?: number; moved?: number; error?: string; show?: string[]; detail?: DetailOut; light?: LightOut; far?: { holes: number; show?: string } };
const w = window as unknown as { __done?: Out };
const DAY = 86400;
const A = 6.371e6;
const S = 256;

if (location.search.includes("rest")) void import("./rest.ts").then((m) => m.restCheck());
else (async () => {
  const out: Out = {};
  try {
    const canvas = document.getElementById("c") as HTMLCanvasElement;
    const r = new WebGPURenderer({ canvas, forceWebGL: location.search.includes("gl"), antialias: false });
    r.setPixelRatio(1);
    r.setSize(S, S, false);
    await r.init();
    out.backend = (r.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "webgpu" : "webgl2";
    const W = 360;
    const H = 180;
    const band = (lon: number) => Math.floor((((lon + 180) % 360) + 360) % 360 / 10) % 2 === 0;
    const pic = new Uint8Array(W * H * 4);
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        // Column i looks along longitude −180 + 360 (i + 0.5) / W (true-look.ts `equirect`).
        const lon = -180 + (360 * (i + 0.5)) / W;
        const o = (j * W + i) * 4;
        pic.set([255, 255, 255, band(lon) ? 0 : 255], o);
      }
    const flow: FlowTable = {
      day: 100, radius_m: A, turn: 1, renewal_days: 1.2, u_step_deg: 1, u_m_s: Array.from({ length: 181 }, (_, k) => 6 * Math.cos(((k - 90) * Math.PI) / 180)), layer_rise: 0.3,
      storms: [{ lat_deg: 60, lon_deg: 20, size_km: 3000, aspect: 0, strength: 30, sense: 1, born: 99, ends: 102, day_ref: 100, drift_deg_d: 3, drift_lat_deg_d: 0.5, rises_and_falls: true }],
    };
    const decks: CloudDecks = { width: W, height: H, layers: [pic], freq: 1, offsets: [[50, 50, 50]], zonal: new Float32Array(H * 4), flow, at_s: 0 };
    for (let j = 0; j < H; j++) decks.zonal[j * 4] = 6 * Math.cos(((-90 + (180 * (j + 0.5)) / H) * Math.PI) / 180);
    const mat = makeDeckMaterial(decks);
    mat.set(decks, null);
    const scene = new Scene();
    scene.add(new AmbientLight(0xffffff, 3));
    const ball = new Mesh(new SphereGeometry(1, 256, 128), mat.material);
    scene.add(ball);
    const cam = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    cam.position.set(0, 0, 3);
    cam.up.set(0, 1, 0);
    cam.lookAt(0, 0, 0);
    const rt = new RenderTarget(S, S);
    const shot = async (since: number) => {
      mat.time({ since_a_s: since, since_b_s: 0, b_share: 0, radius_m: A });
      r.setRenderTarget(rt);
      await r.renderAsync(scene, cam);
      const raw = (await r.readRenderTargetPixelsAsync(rt, 0, 0, S, S)) as Uint8Array;
      r.setRenderTarget(null);
      // Rows top down, as a canvas holds them (WebGL reads back bottom up).
      const px = new Uint8ClampedArray(S * S * 4);
      for (let y = 0; y < S; y++) px.set(raw.subarray((out.backend === "webgl2" ? S - 1 - y : y) * S * 4, ((out.backend === "webgl2" ? S - 1 - y : y) + 1) * S * 4), y * S * 4);
      const c2 = document.createElement("canvas");
      c2.width = S;
      c2.height = S;
      c2.getContext("2d")!.putImageData(new ImageData(px, S, S), 0, 0);
      return { px, url: c2.toDataURL() };
    };
    const still = await shot(0);
    const half = await shot(0.5 * DAY);
    if (location.search.includes("show")) out.show = [still.url, half.url];
    let checked = 0;
    let wrong = 0;
    let moved = 0;
    let stillWrong = 0;
    for (let y = 4; y < S; y += 3)
      for (let x = 4; x < S; x += 3) {
        // The canvas pixel's place on the sphere: x east of the view, y up, the pole toward the eye.
        const u = ((x + 0.5) / S) * 2 - 1;
        const v = 1 - ((y + 0.5) / S) * 2;
        const rr = u * u + v * v;
        if (rr > 0.8) continue;
        const lat = (Math.asin(Math.sqrt(1 - rr)) * 180) / Math.PI;
        const lon = (Math.atan2(v, u) * 180) / Math.PI;
        // Only places clear of a band's edge by a pixel's reach, both now and carried.
        const [cla, clo] = carriedFrom(flow, lat, lon, 0.5 * DAY);
        const edge = (l: number) => Math.abs((((l + 180) % 10) + 10) % 10 - 5) > 4.2;
        if (edge(clo) || edge(lon) || cla < 30) continue;
        const cloudOf = (d: Uint8ClampedArray) => d[(y * S + x) * 4]! > 128;
        checked++;
        if (cloudOf(half.px) !== band(clo)) wrong++;
        if (cloudOf(still.px) !== band(lon)) stillWrong++;
        if (band(clo) !== band(lon)) moved++;
      }
    Object.assign(out, { checked, wrong, still: stillWrong, moved });
    out.detail = await detailCheck(r, out.backend === "webgl2", location.search.includes("show"));
    out.light = await lightCheck(r, out.backend === "webgl2", location.search.includes("show"));
    out.air = await airCheck(r);
    out.blocks = await blockCheck(r);
    out.far = await farCheck(r, out.backend === "webgl2", location.search.includes("show"));
  } catch (e) {
    out.error = String((e as Error).stack ?? e);
  }
  w.__done = out;
})();
