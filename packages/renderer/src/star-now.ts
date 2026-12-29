// The living star with everything on it (SG1 to SG3): the face (churning cells, lumpy limb on giants, spots, flare
// patches) and the halo round it (the eye's glare, brightened by flares, with mass ejections leaving). Views that
// show a star turning on its own clock call this; star.ts and live-star.ts stay the parts it is made of.
import { thermalColour } from "../../ui-contract/src/index.ts";
import { coronaScaleHeight, drawStar, granulesShow, granulesShown, LUMP_MAX, type Convection, type StarDraw } from "./star.ts";
import { spotsAt, turnAt, flarePlace, type LiveStar } from "./live-star.ts";
import { bigCellContrast, cellsAcross, churningBigCells, churningGranules, finerCells, granuleBlur, limbLumps, LUMP_SCALE_HEIGHTS, narrateLumps } from "./star-churn.ts";
import { addEjections, ejectionsAt, flareBoost, flareWhiteLight, narrateEvents, patchContrast, patchRadiusDeg, shownFlares, type EjectionNow, type ShownFlare } from "./star-events.ts";
import { addProminences, narrateProminences, prominencesAt, type ProminenceNow } from "./star-prominences.ts";
import { drawGlow, flareGlow, glareProfile, haloReachDeg, HALO_STRENGTH, narrateGlow } from "./star-glow.ts";
import { narratePulse, pulseAt, type PulseNow } from "./star-pulse.ts";

export interface StarNowAsk {
  /** Star time, seconds of age. */
  t: number;
  /** Star seconds per screen second (the view's own clock). */
  clock: number;
  /** Star seconds each picture stands for (a picture every tenth of a second: clock / 10). */
  span: number;
  /** Star seconds this one picture stands for in a look ahead that is running (ui-contract fate.ts `standsFor`): its
   * cells, and the limb they lift, are the average of all that time, reduced motion or not. */
  stands_s?: number;
  /** The viewer asked for reduced motion: nothing flashes. */
  calm?: boolean;
  /** A picture that may take seconds to draw (a film taken a picture at a time): as wide as its disc is shown, with the finer stirring in its cells. */
  fine?: boolean;
  light?: StarDraw["light"];
  /** The disc's share of the face's square. */
  disc?: number;
  /** The disc's width on the screen, dots, where the face is drawn larger than it is shown (its sizes go in steps): cells come up by this. */
  seen_px?: number;
  /** Tilt of the pole toward the viewer, degrees (star-view.ts `starView`: the latitude under the eye). */
  lat_deg?: number;
  /**
   * The eye's longitude round the spin axis, degrees (star-view.ts `starView`): the face, its spots, flares,
   * prominences and ejections are drawn as seen from there. Left out, from the frame's zero.
   */
  lon_view_deg?: number;
  /** The drawn disc's angular radius as the camera sees it, degrees (for the glare). */
  disc_deg?: number;
  /** The halo's half-width as an angle, degrees; `haloReachDeg(disc_deg)` unless given. */
  reach_deg?: number;
  /** Flux at the eye over the exposure's (star-glow.ts). */
  exposure?: number;
}

export interface StarNow {
  shown: ShownFlare[];
  ejections: EjectionNow[];
  /** Prominences standing now (SG6), and how many of them show at the limb. */
  prominences: ProminenceNow[];
  limb: number;
  /** The star's light now over its quiet light. */
  boost: number;
  /** Its pulsation now (XO19): light, radius and temperature over its steady self; all 1 for a steady star. A view
   * scales the drawn disc by `radius`. */
  pulse: PulseNow;
  /** The halo's half-width in stellar radii (on the picture's plane: tan of its reach over tan of the disc's radius). */
  reach: number;
  /** Words for the note beside the view. */
  words: string[];
  /** The disc's edge is a plain circle (visible light, no lumps showing), so a view may cut it on the screen. */
  round?: boolean;
}

const profiles = new Map<string, Float64Array>();
/** The glare profile for a disc size, kept in quarter-octave steps of angular radius (it depends on nothing else). */
function profileFor(disc_deg: number, reach_deg: number): Float64Array {
  const step = Math.round(Math.log2(Math.max(1e-4, disc_deg)) * 4);
  const key = `${step}|${reach_deg}`;
  const hit = profiles.get(key);
  if (hit) return hit;
  const p = glareProfile(2 ** (step / 4), 96, reach_deg);
  if (profiles.size > 32) profiles.clear();
  profiles.set(key, p);
  return p;
}

const decode = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/**
 * Draw the star at star time `ask.t` into `face` (the disc) and, given, `halo` (the glow and ejections, a square whose
 * half-width is `reach_deg` of the camera's view, GLOW_REACH_DEG for a star seen small). Returns what it showed, for the view's note and checks.
 */
export function drawStarNow(face: { width: number; data: Uint8ClampedArray }, halo: { width: number; data: Uint8ClampedArray } | null, s: LiveStar, ask: StarNowAsk): StarNow {
  const light = ask.light ?? "visible";
  const disc = ask.disc ?? 0.92;
  const lat = ask.lat_deg ?? 7;
  const lonView = ask.lon_view_deg ?? 0;
  const conv = (s.activity.convection ?? null) as unknown as Convection | null;
  const discPx = face.width * disc;
  const seenPx = Math.min(discPx, ask.seen_px ?? discPx);
  const shown = shownFlares(s, ask.t, ask.clock, ask.calm);
  // Spots drift by latitude (differential rotation); under reduced motion they hold at the star's present.
  const spots = spotsAt(s, ask.calm ? s.age_s : ask.t);
  const xr = Math.max(1, Number(s.moment.xray_w));
  const flares = shown.map(({ flare, index, k }) => {
    const at = flarePlace(s, flare);
    const sp = spots[index % Math.max(1, spots.length)];
    const wl = flareWhiteLight(flare);
    return {
      lat_deg: at?.lat_deg ?? sp?.lat_deg ?? 15,
      lon_deg: at?.lon_deg ?? sp?.lon_deg ?? 0,
      strength: (k * flare.peak_w) / xr,
      ...(wl ? { patch: { radius_deg: patchRadiusDeg(wl.area_m2, s.radius), contrast: patchContrast(wl.t_k, s.teff), k } } : {}),
    };
  });
  // A pulsating star swells, brightens and whitens together on the campaign clock (star-pulse.ts): its colour from
  // its temperature now, its glow from its light now. Held steady under reduced motion or a beat too fast to show.
  const pulse = pulseAt(s.pulse, ask.t, ask.clock, ask.calm);
  const teffNow = s.teff * pulse.teff;
  const showCells = !!conv && light === "visible" && granulesShow(conv.granules_across, seenPx);
  // Under reduced motion the cells hold still at the star's present.
  const cellT = ask.calm ? s.age_s : ask.t;
  const granules = showCells ? churningGranules(s.address, conv!.granules_across, cellT, conv!.granule_lifetime_s) : null;
  const finer = showCells && ask.fine ? finerCells(s.address, conv!.granules_across, conv!.granule_size_m / Math.max(1, conv!.pressure_scale_height_m ?? Number.POSITIVE_INFINITY), seenPx, cellT, conv!.granule_lifetime_s) : null;
  // A picture that stands for many cells' lives shows their average (granuleBlur). Held still for reduced motion they
  // stay sharp, unless the picture is an age of a running look ahead.
  const averaged = (life_s: number) => granuleBlur(life_s, Math.max(ask.stands_s ?? 0, ask.calm ? 0 : ask.span));
  // They come up with the cells that lift them, and even out with them.
  const lumps = limbLumps(conv, s.radius) * (showCells ? granulesShown(conv!.granules_across, seenPx) : 1) * (conv ? averaged(conv.granule_lifetime_s) : 1);
  // The larger cells (the kernel's supergranule scale): drawn where the disc resolves them, each at its own contrast.
  const bigN = Number(conv?.network_cells ?? 0);
  const bigDt = conv && light === "visible" ? bigCellContrast(conv) : 0;
  const bigCells = bigDt > 0 && bigN > 0 && granulesShow(cellsAcross(Math.max(4, bigN)), seenPx) ? { granules: churningBigCells(s.address, bigN, cellT, conv!.supergranule_lifetime_s), dt: bigDt * granulesShown(cellsAcross(Math.max(4, bigN)), seenPx) * averaged(conv!.supergranule_lifetime_s) } : null;
  drawStar(face, { teff_k: teffNow, left: s.left, spots, lon_deg: lonView - turnAt(s, ask.t), lat_deg: lat, light, corona_h: coronaScaleHeight(s.mass, s.radius), flares, granules, granuleContrast: showCells ? granulesShown(conv!.granules_across, seenPx) * averaged(conv!.granule_lifetime_s) : 1, bigCells, finer, lumps, haze: limbLumps(conv, s.radius) / LUMP_SCALE_HEIGHTS }, disc);
  const boost = flareBoost(s, shown) * pulse.light;
  const discDeg = Math.max(1e-4, ask.disc_deg ?? 0.25);
  const reachDeg = ask.reach_deg ?? haloReachDeg(discDeg);
  const rad = Math.PI / 180;
  const reach = Math.tan(reachDeg * rad) / Math.tan(discDeg * rad);
  const ejections = ejectionsAt(s, ask.t, reach, ask.calm, lonView);
  const prominences = prominencesAt(s, ask.t, reach, ask.calm, lonView);
  let limb = 0;
  const words: string[] = [];
  if (halo && light === "visible") {
    const profile = profileFor(discDeg, reachDeg);
    const glare = (ask.exposure ?? 1) * HALO_STRENGTH;
    drawGlow(halo, { teff_k: teffNow, left: s.left, disc_deg: discDeg, exposure: glare, boost: flareGlow(boost), profile, reach_deg: reachDeg });
    const rgb = (thermalColour(teffNow, s.left).match(/[0-9a-f]{2}/gi) ?? ["ff", "ff", "ff"]).map((h) => decode(parseInt(h, 16) / 255)) as [number, number, number];
    addEjections(halo, ejections, reach, rgb, lat);
    limb = addProminences(halo, prominences, s.radius, reach, lat);
    words.push(narrateGlow(profile, glare, reachDeg));
  }
  const lumpWords = light === "visible" && granules ? narrateLumps(lumps, discPx) : "";
  if (lumpWords) words.push(lumpWords);
  words.push(s.reading ? "Its spots, flares and prominences are still being read from the kernel." : narrateEvents(s, shown, light === "visible" ? ejections : [], !!ask.calm));
  const pulseWords = narratePulse(s.pulse, pulse);
  if (pulseWords) words.push(pulseWords);
  const promWords = light === "visible" && halo ? narrateProminences(s, prominences, limb, reach) : "";
  if (promWords) words.push(promWords);
  const round = light === "visible" && !(granules && Math.min(LUMP_MAX, Math.max(0, lumps ?? 0)) * (discPx / 2) >= 0.25);
  return { shown, ejections, prominences, limb, boost, reach, words, round, pulse };
}

/**
 * Face sizes in pixels: drawn at about the size the disc shows, in steps so the texture is not remade at each zoom.
 * 512 for a star seen large (the star gallery's close-up), where a giant's cells are too many to show at 256.
 */
export const FACE_STEPS = [16, 32, 64, 128, 256, 512] as const;
/** And where a picture may take its time (`StarNowAsk.fine`): about 5 s at the widest. */
const FINE_STEPS = [...FACE_STEPS, 1024, 2048] as const;

const faces = new Map<string, { width: number; data: Uint8ClampedArray; version: number; drawn: string; of: LiveStar | null; now: StarNow }>();

/**
 * A star's face for a view's GPU item (gpu.ts `GpuItem.face`), for views that draw many bodies through true-body.ts:
 * one buffer per key, redrawn only when the star, the moment or the size changes, `px` the disc's diameter on screen in device
 * pixels. No halo: the caller draws the glare where it has a camera to measure it by.
 */
export function liveFace(key: string, s: LiveStar, ask: StarNowAsk & { px: number }): { face: { key: string; version: number; width: number; data: Uint8ClampedArray; disc: number; round: boolean }; now: StarNow } {
  const disc = ask.disc ?? 0.92;
  const steps = ask.fine ? FINE_STEPS : FACE_STEPS;
  const width = steps.find((n) => n >= ask.px / disc) ?? steps[steps.length - 1]!;
  const drawn = `${width}|${ask.t}|${ask.light ?? "visible"}|${ask.calm ? 1 : 0}|${ask.fine ? 1 : 0}|${disc}|${ask.lat_deg ?? 7}|${ask.lon_view_deg ?? 0}`;
  let f = faces.get(key);
  if (!f || f.width !== width) {
    if (faces.size > 64) faces.clear();
    f = { width, data: new Uint8ClampedArray(width * width * 4), version: 0, drawn: "", of: null, now: { shown: [], ejections: [], prominences: [], limb: 0, boost: 1, reach: 0, words: [], pulse: { light: 1, radius: 1, teff: 1, phase: 0, held: null } } };
    faces.set(key, f);
  }
  // Another star at the same moment is another picture: the kernel's answer after the bare star stood in for it, or
  // another age of a look ahead, which are all drawn at one moment of its clock.
  if (f.drawn !== drawn || f.of !== s) {
    f.of = s;
    f.now = drawStarNow(f, null, s, ask);
    f.drawn = drawn;
    f.version++;
  }
  return { face: { key: `star:${key}:${ask.light === "xray" ? "x" : "v"}`, version: f.version, width, data: f.data, disc, round: !!f.now.round }, now: f.now };
}
