// The recipe runtime for one globe (R1): picks the tier (probe), plans the
// recipe, draws it, measures every frame, lets the governor walk the degrade
// order, and reports what it did so the view can show the quality badge.
// Presentation only: nothing here reaches the kernel or the state hash.
import { constant, cubeDirection, inSlices, perf, pictureTime, whileSo, type Globe, type Grade, type Tier, type ZoneMap } from "../../ui-contract/src/index.ts";
import { iceAges, iceAgeWords, layersFor, narrateFrame, pickAt, recolour, type LayerSpec, type TimeLapse } from "./timelapse.ts";
import { narrateWeather, weatherAt, withWeather, type WeatherMap } from "./weather.ts";
import { withFace } from "./globe-face.ts";
import { wearing, zoneColoursSteps } from "./globe-zones.ts";
import { flowFace, type AirFlow } from "./true-air.ts";
import type { TrueTexture } from "./true-look.ts";
import { badge, FrameTimes, Governor, sureOf, type Badge } from "./governor.ts";
import { DEFAULT_BUDGET_MS, estimateMs, maxLevel, pickRecipe, plan, TIER_ORDER, withGrid, type PassSpec, type Plan, type RecipeDoc } from "./recipe.ts";
import { drawCanvas } from "./canvas.ts";
import { lightDir, narrate, prepare, relief as reliefOf, type Prepared } from "./surface.ts";
import { air as airOf, type Air, type AirFacts } from "./atmosphere.ts";
import { place, type Placement, type ProbeResult } from "./probe.ts";
import { deviceCaps, deviceSpeed, heat, quality, speedListeners, speedNow } from "./device.ts";
import { REST_FRAMES, type RestState } from "./still.ts";
import { createStage, type Stage, type StageFrame, type StageScene } from "./stage/stage.ts";
import type { StageCamera } from "./stage/project.ts";
import { globeScene, underWorn, type GlobeLook } from "./globe-scene.ts";
import type { TrueBody } from "./true-body.ts";

export { cardNow, cardTold, deviceReadout, measureAgain, quality, setQuality, tellCard, threadsMeasured } from "./device.ts";

/**
 * One relief rule (world-pictures design WP4, accepted by Alex 1 Dec 2026): every True picture of a world draws its
 * slopes at their true size, so the panel globe, the Body globe, a player's orbit view and a postcard agree with the
 * system view. The relief knob runs from 1x (0) to 20x (1); raised relief is a named lens choice, never the default.
 */
export const TRUE_RELIEF = 0;
import { auroraSeen, exposeAurora, type AuroraDraw, type AuroraExposure, type AuroraPlan } from "./aurora.ts";
import { STAR_LIGHT } from "./star-light.ts";
import { luxOfStar } from "./lights.ts";

/** The Sun's light at 1 au, W/m² (Kopp and Lean 2011), when a world's own is not handed in. */

/** The air in render units for the canvas painter (canvas.ts): coefficients and scale height per globe radius, its top. */
export interface AirRender {
  beta: [number, number, number];
  /** What the gas absorbs, per globe radius (the air's `absorb_m` × radius), when read: it colours a thick air. */
  absorb?: [number, number, number];
  scale_height: number;
  top: number;
}

/** The air in render units (globe radius 1): coefficients × radius (scattering and, when read, the gas's absorption), scale height ÷ radius, shell to 10 scale heights. */
export function airRender(a: { air: Air; radius_m: number }, thickness = 1): AirRender {
  const k = Math.max(1, thickness);
  const H = (a.air.scale_height_m / a.radius_m) * k;
  const absorb = a.air.absorb_m?.some((x) => x > 0) ? (a.air.absorb_m.map((x) => (x * a.radius_m) / k) as [number, number, number]) : null;
  return { beta: a.air.rayleigh_m.map((b) => (b * a.radius_m) / k) as [number, number, number], ...(absorb ? { absorb } : {}), scale_height: H, top: 1 + 10 * H };
}

export interface GlobeRunOptions {
  registry: readonly RecipeDoc[];
  library: readonly PassSpec[];
  recipe: string;
  /** "auto" lets the probe choose; a tier forces it (and the badge says so). */
  tier: Tier | "auto";
  knobs: Record<string, number>;
  /** Frame budget in ms; absent: the recipe's, else the tier default. */
  budget_ms?: number;
  governor: boolean;
  /** Turn slowly (a presentation drift, labelled as such): frames run continuously, so the governor has a steady signal. */
  spin: boolean;
  size_px: number;
  label: string;
  /** The world's air facts (absent or null: no air, and the atmosphere pass draws nothing). */
  air?: AirFacts | null;
  /** The world's aurora (aurora.ts `planAurora` from read_field), its radius, and its star's light there (W/m² and the
   * star's temperature, aurora.ts `starFluxAt`): the shells are exposed against it as the eye weighs it. `exposure`:
   * the view's Exposure choice (Long or Eye), over the recipe's. */
  aurora?: { plan: AuroraPlan; radius_m: number; star?: { flux_w_m2: number; t_k: number }; exposure?: AuroraExposure } | null;
  /** The camera's brightness over its own exposure (ui-contract camera.ts `exposureScale`): 1 in auto at no
   * compensation. Presentation only. */
  exposure_scale?: number;
  /** The camera's contrast and filter (grade.ts), on the GPU. */
  grade?: Grade | null;
  /** A small body's lump (small-body.ts `smallBodyShape`, RW16a): the GPU tiers draw the globe as it. */
  shape?: { key: string; at: (d: [number, number, number]) => number } | null;
  /** Wireframe (WF2): the globe in the viewer's look with its coasts and contours (globe-scene.ts); the canvas tier keeps
   * its relief picture. Null or absent: the recipe's picture. */
  wire?: GlobeLook["wire"];
  /** The HUD's Grid (one render engine design 19.2): true lays the graticule over the globe in every style, false takes
   * the recipe's own away; null or absent leaves the recipe as it is. Presentation only. */
  grid?: boolean | null;
}

export interface GlobeStatus {
  tier: Tier;
  backend: "webgpu" | "webgl2" | "canvas2d" | "none";
  recipe: string;
  level: number;
  max: number;
  plan: Plan;
  badge: Badge;
  ewma_ms: number;
  budget_ms: number;
  estimate_ms: number;
  frames: number;
  narration: string;
  /** Why the tier is what it is. */
  tier_note: string;
  /** The view's turn now (spinning moves it). */
  lon: number;
  lat: number;
  /** The air in words (where it came from and what it does), or why there is none. */
  air_note: string;
  /** The aurora in words (what glows where, the exposure), or why none is drawn. */
  aurora_note: string;
  /** The last frame's own drawing time, ms (the rest of a frame interval is the page and the browser). */
  work_ms: number;
  /** Sharpen at rest (VP5): moving, waiting to rest, sharpening, or sharp; and frames averaged so far. */
  rest: RestState;
  rest_frames: number;
  /** The globe's radius as a share of half the drawn square (the camera frames the air, rings and aurora too), for a
   * scale bar: metres per pixel = radius / (size_px / 2 × this). */
  radius_share: number;
}

export interface GlobeRun {
  setGlobe(globe: Globe): void;
  /** Time lapse (the kernel's surface_frames, read): null returns to the present-day surface. */
  setTimeLapse(tl: TimeLapse | null): void;
  /** Which layer colours the globe in a time lapse (an id from layers()). */
  setLayer(id: string): void;
  /** The time shown, Myr from the world's formation (the frames' clock). */
  setTime(t_myr: number): void;
  /** The layers this time lapse can show: id, label, legend, limits, and whether its fields are present or pending. */
  layers(): { id: string; label: string; legend: LayerSpec["legend"]; limits: string; available: boolean; pending: string[] }[];
  /** Keyframe times and dated events, for the scrubber's marks; the ice ages' window (they fall within a few million years of today) for a strip of their own. */
  frames(): { times: number[]; events: { t_myr: number; kind: string; label: string; lon?: number; lat?: number; why?: string[] }[]; iceAges: { from_myr: number; to_myr: number; words: string[] } | null };
  /** What lies under a point on the globe at the time shown: field values, the nearest event and the kernel's why lines. */
  pick(lon_deg: number, lat_deg: number): ReturnType<typeof pickAt> | null;
  /** Today's weather over the globe (the kernel's weather op, read): null takes it off. A time lapse shows its own past instead. */
  setWeather(w: WeatherMap | null): void;
  /** The climate zones laid over the land (the survey's `climate.zones`): null takes them off. Shown over the weather; a time lapse or a face shows instead. */
  setZones(z: ZoneMap | null): void;
  /**
   * The world's True face (true-air.ts `readTrueFace`) worn in place of the tiles' colours, for a world with no
   * ground to show (a giant's cloud decks), carried by its winds `dt_s` after it was read when a flow comes with it.
   * Null goes back to the tiles. A time lapse shows its own past instead; the face replaces the weather layer.
   */
  setFace(f: { tex: TrueTexture; flow?: AirFlow; radius_m?: number; dt_s?: number } | null): void;
  /** The weather at a point: the cell's layers and rain, and a storm over it (radius sizes the storms). */
  weatherAt(lon_deg: number, lat_deg: number, radius_km: number): ReturnType<typeof weatherAt>;
  setView(lon: number, lat: number): void;
  /**
   * The surface this runtime already worked out for a globe and colouring, re-tilted to the relief asked for, or null
   * when it holds none that matches (KR1: a photograph reuses it instead of working the same world out twice).
   * Read only: never change it.
   */
  preparedFor(globe: Globe, colour: string, exaggeration: number): Prepared | null;
  /**
   * The world as the shared True store has it (true-body.ts `TrueBody` without its pole): True draws that look, the
   * same as the system view and the card's globe. Null: True is worn from the tiles this runtime prepared.
   */
  setTrueLook(look: Omit<TrueBody, "pole"> | null): void;
  /**
   * Hold drawing (KR1): while held the live globe draws nothing and does not sharpen, so a photograph taken off
   * screen has the device to itself; released, it draws again from where it was.
   */
  hold(on: boolean): void;
  update(o: Partial<GlobeRunOptions>): void;
  /** Recent frame times in ms, newest last (for tests and the badge). */
  frameTimes(): readonly number[];
  dispose(): void;
}

/**
 * Mount a world's globe on the one world stage (world stage step C): this runtime is the globe level (its recipe,
 * tier and governor, time lapse, weather, face and narration); the stage draws it (the world layer on the GPU tiers,
 * the canvas tier's painter otherwise), sharpens it at rest and sizes it.
 */
export function mountGlobe(host: HTMLElement, opts: GlobeRunOptions, onStatus: (s: GlobeStatus) => void): GlobeRun {
  let o = { ...opts };
  let globe: Globe | null = null;
  let prepared: Prepared | null = null;
  let preparedKey = "";
  let lapse: TimeLapse | null = null;
  let lapseLayer = "land";
  let lapseT = 0;
  let wx: WeatherMap | null = null;
  let zones: ZoneMap | null = null;
  let face: { tex: TrueTexture; flow?: AirFlow; radius_m?: number; dt_s?: number } | null = null;
  let faceN = 0;
  let shown: Prepared | null = null;
  let shownKey = "";
  let lon = 0;
  let lat = 20;
  let stage: Stage | null = null;
  let stored: Omit<TrueBody, "pole"> | null = null;
  let kind: "gpu" | "canvas" | "text" | null = null;
  let gpuFailed = false;
  const scratch: { c?: HTMLCanvasElement; img?: ImageData } = {};
  let gov: Governor | null = null;
  let govKey = "";
  let tierNote = "";
  const frameTimes = new FrameTimes();
  let frames = 0;
  let spinFrom: { t: number; lon: number } | null = null;
  const times: number[] = [];
  let disposed = false;
  let held = false;
  let lastSig = "";
  let lastEmit = -1e9;
  let airPhys: { air: Air; radius_m: number } | null = null;
  const setAir = (f: AirFacts | null | undefined) => {
    const a = f ? airOf(f) : null;
    airPhys = a && f ? { air: a, radius_m: f.radius_m } : null;
  };
  setAir(opts.air);
  let airFactsNow: AirFacts | null | undefined = opts.air;
  const airNote = () => {
    if (!airPhys || !airFactsNow) return "No air drawn: the kernel has no surface pressure and gas mix for this world.";
    const a = airPhys.air;
    const f = airFactsNow;
    const mix = Object.entries(f.composition).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([g, x]) => `${g} ${Math.round(x * 100)}%`).join(", ");
    const th = Number(current()?.plan.passes.find((x) => x.pass === "atmosphere")?.params.thickness ?? 1);
    return `Air from the kernel: ${(f.pressure_pa / 100).toFixed(0)} hPa at ${Math.round(f.temperature_k)} K, ${mix}; scale height ${(a.scale_height_m / 1000).toFixed(1)} km; blue light's path straight up scatters ${Math.round((1 - Math.exp(-a.zenith_depth[2])) * 100)}% (Rayleigh, single scattering).${a.unknown_gases.length ? ` Left out (no data): ${a.unknown_gases.join(", ")}.` : ""}${th > 1 ? ` Drawn ${th}× thicker than true.` : ""}`;
  };
  const auroraNote = (pass: Record<string, unknown> | undefined, d: ReturnType<typeof exposeAurora>) => {
    if (!o.aurora) return "No aurora drawn: the kernel has not read this world's field.";
    if (!pass) return `${o.aurora.plan.note} Drawn in True on the GPU only.`;
    const cav = o.aurora.plan.caveats.length ? ` Not yet: ${o.aurora.plan.caveats.join("; ")}.` : "";
    return `${o.aurora.plan.note}${d ? ` ${d.says}` : ""}${o.aurora.star ? "" : d && pass.exposure === "eye" ? " The star's light here is taken as the Sun's at Earth." : ""}${cav}`;
  };
  let lastStatus: GlobeStatus | null = null;

  const recipe = (tier: Tier) => pickRecipe(o.registry, o.recipe, tier);
  const ratio = () => Math.min(2, typeof devicePixelRatio === "number" ? devicePixelRatio : 1);
  const full = () => Math.round(o.size_px * ratio());

  let startTier: Tier = "canvas";
  // The person's own Quality: slow frames are met with a smaller picture, never with a plainer tier (true-run.ts).
  let chosen = false;
  async function chooseTier() {
    const want = o.tier;
    chosen = false;
    // What the device can draw on: read once a page (probe-gpu.ts), never by building a renderer to find out.
    const caps = !gpuFailed && (want === "auto" || want === "gpu-basic" || want === "gpu-high" || want === "gpu-ultra") ? await deviceCaps().catch(() => null) : null;
    const gpuKind = caps?.backend ?? null;
    const hasGpu = !!gpuKind;
    if (want === "auto") {
      // Placed by measured speed (VP4), not by which graphics layer the device has: a fast WebGL2 device can earn High.
      const doc = o.registry.find((r) => r.id === o.recipe) ?? recipe(hasGpu ? "gpu-basic" : "canvas")?.doc;
      if (!doc) {
        startTier = "text";
        tierNote = "No recipe to draw with.";
        return;
      }
      const speed = caps && hasGpu ? await deviceSpeed({ ...caps, backend: gpuKind }) : null;
      const placed: Placement = place({ caps: { backend: gpuKind, compute: gpuKind === "webgpu" && !!caps?.compute }, probe: speed, pixels: full() * full(), recipe: doc, library: o.library, choice: quality(), heat_ceiling: heat.ceiling });
      startTier = placed.tier;
      chosen = placed.by === "choice";
      tierNote = placed.note;
    } else if ((want === "gpu-basic" || want === "gpu-high" || want === "gpu-ultra") && !hasGpu) {
      startTier = "canvas";
      tierNote = "GPU tier asked for, but this device has neither WebGPU nor WebGL2: drawn on a 2D canvas instead.";
    } else {
      startTier = want;
      tierNote = `Drawn on ${want} as set, not by this device's own choice.`;
    }
  }
  const replace = () => (ready = chooseTier().then(() => ((gov = null), kick())));
  // When the background probe returns, place this view again by the measured speed.
  const onSpeed = () => {
    if (!disposed && o.tier === "auto") replace();
  };
  speedListeners.add(onSpeed);

  function current(): { doc: RecipeDoc; stood_in?: string; plan: Plan; budget: number } | null {
    const r = recipe(startTier);
    if (!r) return null;
    const key = `${r.doc.id}|${startTier}|${chosen}|${o.size_px}|${JSON.stringify(o.knobs)}|${o.budget_ms}`;
    const budget = o.budget_ms ?? r.doc.budget_ms?.[startTier] ?? DEFAULT_BUDGET_MS[startTier];
    if (!gov || govKey !== key) {
      const keep = gov && govKey.split("|")[0] === r.doc.id && govKey.split("|")[1] === startTier ? gov.level : 0;
      gov = new Governor(maxLevel(r.doc, startTier, chosen), { budget_ms: budget, sure: sureOf(startTier) }, Math.min(keep, maxLevel(r.doc, startTier, chosen)));
      govKey = key;
    }
    const level = o.governor ? gov.level : 0;
    return { ...r, plan: withGrid(plan(r.doc, o.library, startTier, level, o.knobs, chosen), o.grid), budget };
  }

  /**
   * The zones' colours over the land, or null while they are worked out between the page's frames: the plain globe
   * shows meanwhile, and the page is never held (9 s in one go on an emulated phone, 1 Jan 2027). Kept for the world
   * and its colouring, so another relief wears the same ones.
   */
  let zoned: { zones: ZoneMap; globe: Globe; colour?: string; colours: (Uint8ClampedArray | null)[] | null } | null = null;
  function zoneColours(p: Prepared, z: ZoneMap): (Uint8ClampedArray | null)[] | null {
    if (zoned && zoned.zones === z && zoned.globe === p.globe && zoned.colour === p.colour) return zoned.colours;
    // Zones read again for the same world: the last ones stay on until the new ones are ready.
    const last = zoned && zoned.globe === p.globe && zoned.colour === p.colour ? zoned.colours : null;
    const mine: NonNullable<typeof zoned> = (zoned = { zones: z, globe: p.globe, colour: p.colour, colours: last });
    const wanted = () => !disposed && zoned === mine;
    void inSlices(whileSo(zoneColoursSteps(p.faces, z, cubeDirection), wanted)).then((c) => {
      if (!c || !wanted()) return;
      mine.colours = c;
      shown = null;
      kick();
    });
    return last;
  }

  /** The surface to show now: the prepared tiles, recoloured by a time lapse, a face or the weather. */
  function surfaceNow(pl: Plan): Prepared | null {
    if (!globe) return null;
    const relief = pl.passes.find((x) => x.pass === "relief-globe")?.params ?? {};
    const pkey = `${String(relief.colour ?? "survey")}|${String(relief.exaggeration ?? 12)}`;
    if (!prepared || preparedKey !== pkey || prepared.globe !== globe) {
      const colour = String(relief.colour ?? "survey");
      const exaggeration = Number(relief.exaggeration ?? 12);
      // A recipe that only changes the relief re-tilts the normals of the surface already worked out (KR1): the
      // colours stay, and a slow device is not held for seconds working the whole world out again.
      prepared = prepared && prepared.globe === globe && prepared.colour === colour ? reliefOf(prepared, exaggeration) : prepare(globe, colour, exaggeration);
      preparedKey = pkey;
    }
    // A time lapse recolours the same samples (every tier draws from them); recoloured once per layer and time.
    if (lapse) {
      const k = `${preparedKey}|${lapseLayer}|${lapseT}`;
      if (!shown || shownKey !== k || shown.globe !== globe) ((shown = recolour(prepared, lapse, lapseLayer, lapseT, cubeDirection)), (shownKey = k));
    } else if (face) {
      const k = `${preparedKey}|face|${faceN}|${face.dt_s ?? 0}`;
      if (!shown || shownKey !== k || shown.globe !== globe) {
        const f = face;
        const tex = f.flow && f.dt_s && f.radius_m && f.radius_m > 0 ? flowFace(f.tex, f.flow, { radius_m: f.radius_m, dt_s: f.dt_s }) : f.tex;
        ((shown = withFace(prepared, tex, cubeDirection)), (shownKey = k));
      }
    } else if (zones) {
      const k = `${preparedKey}|zones`;
      const colours = zoneColours(prepared, zones);
      if (!colours) ((shown = prepared), (shownKey = ""));
      else if (!shown || shownKey !== k || shown.globe !== globe) ((shown = wearing(prepared, colours)), (shownKey = k));
    } else if (wx) {
      const k = `${preparedKey}|weather|${wx.day}`;
      if (!shown || shownKey !== k || shown.globe !== globe) ((shown = withWeather(prepared, wx, cubeDirection)), (shownKey = k));
    } else shown = prepared;
    return shown;
  }

  /** Half the width the last GPU frame's camera took in, in globe radii (the scale bar's share). */
  let halfWidth = 1;
  // What the last frame drew, for the 2D painter and the status.
  let drawn: { pl: Plan; surface: Prepared; airNow: AirRender | null; auNow: AuroraDraw | null; auPass: Record<string, unknown> | undefined } | null = null;

  function look(pl: Plan) {
    const surface = surfaceNow(pl);
    if (!surface) return null;
    const atm = pl.passes.find((x) => x.pass === "atmosphere")?.params;
    const airNow = atm && airPhys ? airRender(airPhys, Number(atm.thickness ?? 1)) : null;
    const auPass = pl.passes.find((x) => x.pass === "aurora")?.params;
    const auNow = auPass && o.aurora ? exposeAurora(o.aurora.plan, o.aurora.radius_m, auroraSeen(o.aurora.exposure ?? auPass.exposure), Number(atm?.sun ?? STAR_LIGHT), luxOfStar(o.aurora.star), Number(auPass.lift_target ?? 0.6)) : null;
    return { pl, surface, airNow, auNow, auPass };
  }

  /** The stage asks for this frame's scene: the plan (its still passes at rest, where the recipe has them). */
  function frame(f: StageFrame): { scene: StageScene; camera: StageCamera } | null {
    const cur = current();
    if (!cur || !globe) return null;
    if (o.spin) {
      spinFrom ??= { t: f.now, lon };
      lon = (((spinFrom.lon + ((f.now - spinFrom.t) / 1000) * 12) % 360) + 360) % 360;
    }
    const pl = f.atRest && f.backend !== "canvas2d" && cur.doc.tiers.includes("still") ? withGrid(plan(cur.doc, o.library, "still", 0, o.knobs), o.grid) : cur.plan;
    const l = look(pl);
    if (!l) return null;
    drawn = l;
    const sc = globeScene({ shown: l.surface, plan: pl, lon, lat, air: airPhys, aurora: l.auNow, shape: o.shape ?? null, stored: lapse || wx || face ? underWorn(stored) : stored, wire: o.wire ?? null, exposure_scale: o.exposure_scale ?? 1, grade: o.grade ?? null });
    halfWidth = (sc.camera.ortho?.width ?? 2) / 2;
    return sc;
  }

  function paint2d(g: CanvasRenderingContext2D, f: StageFrame) {
    if (!drawn) return;
    drawCanvas(g.canvas, drawn.surface, f.atRest ? { ...drawn.pl, render_scale: 1 } : drawn.pl, lon, lat, f.width, scratch, drawn.airNow, o.shape ?? null);
  }

  /** After each frame on screen: the governor learns its time, and the view hears what was drawn. */
  function ondrawn(f: StageFrame, work: number) {
    if (f.atRest) return;
    const now = f.now;
    const cur = current();
    if (!cur) return;
    const pl = cur.plan;
    frames++;
    // The performance readout (PF1), when it is on: the globe's own drawing time, by tier, and each pass's share of
    // it (VP4; estimated from the passes' declared costs until per-pass GPU timing lands).
    perf.record("render.globe", work, { detail: pl.tier });
    if (perf.enabled) for (const x of passShares(pl, o.library, full() * full(), speedNow())) perf.record("render.pass", work * x.share, { detail: `${x.pass} (${pl.tier}, estimated share)` });
    // Held, frames come at the pace of the steps (a film being captured), which says nothing of the frame itself.
    const ms = frameTimes.took(now, work, !!o.spin && !pictureTime.held());
    times.push(ms);
    if (times.length > 240) times.shift();
    let moved = false;
    if (o.governor && gov) {
      const pixels = full() * full();
      const est = estimateMs(pl, o.library, pixels);
      const r = est > 0 && Number.isFinite(gov.ewma) ? gov.ewma / est : null;
      const move = gov.sample(ms, (lv) => (r === null ? null : estimateMs(plan(cur.doc, o.library, startTier, lv, o.knobs, chosen), o.library, pixels) * r));
      if (move) moved = true;
      // Three steps down inside a minute: a hot device. Lower the ceiling for the visit and place again.
      if (move === "down" && o.tier === "auto" && heat.down(now, startTier)) replace();
    }
    emit(now, work);
    if (moved) kick();
  }

  function emit(now: number, work: number) {
    const c2 = current();
    if (!c2) return;
    // Tell the view at most four times a second while frames run on (a status redraws the page around the globe,
    // which on a slow phone costs as much as the globe), and at once when anything but the turn changed.
    const backend = c2.plan.tier === "gpu-basic" || c2.plan.tier === "gpu-high" || c2.plan.tier === "gpu-ultra" ? (stage?.backend === "webgpu" || stage?.backend === "webgl2" ? stage.backend : "none") : c2.plan.tier === "canvas" ? "canvas2d" : "none";
    const sig = `${c2.doc.id}|${c2.plan.tier}|${c2.plan.level}|${backend}`;
    if (o.spin && sig === lastSig && now - lastEmit < 250) return;
    lastSig = sig;
    lastEmit = now;
    const relief = c2.plan.passes.find((x) => x.pass === "relief-globe")?.params ?? {};
    const narr = c2.plan.passes.find((x) => x.kind === "text");
    const L = lightDir(Number(relief.sun_azimuth_deg ?? 315), Number(relief.sun_elevation_deg ?? 40));
    const narration = lapse ? narrateFrame(lapse, lapseLayer, lapseT, o.label) : prepared ? `${narrate(prepared, o.label, lon, lat, String(narr?.params.detail ?? "full"), L)}${wx ? ` ${narrateWeather(wx, "")}` : ""}` : "";
    const auPass = c2.plan.passes.find((x) => x.pass === "aurora")?.params;
    onStatus((lastStatus = {
      tier: c2.plan.tier,
      backend,
      recipe: c2.doc.id,
      level: c2.plan.level,
      max: gov?.max ?? 0,
      plan: c2.plan,
      badge: badge({ reductions: c2.plan.reductions, ewma_ms: gov?.ewma ?? NaN, budget_ms: c2.budget, lift: c2.doc.lift, stood_in: c2.stood_in, at_floor: !!gov && c2.plan.level >= gov.max }),
      ewma_ms: gov?.ewma ?? NaN,
      budget_ms: c2.budget,
      estimate_ms: estimateMs(c2.plan, o.library, full() * full()),
      frames,
      narration,
      tier_note: tierNote,
      lon,
      lat,
      work_ms: work,
      air_note: airNote(),
      rest: lastStatus?.rest ?? "moving",
      rest_frames: lastStatus?.rest_frames ?? 0,
      aurora_note: auroraNote(auPass, drawn?.auNow ?? null),
      // The 2D painter fills its square with the globe; the GPU frames whatever stands out round it.
      radius_share: backend === "canvas2d" || !(halfWidth > 0) ? 1 : 1 / halfWidth,
    }));
  }

  /** The stage for the tier: the GPU's or the canvas's, made again when the tier changes between them. */
  function ensureStage(want: "gpu" | "canvas" | "text") {
    if (kind === want && (want === "text" || stage)) return;
    stage?.dispose();
    stage = null;
    host.querySelectorAll("canvas[data-surface]").forEach((c) => c.remove());
    kind = want;
    if (want === "text") return;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.dataset.surface = want;
    host.appendChild(canvas);
    const st = createStage({
      host,
      ...(want === "gpu" ? { canvas } : { canvas2d: canvas }),
      backend: want === "gpu" ? "auto" : "canvas2d",
      fallback: "none",
      clear: true,
      restLayer: true,
      get rest() {
        // Wireframe is drawn sharp at full size every frame: nothing to sharpen at rest.
        return o.spin || o.wire ? 0 : REST_FRAMES[current()?.plan.tier ?? "canvas"];
      },
      size: () => ({ width: o.size_px, height: o.size_px }),
      // The GPU tiers draw at the plan's share of the pixels and are enlarged; the canvas painter scales itself.
      pixelRatio: () => (want === "gpu" ? Math.max(16 / Math.max(1, o.size_px), ratio() * (current()?.plan.render_scale ?? 1)) : ratio()),
      animate: () => o.spin,
      frame,
      paint2d,
      ondrawn,
      onnogpu: () => {
        // The device turned the GPU down after all: place again without it.
        gpuFailed = true;
        kind = null;
        replace();
      },
      onstatus: (s) => {
        if (lastStatus && (lastStatus.rest !== s.rest || lastStatus.rest_frames !== s.rest_frames)) onStatus((lastStatus = { ...lastStatus, rest: s.rest, rest_frames: s.rest_frames }));
      },
    });
    if (held) st.hold(true);
    stage = st;
  }

  function kick() {
    if (disposed) return;
    const cur = current();
    if (!cur || !globe) return;
    const t = cur.plan.tier;
    ensureStage(t === "gpu-basic" || t === "gpu-high" || t === "gpu-ultra" ? "gpu" : t === "canvas" ? "canvas" : "text");
    if (kind === "text") emit(performance.now(), 0);
    stage?.invalidate();
  }

  let ready = chooseTier().then(kick);

  return {
    hold(on) {
      if (held === on) return;
      held = on;
      stage?.hold(on);
    },
    preparedFor(g, colour, exaggeration) {
      return prepared && prepared.globe === g && prepared.colour === colour ? reliefOf(prepared, exaggeration) : null;
    },
    setGlobe(g) {
      globe = g;
      void ready.then(kick);
    },
    setTrueLook(l) {
      stored = l;
      kick();
    },
    setTimeLapse(tl) {
      lapse = tl;
      shown = null;
      if (tl) lapseT = tl.frames[tl.frames.length - 1]!.t_myr;
      kick();
    },
    setLayer(id) {
      lapseLayer = id;
      kick();
    },
    setTime(t) {
      lapseT = t;
      kick();
    },
    layers() {
      return lapse ? layersFor(lapse).map((l) => ({ id: l.spec.id, label: l.spec.label, legend: l.spec.legend, limits: l.spec.limits, available: l.available, pending: l.pending })) : [];
    },
    frames() {
      if (!lapse) return { times: [], events: [], iceAges: null };
      const ll = (d: readonly number[]) => ({ lon: (Math.atan2(d[1]!, d[0]!) * 180) / Math.PI, lat: (Math.asin(Math.max(-1, Math.min(1, d[2]!))) * 180) / Math.PI });
      const ia = iceAges(lapse);
      const tl = lapse;
      return {
        times: lapse.frames.map((f) => f.t_myr),
        events: lapse.events.map((e) => ({ t_myr: e.t_myr, kind: e.kind, label: e.text, ...(e.dir ? ll(e.dir) : {}), ...(e.why?.length ? { why: e.why } : {}) })),
        iceAges: ia ? { from_myr: ia.from_myr, to_myr: ia.to_myr, words: ia.events.map((e) => iceAgeWords(tl, e)) } : null,
      };
    },
    pick(lo, la) {
      if (!lapse) return null;
      const a = (lo * Math.PI) / 180;
      const b = (la * Math.PI) / 180;
      return pickAt(lapse, [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)], lapseT);
    },
    setWeather(w) {
      wx = w;
      shown = null;
      kick();
    },
    setZones(z) {
      if (z === zones) return;
      zones = z;
      shown = null;
      kick();
    },
    setFace(f) {
      if (f?.tex !== face?.tex) faceN++;
      face = f;
      shown = null;
      kick();
    },
    weatherAt(lo, la, radius_km) {
      if (!wx) return null;
      const a = (lo * Math.PI) / 180;
      const b = (la * Math.PI) / 180;
      return weatherAt(wx, [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)], radius_km);
    },
    setView(lo, la) {
      lon = lo;
      lat = la;
      spinFrom = null;
      kick();
    },
    update(n) {
      const retier = (n.tier !== undefined && n.tier !== o.tier) || (n.recipe !== undefined && n.recipe !== o.recipe);
      o = { ...o, ...n };
      if ("air" in n) (setAir(n.air), (airFactsNow = n.air));
      if (!o.spin) spinFrom = null;
      if (retier) replace();
      else kick();
    },
    frameTimes: () => times,
    dispose() {
      disposed = true;
      speedListeners.delete(onSpeed);
      stage?.dispose();
      host.querySelectorAll("canvas[data-surface]").forEach((c) => c.remove());
    },
  };
}


/** Each pass's share of a frame, from its declared cost (scaled by the probe's factors when measured). */
export function passShares(pl: Plan, library: readonly PassSpec[], pixels: number, speed: Pick<ProbeResult, "factors"> | null): { pass: string; share: number }[] {
  const each = pl.passes.map((p) => ({ pass: p.pass, ms: estimateMs({ ...pl, passes: [p] }, library, pixels, {}, speed?.factors ?? null) }));
  const total = each.reduce((a, x) => a + x.ms, 0);
  return total > 0 ? each.filter((x) => x.ms > 0).map((x) => ({ pass: x.pass, share: x.ms / total })) : [];
}
