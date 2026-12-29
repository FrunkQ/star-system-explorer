// Clouds never drawn finer than a pixel (render-mining item 2, ladder rung 7 "Earth's cloud a fine speckle"): a
// world's decks at disc size, drawn once at the size the eye sees (128 pixels across) and once at eight times that,
// averaged down to the same 128. The large drawing resolves every octave of the cover pattern, so its average is
// what each small pixel truly holds; the small drawing must agree with it pixel by pixel, not only on average. Before
// the fix the small drawing sampled octaves finer than its pixels and thresholded them: salt and pepper. Run from
// main.ts after the folds check; the bounds are in tests/ui/deck-folds.e2e.mjs.
import { AmbientLight, DirectionalLight, FloatType, Mesh, MeshBasicMaterial, OrthographicCamera, PerspectiveCamera, RenderTarget, Scene, SphereGeometry } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { makeDeckMaterial } from "../../../packages/renderer/src/gpu-cloud-decks.ts";
import { makeAirShell } from "../../../packages/renderer/src/gpu-air-shell.ts";
import { airLuts, type AirShape } from "../../../packages/renderer/src/air-luts.ts";
import { makeShade } from "../../../packages/renderer/src/gpu-shade.ts";
import { coverFrequency, coverThreshold, type CloudDecks } from "../../../packages/renderer/src/cloud-cover.ts";

/** Earth's weather grid as true-air.ts spaces it (`spacing`): about 2000 cells. */
const EARTH_CELLS = 2000;
const SMALL = 128;
const BIG = SMALL * 8;

export interface DetailOut {
  /** Root mean square of small minus averaged big, 0..1 of full white, over the middle of the disc. */
  rms: number;
  /** Mean of small minus averaged big over the same pixels (the share of cloud kept). */
  bias: number;
  /** Correlation of small with averaged big: how much of the true pattern the small drawing shows (salt and pepper, or a flat grey veil, score low). */
  corr: number;
  /** The small drawing's contrast over the truth's (standard deviations): a grey veil scores low. */
  contrast: number;
  /** The share of the middle of the disc the large drawing covers (the kernel's cover, 0.5). */
  cover: number;
  pixels: number;
  show?: string[];
}

export async function detailCheck(r: WebGPURenderer, webgl: boolean, show: boolean): Promise<DetailOut> {
  const W = 360;
  const H = 180;
  const a = Math.round(coverThreshold(0.5) * 255);
  const pic = new Uint8Array(W * H * 4);
  for (let o = 0; o < pic.length; o += 4) pic.set([255, 255, 255, a], o);
  const decks: CloudDecks = { width: W, height: H, layers: [pic], freq: coverFrequency(Math.sqrt((4 * Math.PI) / EARTH_CELLS)), offsets: [[61, 73, 89]], zonal: new Float32Array(H * 4) };
  const mat = makeDeckMaterial(decks);
  mat.set(decks, null);
  mat.time({ since_a_s: 0, since_b_s: 0, b_share: 0, radius_m: 6.371e6 });
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 3));
  scene.add(new Mesh(new SphereGeometry(1, 256, 128), mat.material));
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  cam.position.set(0.4, 0.9, 2.7);
  cam.lookAt(0, 0, 0);
  const grab = async (S: number) => {
    const rt = new RenderTarget(S, S);
    r.setRenderTarget(rt);
    await r.renderAsync(scene, cam);
    const raw = (await r.readRenderTargetPixelsAsync(rt, 0, 0, S, S)) as Uint8Array;
    r.setRenderTarget(null);
    rt.dispose();
    const px = new Uint8ClampedArray(S * S * 4);
    for (let y = 0; y < S; y++) {
      const src = webgl ? S - 1 - y : y;
      px.set(raw.subarray(src * S * 4, (src + 1) * S * 4), y * S * 4);
    }
    return px;
  };
  const small = await grab(SMALL);
  const big = await grab(BIG);
  const k = BIG / SMALL;
  const avg = new Float64Array(SMALL * SMALL);
  for (let y = 0; y < BIG; y++) for (let x = 0; x < BIG; x++) avg[Math.floor(y / k) * SMALL + Math.floor(x / k)]! += big[(y * BIG + x) * 4]! / 255 / (k * k);
  let n = 0;
  let se = 0;
  let sd = 0;
  let sc = 0;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < SMALL; y++)
    for (let x = 0; x < SMALL; x++) {
      const u = ((x + 0.5) / SMALL) * 2 - 1;
      const v = 1 - ((y + 0.5) / SMALL) * 2;
      if (u * u + v * v > 0.64) continue;
      const d = small[(y * SMALL + x) * 4]! / 255 - avg[y * SMALL + x]!;
      n++;
      se += d * d;
      sd += d;
      sc += avg[y * SMALL + x]!;
      xs.push(small[(y * SMALL + x) * 4]! / 255);
      ys.push(avg[y * SMALL + x]!);
    }
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let cxy = 0;
  let cxx = 0;
  let cyy = 0;
  for (let i = 0; i < n; i++) ((cxy += (xs[i]! - mx) * (ys[i]! - my)), (cxx += (xs[i]! - mx) ** 2), (cyy += (ys[i]! - my) ** 2));
  const out: DetailOut = { rms: Math.sqrt(se / n), bias: sd / n, corr: cxy / Math.sqrt(Math.max(1e-12, cxx * cyy)), contrast: Math.sqrt(cxx / Math.max(1e-12, cyy)), cover: sc / n, pixels: n };
  if (show) {
    const url = (px: Uint8ClampedArray, S: number) => {
      const c = document.createElement("canvas");
      c.width = S;
      c.height = S;
      c.getContext("2d")!.putImageData(new ImageData(px, S, S), 0, 0);
      return c.toDataURL();
    };
    const ref = new Uint8ClampedArray(SMALL * SMALL * 4);
    for (let i = 0; i < SMALL * SMALL; i++) ref.set([avg[i]! * 255, avg[i]! * 255, avg[i]! * 255, 255], i * 4);
    out.show = [url(small, SMALL), url(ref, SMALL)];
  }
  mat.dispose();
  return out;
}

export interface LightOut {
  /** Mean light (0..1) on the night side within the tops' dip (just past the ground's terminator). */
  pastTerminator: number;
  /** Mean light well past it, where no top can see the star. */
  deepNight: number;
  /** The same with the world's radius not given (gpu.ts lays radius 1 then, the clock stopped): beyond the dip too. */
  deepNightNoRadius: number;
  /** FE3e: by day (the star 9° to 17° up), the darkest one in a hundred of the cloudy pixels against the middle one. */
  darkByDay: number;
  /** How many pixels that was read from. */
  dayPixels: number;
  show?: string[];
}

/**
 * Render-mining item 1: a deck whose tops stand 12 km up (base 2 km) on an Earth-sized world, lit from +x and seen
 * from +z, so the ground's terminator is the disc's middle line. Its tops see the star for a dip of about 3.5° past
 * it (cos dip = R / (R + top)); nothing further on may be lit. Also, when shown, the same world as a thin crescent
 * against its star (thin cloud's forward glow).
 */
export async function lightCheck(r: WebGPURenderer, webgl: boolean, show: boolean): Promise<LightOut> {
  const W = 360;
  const H = 180;
  const S = 256;
  const a = Math.round(coverThreshold(0.6) * 255);
  const pic = new Uint8Array(W * H * 4);
  for (let o = 0; o < pic.length; o += 4) pic.set([200, 200, 200, a], o);
  const decks: CloudDecks = {
    width: W, height: H, layers: [pic], freq: coverFrequency(Math.sqrt((4 * Math.PI) / EARTH_CELLS)), offsets: [[61, 73, 89]], zonal: new Float32Array(H * 4),
    heights: [{ base_m: 2000, top_m: 12000 }],
  };
  const mat = makeDeckMaterial(decks);
  mat.set(decks, null);
  mat.time({ since_a_s: 0, since_b_s: 0, b_share: 0, radius_m: 6.371e6 });
  const shade = makeShade();
  shade.set({ rel: [0, 0, 0], radius: 1, toStar: [1, 0, 0] });
  shade.wear(mat.material, undefined, mat.cloud);
  const scene = new Scene();
  const sun = new DirectionalLight(0xffffff, 3);
  sun.position.set(1, 0, 0);
  scene.add(sun);
  scene.add(new Mesh(new SphereGeometry(1, 256, 128), mat.material));
  const grab = async (cam: OrthographicCamera) => {
    const rt = new RenderTarget(S, S);
    r.setRenderTarget(rt);
    await r.renderAsync(scene, cam);
    const raw = (await r.readRenderTargetPixelsAsync(rt, 0, 0, S, S)) as Uint8Array;
    r.setRenderTarget(null);
    rt.dispose();
    const px = new Uint8ClampedArray(S * S * 4);
    for (let y = 0; y < S; y++) {
      const src = webgl ? S - 1 - y : y;
      px.set(raw.subarray(src * S * 4, (src + 1) * S * 4), y * S * 4);
    }
    return px;
  };
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  cam.position.set(0, 0, 3);
  cam.lookAt(0, 0, 0);
  const px = await grab(cam);
  mat.time({ since_a_s: 0, since_b_s: 0, b_share: 0, radius_m: 1 });
  const pxNoRadius = await grab(cam);
  mat.time({ since_a_s: 0, since_b_s: 0, b_share: 0, radius_m: 6.371e6 });
  let ndn = 0;
  let sdn = 0;
  let nb = 0;
  let sb = 0;
  let nd = 0;
  let sdk = 0;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = ((x + 0.5) / S) * 2 - 1;
      const v = 1 - ((y + 0.5) / S) * 2;
      if (Math.abs(v) > 0.5 || u * u + v * v > 0.9) continue;
      const lum = Math.max(px[(y * S + x) * 4]!, px[(y * S + x) * 4 + 1]!, px[(y * S + x) * 4 + 2]!) / 255;
      // On the ball, the place under this pixel has μ = u toward the star (x).
      if (u > -0.05 && u < -0.008) ((nb += 1), (sb += lum));
      if (u < -0.15) ((nd += 1), (sdk += lum));
      if (u < -0.15) ((ndn += 1), (sdn += Math.max(pxNoRadius[(y * S + x) * 4]!, pxNoRadius[(y * S + x) * 4 + 1]!, pxNoRadius[(y * S + x) * 4 + 2]!) / 255));
    }
  // FE3e: by day, no top stands so steep that it is dark: the light on each full pixel of cloud against a flat top's,
  // close in (a cell some 55 pixels wide) on a deck 16 km deep.
  const deep: CloudDecks = { ...decks, heights: [{ base_m: 0, top_m: 16000 }] };
  mat.set(deep, null);
  const HALF = 0.07;
  const AT = 0.22;
  const byDay = new OrthographicCamera(AT - HALF, AT + HALF, HALF, -HALF, 0.1, 10);
  byDay.position.set(0, 0, 3);
  byDay.lookAt(0, 0, 0);
  const pd = await grab(byDay);
  mat.set(decks, null);
  const day: number[] = [];
  for (let o = 0; o < pd.length; o += 4) {
    if (pd[o + 3]! < 190) continue;
    day.push(pd[o]! / pd[o + 3]! / (AT + ((((o / 4) % S) + 0.5) / S * 2 - 1) * HALF));
  }
  day.sort((a, b) => a - b);
  const out: LightOut = { darkByDay: day[Math.floor(day.length * 0.01)]! / day[Math.floor(day.length / 2)]!, dayPixels: day.length, pastTerminator: sb / Math.max(1, nb), deepNight: sdk / Math.max(1, nd), deepNightNoRadius: sdn / Math.max(1, ndn) };
  if (show) {
    const url = (p: Uint8ClampedArray) => {
      const c = document.createElement("canvas");
      c.width = S;
      c.height = S;
      c.getContext("2d")!.putImageData(new ImageData(p, S, S), 0, 0);
      return c.toDataURL();
    };
    // The terminator close up (a quarter of the disc across), and the crescent with the star nearly behind.
    const near = new OrthographicCamera(-0.15, 0.15, 0.15, -0.15, 0.1, 10);
    near.position.set(0, 0, 3);
    near.lookAt(0, 0, 0);
    const back = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    back.position.set(-2.9, 0, 0.75);
    back.lookAt(0, 0, 0);
    out.show = [url(px), url(await grab(near)), url(await grab(back))];
  }
  mat.dispose();
  return out;
}

/**
 * A world far off through a long lens (Earth from the Moon at 272 mm: the PC found black angular shards in its cloud):
 * the deck's shell, 0.2% of a radius above an opaque ground of the same mesh, with the views' own near and far planes
 * (gpu.ts: 1e-3 and 1e4 display units). At this range the depth buffer cannot tell the two shells apart, and where the
 * ground wins, triangle by triangle, the deck shows a hole. Full cover everywhere, so any dark pixel on the disc is one.
 * Returns the share of the disc's pixels that are holes.
 */
export async function farCheck(r: WebGPURenderer, webgl: boolean, show: boolean): Promise<{ holes: number; show?: string }> {
  const W = 360;
  const H = 180;
  const S = 256;
  const pic = new Uint8Array(W * H * 4);
  for (let o = 0; o < pic.length; o += 4) pic.set([230, 230, 230, 0], o);
  const decks: CloudDecks = { width: W, height: H, layers: [pic], freq: coverFrequency(Math.sqrt((4 * Math.PI) / EARTH_CELLS)), offsets: [[61, 73, 89]], zonal: new Float32Array(H * 4) };
  const mat = makeDeckMaterial(decks);
  mat.set(decks, null);
  mat.time({ since_a_s: 0, since_b_s: 0, b_share: 0, radius_m: 6.371e6 });
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 3));
  // Earth 0.05 display units across its radius, sixty radii off (the Moon's distance), the same 64-segment globe.
  const R = 0.05;
  const geo = new SphereGeometry(1, 64, 32);
  const ground = new Mesh(geo, new MeshBasicMaterial({ color: 0x000000 }));
  ground.scale.setScalar(R);
  ground.position.set(0, 0, -60 * R);
  const deck = new Mesh(geo, mat.material);
  deck.scale.setScalar(R * 1.002);
  deck.position.copy(ground.position);
  deck.renderOrder = 0.25;
  scene.add(ground, deck);
  // About 272 mm on a full-frame sensor: a 5° field across the shorter side.
  const cam = new PerspectiveCamera(5, 1, 1e-3, 1e4);
  cam.position.set(0, 0, 0);
  cam.lookAt(0, 0, -1);
  const rt = new RenderTarget(S, S, { depthBuffer: true });
  r.setRenderTarget(rt);
  await r.renderAsync(scene, cam);
  const raw = (await r.readRenderTargetPixelsAsync(rt, 0, 0, S, S)) as Uint8Array;
  r.setRenderTarget(null);
  rt.dispose();
  // The disc's radius on screen: atan(R / distance) over half the field.
  const disc = (Math.atan(1 / 60) / ((2.5 * Math.PI) / 180)) * (S / 2);
  let n = 0;
  let holes = 0;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - S / 2;
      const dy = y + 0.5 - S / 2;
      if (dx * dx + dy * dy > 0.8 * disc * disc) continue;
      n++;
      if (raw[(y * S + x) * 4]! < 60) holes++;
    }
  const out: { holes: number; show?: string } = { holes: holes / Math.max(1, n) };
  if (show) {
    const px = new Uint8ClampedArray(S * S * 4);
    for (let y = 0; y < S; y++) {
      const src = webgl ? S - 1 - y : y;
      px.set(raw.subarray(src * S * 4, (src + 1) * S * 4), y * S * 4);
    }
    const c = document.createElement("canvas");
    c.width = S;
    c.height = S;
    c.getContext("2d")!.putImageData(new ImageData(px, S, S), 0, 0);
    out.show = c.toDataURL();
  }
  mat.dispose();
  return out;
}

export interface AirOut {
  /** What a full deck keeps of its own light seen straight down through the air over it, colour by colour, with its top at the ground and at 8 km. */
  ground: number[];
  high: number[];
  /** The same worked out: e^(-τ × the share of the air above the top). */
  groundWant: number[];
  highWant: number[];
}

/**
 * OB1: a cloud is seen through the air above its own top, not the whole air. A full deck under an even light, the star
 * behind the world (so the air adds no light of its own), looked straight down on from 400 km: the middle pixel over
 * the same deck with no air is what the air above the top lets through.
 */
export async function airCheck(r: WebGPURenderer): Promise<AirOut> {
  const W = 8;
  const H = 4;
  const S = 32;
  const RADIUS_M = 6.371e6;
  const HEIGHT_M = 8500;
  const tau = [0.05, 0.12, 0.4];
  const step_m = 500;
  const above = { step_m, share: Array.from({ length: 170 }, (_, i) => Math.exp((-i * step_m) / HEIGHT_M)) };
  const shape: AirShape = { beta: tau.map((t) => t / (HEIGHT_M / RADIUS_M)) as [number, number, number], scale_height: HEIGHT_M / RADIUS_M, above };
  const pic = new Uint8Array(W * H * 4);
  for (let o = 0; o < pic.length; o += 4) pic.set([230, 230, 230, 0], o);
  const draw = async (top_m: number | null): Promise<number[]> => {
    const decks: CloudDecks = { width: W, height: H, layers: [pic], freq: coverFrequency(Math.sqrt((4 * Math.PI) / EARTH_CELLS)), offsets: [[61, 73, 89]], zonal: new Float32Array(H * 4), heights: [{ base_m: 0, top_m: top_m ?? 0 }] };
    const shell = makeAirShell(shape, airLuts(shape));
    const mat = makeDeckMaterial(decks, top_m === null ? null : { shape, shell });
    mat.set(decks, null);
    mat.time({ since_a_s: 0, since_b_s: 0, b_share: 0, radius_m: RADIUS_M });
    const far = 1 + 400e3 / RADIUS_M;
    const centre: [number, number, number] = [0, 0, -far];
    shell.set(centre, 1, [0, 0, -1], 1);
    const scene = new Scene();
    scene.add(new AmbientLight(0xffffff, 3));
    const deck = new Mesh(new SphereGeometry(1, 512, 256), mat.material);
    deck.position.set(...centre);
    scene.add(deck);
    const cam = new PerspectiveCamera(4, 1, 1e-3, 10);
    const rt = new RenderTarget(S, S, { type: FloatType });
    r.setRenderTarget(rt);
    await r.renderAsync(scene, cam);
    const raw = (await r.readRenderTargetPixelsAsync(rt, S / 2, S / 2, 1, 1)) as Float32Array;
    r.setRenderTarget(null);
    rt.dispose();
    mat.dispose();
    shell.dispose();
    return [raw[0]!, raw[1]!, raw[2]!];
  };
  const bare = await draw(null);
  const over = async (m: number) => (await draw(m)).map((x, i) => x / bare[i]!);
  const want = (m: number) => tau.map((t) => Math.exp(-t * Math.exp(-m / HEIGHT_M)));
  return { ground: await over(0), high: await over(8000), groundWant: want(0), highWant: want(8000) };
}

/**
 * OB1: the light on the tops changes smoothly from pixel to pixel, not in blocks of two by two (the dotted clouds seen
 * at dusk, whose slopes were taken from each block's own differences). Steps between neighbours inside a block against
 * steps across two blocks, over cloud lit from the side and seen close: the same on a smooth slope, near 0 in blocks.
 */
export async function blockCheck(r: WebGPURenderer): Promise<{ inside: number; across: number }> {
  const W = 360;
  const H = 180;
  const S = 256;
  const a = Math.round(coverThreshold(0.8) * 255);
  const pic = new Uint8Array(W * H * 4);
  for (let o = 0; o < pic.length; o += 4) pic.set([200, 200, 200, a], o);
  const decks: CloudDecks = { width: W, height: H, layers: [pic], freq: coverFrequency(Math.sqrt((4 * Math.PI) / EARTH_CELLS)), offsets: [[61, 73, 89]], zonal: new Float32Array(H * 4), heights: [{ base_m: 2000, top_m: 12000 }] };
  const mat = makeDeckMaterial(decks);
  mat.set(decks, null);
  mat.time({ since_a_s: 0, since_b_s: 0, b_share: 0, radius_m: 6.371e6 });
  const shade = makeShade();
  shade.set({ rel: [0, 0, 0], radius: 1, toStar: [0.94, 0, 0.342] });
  shade.wear(mat.material, undefined, mat.cloud);
  const scene = new Scene();
  const sun = new DirectionalLight(0xffffff, 3);
  sun.position.set(0.94, 0, 0.342);
  scene.add(sun, new Mesh(new SphereGeometry(1, 256, 128), mat.material));
  const cam = new OrthographicCamera(-0.2, 0.2, 0.2, -0.2, 0.1, 10);
  cam.position.set(0, 0, 3);
  cam.lookAt(0, 0, 0);
  const rt = new RenderTarget(S, S, { type: FloatType });
  r.setRenderTarget(rt);
  await r.renderAsync(scene, cam);
  const raw = (await r.readRenderTargetPixelsAsync(rt, 0, 0, S, S)) as Float32Array;
  r.setRenderTarget(null);
  rt.dispose();
  mat.dispose();
  let inside = 0;
  let across = 0;
  for (let y = 0; y < S; y++)
    for (let x = 0; x + 1 < S; x++) {
      const d = Math.abs(raw[(y * S + x + 1) * 4]! - raw[(y * S + x) * 4]!);
      if (x % 2) across += d;
      else inside += d;
    }
  const n = (S * S) / 2;
  return { inside: inside / n, across: across / n };
}
