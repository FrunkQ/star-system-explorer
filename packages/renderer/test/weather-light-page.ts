// Browser half of tests/ui/weather-light.e2e.mjs: small pictures of the weather's own shaders (gpu-weather.ts,
// gpu-flash.ts), each read back as numbers, light 1 standing for a surface as bright as the day lights it.
import { Euler, FloatType, LatheGeometry, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry, RenderTarget, Scene, Vector2, Vector3, type Object3D } from "three";
import { MeshBasicNodeMaterial, WebGPURenderer, type Node } from "three/webgpu";
import { cos, exp, Fn, float, sin, uniform, uv, vec3, vec4 } from "three/tsl";
import { flashesBetween, type FlashAsk, type PlaceWeather } from "../../ui-contract/src/index.ts";
import { auroraOnGround } from "../src/aurora.ts";
import { makeAurora } from "../src/gpu-aurora.ts";
import { makeAuroraSky } from "../src/gpu-aurora-sky.ts";
import { createAirTables } from "../src/air-tables.ts";
import { createFlash } from "../src/gpu-flash.ts";
import { createWeather, type WeatherFrame } from "../src/gpu-weather.ts";
import { streaming } from "../src/streaming.ts";
import { groundWeather, type CloudDeck, type FallsHere, type FallingAir } from "../src/ground-weather.ts";

const N = 256;
/** The rain's picture: as fine as a 4K film's. */
const BIG = 1024;
const PIXEL = 5e-4;
const R = 6.4e6;
const DAY = Math.PI; // a white surface under it is 1
/** A trace of cloud for rain to fall out of, too little to take any light. */
const OPEN: CloudDeck = { cover: 1e-4, base_m: 5000, top_m: 9000, lift_m: 5000, optical_depth: 1e-3 };
/** How bright air is that nothing shows through. */
const HAZE = 0.4;

export async function run(): Promise<{ backend: string; edge: number[]; lamp: { over: number; under: number; clear: number }; aurora: { under: number; clear: number; litAt: number; darkAt: number; views: { h_km: number; pitch: number; light: number; apart: number }[] }; far: { below: number; horizon: number }; written: number; air: number; strike: { darkest: number; brightest: number; inCloud: number; inRain: number }; rain: { share: number; widest: number }; virga: { side: number; gray: number[]; landed: number; flakes: number } }> {
  const r = new WebGPURenderer({ canvas: document.createElement("canvas"), logarithmicDepthBuffer: true });
  await r.init();
  const out = new RenderTarget(N, N, { type: FloatType });
  const flat = new OrthographicCamera(-1, 1, 1, -1, -1, 1);
  const fine = new RenderTarget(BIG, BIG, { type: FloatType });
  const read = async (what: Object3D[], cam: PerspectiveCamera | OrthographicCamera, ground = 0, to = out) => {
    const s = new Scene();
    s.add(...what);
    r.setClearColor(0xffffff * ground, 1);
    r.setRenderTarget(to);
    r.render(s, cam);
    r.setRenderTarget(null);
    const px = (await r.readRenderTargetPixelsAsync(to, 0, 0, to.width, to.width)) as Float32Array;
    return Array.from({ length: to.width ** 2 }, (_, i) => px[i * 4 + 1]!);
  };
  const page = (c: Node<"vec4">) => {
    const m = new MeshBasicNodeMaterial();
    m.colorNode = c;
    return new Mesh(new PlaneGeometry(2, 2), m);
  };
  const uEyeZ = uniform(0);
  const uHaze = uniform(0); // the air's extinction, per m

  const weather = createWeather(uEyeZ, uniform(new Vector3(0, 0, 1)), createAirTables(), (_d, dist) => ({ light: vec3(float(1).sub(exp(dist.mul(uHaze).negate()))).mul(HAZE), trans: vec3(exp(dist.mul(uHaze).negate())) }));
  const set = (eye_z: number, deck: CloudDeck | null, falls: FallsHere | null, eye_m_s: [number, number, number] = [0, 0, 0], pixel = 1 / N) => {
    uEyeZ.value = eye_z;
    weather.set({ look: "true", weather: deck || falls ? { deck: deck ?? OPEN, falls, wind: [0, 0], ...(falls ? { air: { falls, per_m: [falls.extinction_m, falls.extinction_m, falls.extinction_m], mid_m: 500, foot_m: 0, shafts: null } satisfies FallingAir } : {}) } : null, eye: [0, 0, eye_z], eye_m_s, gravity_m_s2: 9.8, radius_m: R, time_s: 3, pixel, exposure: 1, daylight: [DAY, DAY, DAY], ground_albedo: 0.2 } as unknown as WeatherFrame, uniform(new Vector3(0, 0, 0)).value as never);
  };

  // A thin deck seen from above, level looks round where its far edge meets a sky as bright as the day: from just over the horizon of its underside up to level.
  const thin = { cover: 1, base_m: 2000, top_m: 6000, lift_m: 2000, optical_depth: 0.3 } as CloudDeck;
  set(11000, thin, null);
  const down = uv().y.sub(1).mul(0.052);
  const edge = await read([page(vec4(weather.through(vec3(1, 1, 1), vec3(cos(down), 0, sin(down)) as Node<"vec3">, float(1e7)), 1) as Node<"vec4">)], flat);

  // A lamp's own light from the ground straight up to an eye over and under a thick deck, and with no weather at all.
  const lampAt = async (eye_z: number, deck: CloudDeck | null) => {
    set(eye_z, deck, null);
    return (await read([page(vec4(vec3(weather.straight(vec3(0, 0, -1), float(eye_z))), 1) as Node<"vec4">)], flat))[0]!;
  };
  const thick = { ...thin, optical_depth: 25 };
  const lamp = { over: await lampAt(9000, thick), under: await lampAt(1000, thick), clear: await lampAt(9000, null) };

  // What is left of a wide glow beyond the cloud (the aurora), looked at from the ground, through the thick deck and with none;
  // and how bright that deck's top is where an aurora hangs over it at night, against the same top by the night's own light alone.
  const glowAt = async (deck: CloudDeck | null) => {
    set(100, deck, null);
    return (await read([page(vec4(vec3(weather.lets(vec3(0, 0, 1), float(1e7))), 1) as Node<"vec4">)], flat))[0]!;
  };
  const aurora = { under: await glowAt(thick), clear: await glowAt(null), litAt: 0, darkAt: 0, views: [] as { h_km: number; pitch: number; light: number; apart: number }[] };
  const oval = { colatitude_rad: 0.5, width_rad: 0.05, diffuse: false, radius: 1.015, thickness: 0.002, rgb: [0, 1, 0] as [number, number, number] };
  const topUnder = async (x: number) => {
    // The site is at the middle of the oval, by its magnetic axis half a radian off; no light but the aurora's.
    uEyeZ.value = 16000;
    const axis: [number, number, number] = [Math.sin(0.5), 0, Math.cos(0.5)];
    const sky = { axis, layers: [oval], says: "", lift: 1 };
    const sun = [0, 0, -1] as const;
    weather.set({ look: "true", weather: { deck: thick, falls: null, wind: [0, 0] }, eye: [x, 0, 16000], eye_m_s: [0, 0, 0], gravity_m_s2: 9.8, radius_m: R, time_s: 3, pixel: 1 / N, exposure: 1, daylight: auroraOnGround(sky, sun), aurora: { sky, sun }, ground_albedo: 0.2 } as unknown as WeatherFrame, uniform(new Vector3()).value as never);
    return (await read([page(vec4(weather.through(vec3(0, 0, 0), vec3(0, 0, -1), float(1e7)), 1) as Node<"vec4">)], flat))[0]!;
  };
  [aurora.litAt, aurora.darkAt] = [await topUnder(0), await topUnder(-0.1 * R)];

  // One aurora, drawn two ways: as a world seen from space and as the sky over an eye. Coming down from 300 km through
  // its level they show the same thing, so a picture may pass from one to the other anywhere on the way.
  const ribbons = { ...oval, colatitude_rad: 0.44, width_rad: 0.16, night_shift_rad: 0.1, midnight_bias: 0.5, curtains: { count: 3, share: 0.16, width_rad: 0.0037, contrast: 2.7 } };
  const night: [number, number, number] = [0.35, 0.1, -0.93].map((x) => x / Math.hypot(0.35, 0.1, 0.93)) as [number, number, number];
  const leaned: [number, number, number] = [0, Math.sin(0.58), Math.cos(0.58)];
  const fromSpace = makeAurora();
  const asSky = makeAuroraSky({ lets: () => float(1), farEdge: (d) => d }, 50);
  const shown = { axis: leaned, layers: [ribbons], top: 1.03, says: "", lift: 1 };
  for (const h_km of [300, 120, 96, 63])
    for (const pitch of [-60, -12, 15]) {
      const eyeR = 1 + (h_km * 1e3) / R;
      const look = new PerspectiveCamera(60, 1, 1e-4, 100);
      look.up.set(0, 0, 1);
      const [c, s] = [Math.cos((pitch * Math.PI) / 180), Math.sin((pitch * Math.PI) / 180)];
      look.lookAt(c * 0.77, c * 0.64, s);
      // The site is anywhere on the globe, whose axes stand askew in its frame: the folds are the world's, not the site's.
      const turn = new Matrix4().makeRotationFromEuler(new Euler(0.7, -0.4, 1.9));
      const globe = [0, 1, 2].map((k) => new Vector3().setFromMatrixColumn(turn, k).toArray()) as [[number, number, number], [number, number, number], [number, number, number]];
      const own = globe.map((g) => g[0] * leaned[0] + g[1] * leaned[1] + g[2] * leaned[2]) as [number, number, number];
      fromSpace.set({ ...shown, axis: own }, night, new Matrix4().makeTranslation(0, 0, -eyeR).multiply(turn), [0, 0, -eyeR]);
      asSky.set({ ...shown, globe }, { eye: eyeR, sun: night, tauEye: [0, 0, 0], k: 800, radius_m: R, exposure: 1 });
      const [a, b] = [await read([fromSpace.group], look), await read([asSky.mesh], look)];
      const light = b.reduce((x, y) => x + y, 0) / b.length;
      aurora.views.push({ h_km, pitch, light, apart: a.reduce((x, y, i) => x + Math.abs(y - b[i]!), 0) / b.length });
    }

  // The same thick deck through air, against that air's own light beyond: straight down, and just under its horizon 370 km off.
  const deckThrough = async (down: number) => {
    set(16000, thick, null);
    uHaze.value = 1 / 5e4;
    const seen = (await read([page(vec4(weather.through(vec3(HAZE, HAZE, HAZE), vec3(Math.cos(down), 0, -Math.sin(down)), float(1e7)), 1) as Node<"vec4">)], flat))[0]!;
    uHaze.value = 0;
    return seen;
  };
  const far = { below: await deckThrough(Math.PI / 2), horizon: await deckThrough(0.0577) };

  // How many times a surface's colour is written out in the shader that sees it through the weather: a number nothing else has, counted in the text.
  let written = 0;
  const gl = (r.backend as { gl?: WebGL2RenderingContext }).gl;
  if (gl) {
    const own = gl.shaderSource.bind(gl);
    gl.shaderSource = (shader, text) => ((written = Math.max(written, text.split("1234.5").length - 1)), own(shader, text));
    await read([page(Fn(() => vec4(weather.through(vec3(sin(uv().x.mul(1234.5))), vec3(1, 0, 0), float(1e4)), 1))() as Node<"vec4">)], flat);
    gl.shaderSource = own;
  }

  // A strike before a sky brighter than what it has lit so far: a moment after it begins, most of it is still dark.
  const ask: FlashAsk = { key: "weather-light", rate_m2_s: 1e-9, reach_m: 8000, cloud_m: 2000, widest_m: 6000 };
  const f = flashesBetween(ask, 0, 1e5)[0]!;
  const flash = createFlash();
  const eye = [f.x, f.y - 5000, 1000] as const;
  flash.set(ask, { look: "true", eye, site_z: 0, time_s: f.at_s + 1e-4, lux_per_unit: 1e5, exposure: 1, pixel: 1 / N, colour: [1, 1, 1], calm: false }, uniform(new Vector3()).value as never);
  const cam = new PerspectiveCamera(60, 1, 0.01, 1e5);
  cam.up.set(0, 0, 1);
  cam.lookAt(0, 1, 0);
  const sky = await read([flash.mesh], cam, 1);
  // The same strike a moment later on black, through the weather's own cloud and rain: from inside a thick deck, and through 5 km of rain under one.
  const through = createFlash(weather.straight);
  const strikeIn = async (deck: CloudDeck | null, falls: FallsHere | null) => {
    set(1000, deck, falls);
    through.set(ask, { look: "true", eye, site_z: 0, time_s: f.at_s + 0.05, lux_per_unit: 1e5, exposure: 1, pixel: 1 / N, colour: [1, 1, 1], calm: false }, uniform(new Vector3()).value as never);
    return (await read([through.mesh], cam)).reduce((a, b) => Math.max(a, b), 0);
  };

  // Heavy rain on a ship coming down through it, on black: how much of the picture its streaks light, and the widest any of them is (up the picture: they pass nearly level).
  const rain: FallsHere = { kind: "rain", of: "water", rate_mm_h: 30, width_m: 0.0025, largest_m: 0.007, fall_m_s: 7, count_m3: 500, extinction_m: 1e-3, splash: 3, splash_height_m: 0.03, density_kg_m3: 998, viscosity_pa_s: 1e-3 };
  const bare = await strikeIn(null, null);
  const inCloud = (await strikeIn({ ...thick, base_m: 0, top_m: 6000 }, null)) / bare;
  const inRain = (await strikeIn({ ...thick, base_m: 5000, top_m: 9000 }, rain)) / bare;
  set(500, null, rain, [60, 0, -30], PIXEL);
  cam.fov = (2 * Math.atan((BIG * PIXEL) / 2) * 180) / Math.PI;
  cam.updateProjectionMatrix();
  const drops = await read([weather.group], cam, 0, fine);
  const top = 0.12 * ((DAY * 1.2) / (2 * Math.PI)) * 1.5;
  let [lit, widest] = [0, 0];
  for (let y = 0; y < BIG; y++)
    for (let x = 0, run = 0; x < BIG; x++) {
      run = drops[x * BIG + y]! > top ? run + 1 : 0;
      if (run) lit++;
      widest = Math.max(widest, run);
    }
  // Virga from under a part-covered sky: snow leaves the cloud, melts and is gone half a kilometre over the ground. A white sky beyond, from level up to straight overhead; then what lands on the eye there, and what goes by it up in a shaft.
  const row = (height_m: number, width_m: number, fall_m_s: number, extinction_m: number, flake: number, left: number) => ({ height_m, width_m, fall_m_s, extinction_m, flake, left });
  const way = { base_m: 2600, melts_m: 2000, dries_m: 600, rows: [row(2600, 3e-3, 1.1, 2e-3, 1, 1), row(2000, 1e-3, 4, 2e-4, 0, 0.9), row(600, 1e-4, 0.3, 0, 0, 0)] };
  const falls: FallsHere = { ...rain, kind: "virga", width_m: 3e-3, fall_m_s: 1.1, count_m3: 300, splash: 0, splash_height_m: 0, share: 0.25, way };
  const sky3 = { lat_deg: 0, lon_deg: 0, day: 3, year_days: 365, now: { temperature_k: 300, pressure_bar: 1, wind_m_s: 0, wind_from_deg: 270, gustiness: 0, clouds: [{ kind: "cumulus", of: "water", cover: 0.6, base_m: 2600, top_m: 3600, optical_depth: 12 }], cloud_cover: 0.6, falling: "virga", falling_of: "water", falling_mm_day: 1, visibility_km: 60, flashes_m2_s: 0, in_the_air: [], falls } } as unknown as PlaceWeather;
  const dry = { ...groundWeather(sky3, 0)!, from: [0, 0] as [number, number] };
  const look = (z: number) => {
    uEyeZ.value = z;
    weather.set({ look: "true", weather: dry, eye: [0, 0, z], eye_m_s: [0, 0, 0], gravity_m_s2: 9.8, radius_m: R, time_s: 3, pixel: PIXEL, exposure: 1, daylight: [DAY, DAY, DAY], ground_albedo: 0.2 } as unknown as WeatherFrame, uniform(new Vector3()).value as never);
  };
  look(2);
  const landed = weather.group.children[0]!.visible ? 1 : 0;
  const side = 512;
  const wide = new RenderTarget(side, side, { type: FloatType });
  const [az, el] = [uv().x.sub(0.5).mul(1.6), uv().y.mul(0.8)];
  const gray = await read([page(vec4(weather.through(vec3(0.8, 0.8, 0.8), vec3(cos(el).mul(sin(az)), cos(el).mul(cos(az)), sin(el)) as Node<"vec3">, float(1e7)), 1) as Node<"vec4">)], flat, 0, wide);
  look(2300);
  const flakes = weather.group.children[0]!.visible ? 1 : 0;
  // The glowing air round a craft on its way in, turning before an eye that takes four looks a pixel: nothing in it is
  // brighter than its own light twice over (its two walls), and least of all one pixel along its edge.
  const looks = new RenderTarget(N, N, { type: FloatType, samples: 4 });
  const glow = new Mesh(new LatheGeometry(Array.from({ length: 41 }, (_, i) => new Vector2(Math.sqrt(Math.min(1, (3 * i) / 40)) * 1.3 + i / 80, -0.42 + 11 * (i / 40) ** 2)), 96), streaming(vec3(1, 1, 1), 3.2, 0.5, float(0), (x) => vec4(x, 1), true));
  cam.fov = 50;
  cam.updateProjectionMatrix();
  let air = 0;
  for (let i = 0; i < 60; i++) {
    glow.rotation.set(0.9 + 0.013 * i, 0.021 * i, 0.4);
    glow.position.set(0, 9, -1);
    air = (await read([glow], cam, 0, looks)).reduce((a, b) => Math.max(a, Number.isFinite(b) ? b : 1e9), air);
  }
  const backend = (r.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "webgpu" : "webgl2";
  r.dispose();
  const strip = Array.from({ length: N }, (_, y) => edge[y * N]!);
  return { backend, edge: strip, lamp, aurora, far, written, air, strike: { darkest: sky.reduce((a, b) => Math.min(a, b), 9), brightest: sky.reduce((a, b) => Math.max(a, b), 0), inCloud, inRain }, rain: { share: lit / BIG ** 2, widest }, virga: { side, gray, landed, flakes } };
}
