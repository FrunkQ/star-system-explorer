// Air in True at system scale (audit items R1 to R3 and R6, 24 Nov 2026): a world's clouds and haze from the kernel's
// `weather` op, laid over its True surface, and a giant's face made of nothing but its cloud decks. Nothing is
// invented here. The decks (which condensate, how much cover, what optical depth), the bands between the jets, the
// storms and the polar cyclones are all the weather block's, cell by cell; each layer's colour is its condensate's on
// the master data sheet, read by the caller; a haze's colour is the one the weather op sends. This file only stacks
// the layers by the adding method (Bohren 1987), as weather.ts does on the Body globe.
import { readStains, stainFacts, stainNote } from "./stain-look.ts";
import CLOUD_ROWS from "./cloud-rows.json" with { type: "json" };
import { constant, say, sheetUnitFactor, SURFACE_MATERIALS } from "../../ui-contract/src/index.ts";
import type { Json, SurfaceTile } from "../../ui-contract/src/index.ts";
import type { TrueTexture } from "./true-look.ts";
import { groundRowsOf, readGroundOptics, withGround } from "./ground-optics.ts";
import { liquidOf, withLiquid } from "./liquid-optics.ts";
import { grown, type LivingReader } from "./living-look.ts";
import { airShapeOf, TOP_H, type AirShape } from "./air-luts.ts";
import { airFactsOf, airFromOptics, airRequest, KERNEL_GASES, type Air, type AirFacts } from "./atmosphere.ts";
import { readGiantDetail } from "./giant-detail.ts";
import { detailGiantOff, mixedFaceOff, trueSurfaceOff } from "./giant-detail-runner.ts";
import type { CarryTable, FlowTable } from "./stirred-carry.ts";
import { flowRows } from "./deck-folds.ts";
import { coverFrequency, coverOffsets, coverThreshold, type CloudDecks } from "./cloud-cover.ts";
import type { MixingProfile } from "./mixed-face.ts";
import { noneWaited } from "./stand-aside.ts";
import { DIFFUSIVITY, addAbsorbing, addLayers, albedoOfColour, CLOUD_G, HAZE_G, liveSystems, slabReflectance, stormAt, type WeatherCell, type WeatherMap, type WeatherSystem, type WeatherTile } from "./weather.ts";
export { albedoOfColour };

/** Linear RGB, 0..1. */
export type Rgb = [number, number, number];

/**
 * A cloud deck's colour by the condensate the weather op names ("ammonia ice", "water"), in linear RGB, or null when
 * the sheet holds none. The caller reads it from the sheet (`sheetColours`), so no colour is typed here.
 */
export type ColourOf = (condensate: string) => Rgb | null;

/** What a world's air looks like from afar, with what it could not colour. */
export interface AirLook {
  tex: TrueTexture;
  /** Plain words for the HUD note: decks drawn white because the sheet has no colour for them, and so on. */
  said: string[];
  /** The wind the picture is carried by (VP-A1), pixel for pixel; left out when the cells carry no wind. */
  flow?: AirFlow;
  /** True for a world with no ground, whose face is its cloud decks alone (a giant: `trueGiant`). */
  decks?: boolean;
  /** A world with ground: the ground alone (true-look.ts `trueSurface`'s own picture, with its faces), under its air. */
  ground?: TrueTexture;
  /**
   * A world with ground: its clouds and haze alone (VP-A4), in the same layout. RGB is their own reflected light,
   * premultiplied and sRGB-encoded as every TrueTexture is; alpha is their reflectance, so 1 - alpha reaches the
   * ground. `tex` is the two laid together.
   */
  clouds?: TrueTexture;
  /** With `clouds`: the kernel's date the weather is for, seconds. */
  sky_at_s?: number;
  /** The world's air in its own radius, from the kernel's optics (VP-A3), for the rim and terminator. */
  air?: AirShape;
  /**
   * A giant's stirred still (WS5), on its way: the face carried back along the kernel's winds, built on a GPU of its
   * own and kept in memory. The view shows `tex` until it comes, then this; null where it could not be built.
   */
  stirred?: Promise<TrueTexture | null>;
  /**
   * A giant's quick stirred picture (the folds, JB6), on its way ahead of `stirred`: the view shows it when it comes,
   * unless `stirred` has come first. Absent where only one stirred picture is made.
   */
  stirredSoon?: Promise<TrueTexture | null>;
  /** The kernel's date the face is for, seconds (the campaign's now when read); absent when the kernel gave none. */
  at_s?: number;
}

/**
 * The wind at the visible deck, from the weather op's cells, at the face's pixels (the same Gaussian blend as the
 * colours). Eastward and northward, m/s, row 0 at the south as the face's rows are.
 */
export interface AirFlow {
  width: number;
  height: number;
  east: Float32Array;
  north: Float32Array;
  /** Each row's mean eastward wind (the zonal jets), m/s. */
  rowEast: Float64Array;
  /** The storms alive when the face was made, where they stood (`flowFace` carries each as one piece). */
  storms?: FlowStorm[];
}

const toLin = (c: number) => {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
};
const toByte = (x: number) => {
  const v = Math.max(0, Math.min(1, x));
  return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
};

/** Per cell: each layer's reflectance (cover times its slab's) and colour, then the haze's, flattened for speed. */
export interface Stack {
  n: number;
  dirs: Float32Array;
  /** n × (layers + 1) × 4: reflectance, then r, g, b; the last slot is the haze. */
  vals: Float32Array;
  slots: number;
  /** Condensates with no colour on the sheet, drawn as white scatterers. */
  white: string[];
  /** n × 2: the wind of the highest deck that shows (east, north), m/s. */
  wind: Float32Array;
  /** Whether any cell has a wind. */
  windy: boolean;
  /** n × 3: the haze's absorption optical depth per channel, its depth times (1 - its colour) summed over aerosols. */
  absorb: Float32Array;
  /**
   * Every cell carries the kernel's colour from above (`seen_rgb`, P2): one slot holds it, over nothing, with no tint
   * or haze added here (the kernel's column already holds the deep air, the gas and the hazes).
   */
  seen?: boolean;
  /** n × (slots − 1): each deck's cloud cover, the share of the cell under it (absent for `seen`). */
  cover?: Float32Array;
}

/**
 * What a giant's deep air sends back from below its decks when its gases are not known: conservative Rayleigh
 * scatterers over thick deeper decks return all the light that reaches it. With its gases, `deepAirOf` (TA4).
 */
export const DEEP_AIR: Rgb = [1, 1, 1];

/**
 * Reflectance of a semi-infinite layer of scatterers whose single-scattering albedo is w, two-stream with isotropic
 * scattering (Bohren 1987): R = (1 - sqrt(1 - w)) / (1 + sqrt(1 - w)).
 */
export function deepReflectance(w: number): number {
  const s = Math.sqrt(Math.max(0, 1 - Math.min(1, w)));
  return (1 - s) / (1 + s);
}

/** Wavelengths sampled across each channel (red, green, blue), nm: the deep air's colour is each channel's mean reflectance over them. */
export const CHANNEL_NM: readonly (readonly number[])[] = [
  [600, 620, 640, 660, 680, 700],
  [500, 520, 540, 560, 580, 600],
  [420, 440, 460, 480, 500],
];

/**
 * A giant's deep air (TA4): a clear gas, deep beyond seeing, that scatters by Rayleigh (cross-section per molecule
 * from the kernel's air optics) and absorbs by its gases' bands (absorption per molecule of air, the mole fraction
 * times each gas's cross-section, from the kernel's light through gas). Each wavelength's single-scattering albedo
 * is scattering over scattering plus absorption, its reflectance the semi-infinite two-stream one, and each channel
 * the mean over its wavelengths. Methane eating the red is what makes Uranus cyan and Neptune blue (Karkoschka 1994).
 */
export function deepAirOf(rayleigh_m2: readonly number[], absorb_m2: readonly number[]): Rgb {
  let i = 0;
  const out = CHANNEL_NM.map((band) => {
    let sum = 0;
    for (let j = 0; j < band.length; j++, i++) {
      const s = rayleigh_m2[i] ?? 0;
      const a = absorb_m2[i] ?? 0;
      sum += deepReflectance(s + a > 0 ? s / (s + a) : 1);
    }
    return sum / band.length;
  });
  return [out[0]!, out[1]!, out[2]!];
}

/**
 * The chromophore's optical depth comes at 1 µm (Sromovsky et al. 2017); its particles of a few tenths of a µm
 * dim green light more, by an Ångström exponent of about 1.5: (1 µm / 550 nm)^1.5. A stand-in until the data sheet
 * carries the chromophore's optics and TA2's particle block can size it (docs/fudges.md).
 */
const CHROMOPHORE_VISIBLE = (1000 / 550) ** 1.5;

export function stackOf(cells: readonly WeatherCell[], colourOf: ColourOf): Stack {
  if (cells.length && cells.every((c) => c.seen_rgb && c.seen_rgb.length >= 3)) return seenStack(cells);
  const slots = Math.max(1, ...cells.map((c) => c.layers.length)) + 1;
  const vals = new Float32Array(cells.length * slots * 4);
  const dirs = new Float32Array(cells.length * 3);
  const wind = new Float32Array(cells.length * 2);
  const absorb = new Float32Array(cells.length * 3);
  const cover = new Float32Array(cells.length * (slots - 1));
  let windy = false;
  const white = new Set<string>();
  const kept = new Map<string, Rgb | null>();
  const colour = (name: string): Rgb | null => {
    if (!kept.has(name)) kept.set(name, colourOf(name));
    return kept.get(name)!;
  };
  cells.forEach((c, i) => {
    const a = (c.lon_deg * Math.PI) / 180;
    const b = (c.lat_deg * Math.PI) / 180;
    dirs.set([Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)], i * 3);
    c.layers.forEach((l, k) => {
      const o = (i * slots + k) * 4;
      const r = l.cloud_cover > 0 && l.optical_depth > 0 ? Math.min(1, l.cloud_cover) * slabReflectance(l.optical_depth, CLOUD_G) : 0;
      // A condensate the sheet cannot colour scatters all colours alike, as big droplets do (weather.ts).
      const rgb = l.condensate ? colour(l.condensate) : null;
      if (r > 0.01 && l.condensate && !rgb) white.add(l.condensate);
      vals.set([r, ...(rgb ?? [1, 1, 1])], o);
      if (r > 0) cover[i * (slots - 1) + k] = Math.min(1, l.cloud_cover);
    });
    // The wind seen is the highest deck's that shows (the layers are bottom up), else the top layer's.
    const seen = [...c.layers].reverse().find((l) => l.cloud_cover > 0.05 && l.optical_depth > 0.1) ?? c.layers[c.layers.length - 1];
    const w = seen?.wind_m_s ?? [0, 0];
    wind[i * 2] = w[0] ?? 0;
    wind[i * 2 + 1] = w[1] ?? 0;
    if (w[0] || w[1]) windy = true;
    // Haze: all aerosols as one slab of their summed depth, tinted by the depth-weighted colour (as weather.ts).
    let tau = 0;
    const rgb = [0, 0, 0];
    for (const x of c.aerosols ?? []) {
      const t = Math.max(0, x.optical_depth) * (x.kind === "chromophore" ? CHROMOPHORE_VISIBLE : 1);
      tau += t;
      for (let ch = 0; ch < 3; ch++) {
        rgb[ch]! += t * (x.colour[ch] ?? 1);
        // An aerosol's colour is how a thick layer of it looks; the share of light one particle absorbs is read
        // back from that through the semi-infinite two-stream reflectance (albedoOfColour), so a red chromophore
        // or an orange haze takes the blue out of the light below it.
        absorb[i * 3 + ch]! += t * (1 - albedoOfColour(x.colour[ch] ?? 1));
      }
    }
    const o = (i * slots + slots - 1) * 4;
    vals.set([slabReflectance(tau, HAZE_G), ...(tau > 0 ? rgb.map((v) => v / tau) : [1, 1, 1])], o);
  });
  return { n: cells.length, dirs, vals, slots, white: [...white].sort(), wind, windy, absorb, cover };
}

/**
 * PQ4: a world's haze for the air's shell (air-luts.ts), from the weather op's cells: the mean over the cells of the
 * summed aerosol depth (a chromophore's carried to the visible as in the faces), and each colour's single-scattering
 * albedo read back from the depth-weighted colour (`albedoOfColour`). Undefined with no haze. A layer with a height of
 * its own (`at_bar`, a pack's living layer) is left to the picture, which holds its patches: spread through the air as
 * its mean, a thick one hid every patch behind one flat colour.
 */
export function hazeOf(tiles: readonly WeatherTile[]): AirShape["haze"] {
  const cells = tiles.flatMap((t) => t.cells);
  let tau = 0;
  const rgb = [0, 0, 0];
  for (const c of cells)
    for (const x of c.aerosols ?? []) {
      if (x.at_bar !== undefined) continue;
      const t = Math.max(0, x.optical_depth) * (x.kind === "chromophore" ? CHROMOPHORE_VISIBLE : 1);
      tau += t;
      for (let ch = 0; ch < 3; ch++) rgb[ch]! += t * (x.colour[ch] ?? 1);
    }
  if (!cells.length || !(tau > 0)) return undefined;
  const albedo = rgb.map((v) => albedoOfColour(v / tau)) as [number, number, number];
  return { tau: tau / cells.length, albedo, g: HAZE_G };
}

/**
 * The share of a world's gas that is seen in front of its picture (AD1): all of it over bare ground; over a layer that
 * hangs at a height, what lies above the layer and as much of the rest as shows through it. The mean over the cells, as
 * the rim has one air for the whole world. Without it eight bars of blue air were drawn in front of a layer at a
 * fiftieth of a bar.
 *
 * HZ1: with the gas's own thinning (`air`: its `above`, or its scale height alone), air under cloud decks that close over every cell is left out too:
 * no line of sight from space reaches it (Venus, whose 92 bars were drawn in front of her clouds). It is the clearest
 * cell that counts, so one gap anywhere keeps the whole air, as on Earth.
 */
export function gasInFront(tiles: readonly WeatherTile[], pressure_bar: number, air?: Pick<Air, "scale_height_m" | "above">): number {
  const cells = tiles.flatMap((t) => t.cells);
  if (!(pressure_bar > 0) || !cells.length) return 1;
  let sum = 0;
  for (const c of cells) {
    let seen = 0;
    let above = 0;
    let through = 1;
    for (const x of (c.aerosols ?? []).filter((x) => x.at_bar !== undefined).sort((a, b) => a.at_bar! - b.at_bar!)) {
      const at = Math.min(x.at_bar!, pressure_bar);
      seen += through * (at - above);
      above = at;
      through *= Math.exp(-DIFFUSIVITY * Math.max(0, x.optical_depth));
    }
    sum += seen + through * (pressure_bar - above);
  }
  const front = sum / cells.length / pressure_bar;
  if (!air || !(air.scale_height_m > 0)) return front;
  const aboveAt = (z_m: number): number => {
    if (!air.above?.length) return Math.exp(-z_m / air.scale_height_m);
    const i = z_m / ABOVE_STEP_M;
    const j = Math.floor(i);
    const a = air.above[j] ?? 0;
    return a + ((air.above[j + 1] ?? 0) - a) * (i - j);
  };
  let clearest = 0;
  for (const c of cells) {
    let seen = 0;
    let above = 0; // the share of the gas above the decks met so far, from the top down
    let through = 1;
    for (const l of [...c.layers].sort((a, b) => (b.top_m ?? 0) - (a.top_m ?? 0))) {
      const share = aboveAt(Math.max(0, l.top_m ?? 0));
      seen += through * (share - above);
      above = share;
      through *= 1 - Math.min(1, Math.max(0, l.cloud_cover)) * (1 - Math.exp(-DIFFUSIVITY * Math.max(0, l.optical_depth)));
    }
    clearest = Math.max(clearest, seen + through * (1 - above));
  }
  return Math.min(front, clearest);
}

/**
 * PQ3's note: where a world's open ice is drawn darker than clean ice, say why (the kernel's dust lag, IG1), so the
 * app can explain a dark icy moon. Read from the tiles: the mean albedo of bare ice against the kernel's clean ice.
 */
export function lagWords(tiles: readonly SurfaceTile[]): string[] {
  const ice = SURFACE_MATERIALS.indexOf("ice");
  let sum = 0;
  let n = 0;
  let top = 0;
  for (const t of tiles)
    for (let i = 0; i < t.material.length; i++)
      if (t.material[i] === ice && t.cover[i] === 0) {
        const a = t.albedo[i]! / 1000;
        sum += a;
        n++;
        top = Math.max(top, a);
      }
  if (n < 1) return [];
  const mean = sum / n;
  // Its brightest open ice (fresh crater floors) is the clean ice; most of it well below that is the lag.
  if (mean >= LAG_SAID_BELOW * top) return [];
  return [`Its ice is drawn as dark as the kernel makes it (it reflects ${say(mean, "share").text} of the light on average): old open ice gathers a dark lag of dust and rock over time, so it is darker than clean ice.`];
}

/** The note is said when the mean open ice is below this share of the world's brightest (words only, not physics). */
const LAG_SAID_BELOW = 0.8;

/** A dark test ground for reading the air's transmission (PQ4): dark, so light bouncing between ground and air hardly counts. */
const FILTER_PROBE = 0.05;

/** The kernel's colours from above (P2) as a stack: slot 0 the colour at full strength, slot 1 an empty haze. */
function seenStack(cells: readonly WeatherCell[]): Stack {
  const slots = 2;
  const vals = new Float32Array(cells.length * slots * 4);
  const dirs = new Float32Array(cells.length * 3);
  const wind = new Float32Array(cells.length * 2);
  let windy = false;
  cells.forEach((c, i) => {
    const a = (c.lon_deg * Math.PI) / 180;
    const b = (c.lat_deg * Math.PI) / 180;
    dirs.set([Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)], i * 3);
    const v = c.seen_rgb!;
    vals.set([1, v[0], v[1], v[2]], i * slots * 4);
    const seen = [...c.layers].reverse().find((l) => l.cloud_cover > 0.05 && l.optical_depth > 0.1) ?? c.layers[c.layers.length - 1];
    const w = seen?.wind_m_s ?? [0, 0];
    wind[i * 2] = w[0] ?? 0;
    wind[i * 2 + 1] = w[1] ?? 0;
    if (w[0] || w[1]) windy = true;
  });
  return { n: cells.length, dirs, vals, slots, white: [], wind, windy, absorb: new Float32Array(cells.length * 3), seen: true };
}

/**
 * The cells sorted into boxes of side `h` over the cube round the unit sphere, so a pixel looks only at the 27 boxes
 * round it: every cell within chord `h` of it is in one of them. `near` returns those cells' indices (a shared list,
 * valid until the next call).
 */
function cellBins(dirs: Float32Array, n: number, h: number): { near(x: number, y: number, z: number): Int32Array } {
  const side = Math.max(1, Math.ceil(2 / h));
  const at = (v: number) => Math.min(side - 1, Math.max(0, Math.floor((v + 1) / h)));
  const key = (i: number, j: number, k: number) => (i * side + j) * side + k;
  const boxes = new Map<number, number[]>();
  for (let p = 0; p < n; p++) {
    const kk = key(at(dirs[p * 3]!), at(dirs[p * 3 + 1]!), at(dirs[p * 3 + 2]!));
    const b = boxes.get(kk);
    if (b) b.push(p);
    else boxes.set(kk, [p]);
  }
  const out = new Int32Array(n);
  let lastKey = -1;
  let last = out.subarray(0, 0);
  return {
    near(x, y, z) {
      const i0 = at(x);
      const j0 = at(y);
      const k0 = at(z);
      const kk = key(i0, j0, k0);
      if (kk === lastKey) return last;
      let m = 0;
      for (let i = Math.max(0, i0 - 1); i <= Math.min(side - 1, i0 + 1); i++)
        for (let j = Math.max(0, j0 - 1); j <= Math.min(side - 1, j0 + 1); j++)
          for (let k = Math.max(0, k0 - 1); k <= Math.min(side - 1, k0 + 1); k++) {
            const b = boxes.get(key(i, j, k));
            if (b) for (const p of b) out[m++] = p;
          }
      lastKey = kk;
      last = out.subarray(0, m);
      return last;
    },
  };
}

/** The cells' spacing on the unit sphere: the mean nearest-neighbour angle, estimated from the count (radians). */
const spacing = (n: number) => Math.sqrt((4 * Math.PI) / Math.max(1, n));

/**
 * Lay the air over a ground (linear RGB per pixel, or null for a giant's deep atmosphere, DEEP_AIR) and return the picture in the TrueTexture layout (true-look.ts
 * `equirect`). Each pixel blends the nearby cells with a Gaussian of half a cell, so the coarse tiles do not show
 * as blocks; each cell's own values are the kernel's.
 */
function paint(st: Stack, ground: ((o: number) => Rgb) | null, width: number, height: number, tint: Rgb | null, flow: AirFlow | null = null, clouds: Uint8Array | null = null, deep: Rgb = DEEP_AIR, filter: Uint8Array | null = null, decks: Uint8Array[] | null = null): TrueTexture {
  const data = new Uint8Array(width * height * 4);
  // PQ-CL1: with `decks`, the clouds layer holds the haze alone and each deck goes to its own picture for the GPU's
  // cover pattern (cloud-cover.ts): its in-cloud reflectance by colour and the threshold for its cover.
  const nDecks = decks && st.cover ? st.slots - 1 : 0;
  const accC = new Float32Array(Math.max(1, nDecks));
  const hazeOnly = new Float32Array(st.slots * 4);
  const sig = spacing(st.n) / 2;
  const inv = 1 / (2 * sig * sig);
  // Chord-squared cut-off at three sigma.
  const cut = 9 * sig * sig;
  const acc = new Float32Array(st.slots * 4);
  const ab = [0, 0, 0];
  const bins = cellBins(st.dirs, st.n, Math.sqrt(cut));
  let mr = 0;
  let mg = 0;
  let mb = 0;
  let mw = 0;
  for (let j = 0; j < height; j++) {
    const theta = Math.PI * (1 - (j + 0.5) / height);
    const s = Math.sin(theta);
    const z = Math.cos(theta);
    for (let i = 0; i < width; i++) {
      const u = (i + 0.5) / width;
      // The same direction as true-look.ts `equirect` for pixel (i, j).
      const x = -Math.cos(2 * Math.PI * u) * s;
      const y = -Math.sin(2 * Math.PI * u) * s;
      acc.fill(0);
      accC.fill(0);
      ab[0] = ab[1] = ab[2] = 0;
      let we = 0;
      let wn = 0;
      let ws = 0;
      let best = -1;
      let bestD = Infinity;
      // Only the cells in the boxes round this pixel can lie within the cut (the same sum as over every cell).
      const near = bins.near(x, y, z);
      for (let m = 0; m < near.length; m++) {
        const p = near[m]!;
        const dx = x - st.dirs[p * 3]!;
        const dy = y - st.dirs[p * 3 + 1]!;
        const dz = z - st.dirs[p * 3 + 2]!;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > cut) continue;
        const g = Math.exp(-d2 * inv);
        ws += g;
        we += g * st.wind[p * 2]!;
        wn += g * st.wind[p * 2 + 1]!;
        const base = p * st.slots * 4;
        for (let q = 0; q < st.slots * 4; q++) acc[q]! += g * st.vals[base + q]!;
        for (let ch = 0; ch < 3; ch++) ab[ch]! += g * st.absorb[p * 3 + ch]!;
        for (let k = 0; k < nDecks; k++) accC[k]! += g * st.cover![p * nDecks + k]!;
      }
      if (ws <= 0)
        for (let p = 0; p < st.n; p++) {
          const dx = x - st.dirs[p * 3]!;
          const dy = y - st.dirs[p * 3 + 1]!;
          const dz = z - st.dirs[p * 3 + 2]!;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < bestD) (bestD = d2), (best = p);
        }
      if (ws <= 0 && best >= 0) {
        ws = 1;
        we = st.wind[best * 2]!;
        wn = st.wind[best * 2 + 1]!;
        const base = best * st.slots * 4;
        for (let q = 0; q < st.slots * 4; q++) acc[q] = st.vals[base + q]!;
        for (let ch = 0; ch < 3; ch++) ab[ch] = st.absorb[best * 3 + ch]!;
        for (let k = 0; k < nDecks; k++) accC[k] = st.cover![best * nDecks + k]!;
      }
      const o = (j * width + i) * 4;
      if (flow) {
        flow.east[j * width + i] = we / ws;
        flow.north[j * width + i] = wn / ws;
      }
      const lin = composeAt(st, acc, ab, ws, ground ? ground(o) : [...deep], tint);
      const hazeAt = st.slots - 1;
      if (clouds) {
        // With the decks drawn by the GPU, this layer is the haze alone: the decks' reflectances taken out.
        let air: ArrayLike<number> = acc;
        if (nDecks) {
          hazeOnly.set(acc);
          for (let k = 0; k < nDecks; k++) {
            hazeOnly[k * 4] = 0;
            const c = accC[k]! / ws;
            // In cloud: the deck's mean reflectance over the share it covers; its colour as blended.
            const rIn = accC[k]! > 1e-9 ? acc[k * 4]! / accC[k]! : 0;
            const pic = decks![k]!;
            for (let ch = 0; ch < 3; ch++) pic[o + ch] = Math.round(255 * Math.min(1, Math.max(0, rIn * (acc[k * 4 + 1 + ch]! / ws))));
            pic[o + 3] = Math.round(255 * coverThreshold(rIn > 0 ? c : 0));
          }
          air = hazeOnly;
        }
        // The air alone, over black: its own reflected light (premultiplied).
        const c = composeAt(st, air, ab, ws, [0, 0, 0], null);
        // What reaches the ground and comes back, colour by colour (PQ4): the stack over a dark test ground, less its
        // own light, over that ground. Decks pass all colours alike; a coloured haze does not.
        const tr = composeAt(st, air, ab, ws, [FILTER_PROBE, FILTER_PROBE, FILTER_PROBE], null);
        const t: Rgb = [0, 0, 0];
        for (let ch = 0; ch < 3; ch++) t[ch] = Math.min(1, Math.max(0, (tr[ch]! - c[ch]!) / FILTER_PROBE));
        // The layer's alpha takes out what every colour loses; the filter the rest (C + (1 - α) F G = C + T G).
        const keep = Math.max(t[0], t[1], t[2]);
        clouds[o] = toByte(c[0]);
        clouds[o + 1] = toByte(c[1]);
        clouds[o + 2] = toByte(c[2]);
        clouds[o + 3] = Math.round(255 * (1 - keep));
        if (filter) for (let ch = 0; ch < 3; ch++) filter[o + ch] = Math.round(255 * (keep > 0 ? t[ch]! / keep : 1));
        if (filter) filter[o + 3] = 255;
      }
      data[o] = toByte(lin[0]);
      data[o + 1] = toByte(lin[1]);
      data[o + 2] = toByte(lin[2]);
      data[o + 3] = 255;
      mr += data[o]! * s;
      mg += data[o + 1]! * s;
      mb += data[o + 2]! * s;
      mw += s;
    }
  }
  if (flow)
    for (let j = 0; j < height; j++) {
      let sum = 0;
      for (let i = 0; i < width; i++) sum += flow.east[j * width + i]!;
      flow.rowEast[j] = sum / width;
    }
  return { width, height, data, mean: [Math.round(mr / mw), Math.round(mg / mw), Math.round(mb / mw)] };
}

/**
 * One pixel's light from its blended cell values (`acc` the weighted sums of each slot's reflectance and colour,
 * `ab` of the haze's absorption, `ws` the weights' sum) over what lies below (`below`, linear RGB, overwritten):
 * bottom up, each layer on top of what is stacked so far; then the gas above the decks, then the haze.
 */
export function composeAt(st: Stack, acc: ArrayLike<number>, ab: ArrayLike<number>, ws: number, below: Rgb, tint: Rgb | null): Rgb {
  const lin = below;
  if (st.seen) {
    // The kernel's colour from above already holds what lies below and the gas over it.
    for (let ch = 0; ch < 3; ch++) lin[ch] = acc[1 + ch]! / ws;
    return lin;
  }
  const hazeAt = st.slots - 1;
  for (let k = 0; k < st.slots; k++) {
    if (k === hazeAt && tint) for (let ch = 0; ch < 3; ch++) lin[ch]! *= tint[ch]!;
    const r = acc[k * 4]! / ws;
    if (k === hazeAt) {
      for (let ch = 0; ch < 3; ch++) lin[ch] = addAbsorbing(r * (acc[k * 4 + 1 + ch]! / ws), ab[ch]! / ws, lin[ch]!);
      continue;
    }
    if (!(r > 0)) continue;
    for (let ch = 0; ch < 3; ch++) lin[ch] = addLayers(r * (acc[k * 4 + 1 + ch]! / ws), lin[ch]!);
  }
  return lin;
}

const newFlow = (st: Stack, width: number, height: number): AirFlow | null =>
  st.windy ? { width, height, east: new Float32Array(width * height), north: new Float32Array(width * height), rowEast: new Float64Array(height) } : null;

function words(st: Stack, giant: boolean, deepKnown = false): string[] {
  const said: string[] = [];
  if (st.seen) return ["Its colours are worked out layer by layer from its own gas mix: the deep air, each cloud deck at its height with the gas between, the gas above and the hazes on top."];
  if (st.white.length) said.push(`${st.white.join(", ")} ${st.white.length > 1 ? "are" : "is"} drawn white: the data sheet has no colour for ${st.white.length > 1 ? "them" : "it"} yet.`);
  if (giant)
    said.push(
      deepKnown
        ? "Below its decks the deep air scatters blue and its gases' bands (methane) take out the red; the gas above the top deck takes out a little more."
        : "Below its decks a giant's deep air sends back all the light that reaches it: its gases are not known here.",
    );
  return said;
}

/**
 * A giant's face from its cloud decks alone (it has no ground to show): the weather op's field tiles, the bands,
 * storms and polar features in them, each deck coloured by its condensate.
 */
export function trueGiant(tiles: readonly WeatherTile[], colourOf: ColourOf, width = 128, height = 64, tint: Rgb | null = null, deep: Rgb | null = null): AirLook | null {
  const cells = tiles.flatMap((t) => t.cells);
  if (!cells.length) return null;
  const st = stackOf(cells, colourOf);
  const flow = newFlow(st, width, height);
  const tex = paint(st, null, width, height, tint, flow, null, deep ?? DEEP_AIR);
  const said = words(st, true, !!deep);
  return flow ? { tex, said, flow, decks: true } : { tex, said, decks: true };
}

/**
 * Render-mining item 1: each deck's base and top, cover-weighted over the cells that hold cloud in it (the weather
 * contract's heights; the decks' own relief and the height their tops catch the light at). Absent with none read.
 */
export function deckHeights(cells: readonly WeatherCell[], n: number): { heights?: { base_m: number; top_m: number }[] } {
  const sum = Array.from({ length: n }, () => [0, 0, 0]);
  for (const c of cells)
    c.layers.slice(0, n).forEach((l, k) => {
      const w = l.cloud_cover > 0 && l.optical_depth > 0 && (l.top_m ?? 0) > 0 ? l.cloud_cover : 0;
      sum[k]![0]! += w;
      sum[k]![1]! += w * (l.base_m ?? 0);
      sum[k]![2]! += w * (l.top_m ?? 0);
    });
  if (!sum.some((s) => s[0]! > 0)) return {};
  return { heights: sum.map(([w, b, t]) => (w! > 0 ? { base_m: b! / w!, top_m: t! / w! } : { base_m: 0, top_m: 0 })) };
}

/** A world's True surface with its clouds and haze laid over it, at the surface's own size. `seed` and `at_s` (absolute seconds) place its cloud banks (FE3i). */
export function withAir(ground: TrueTexture, tiles: readonly WeatherTile[], colourOf: ColourOf, tint: Rgb | null = null, seed = "", at_s?: number): AirLook {
  const cells = tiles.flatMap((t) => t.cells);
  if (!cells.length) return { tex: ground, said: [] };
  const st = stackOf(cells, colourOf);
  const g = (o: number): Rgb => [toLin(ground.data[o]!), toLin(ground.data[o + 1]!), toLin(ground.data[o + 2]!)];
  const c = new Uint8Array(ground.width * ground.height * 4);
  const f = new Uint8Array(ground.width * ground.height * 4);
  const n = st.cover ? st.slots - 1 : 0;
  const layers = Array.from({ length: n }, () => new Uint8Array(ground.width * ground.height * 4));
  const tex = paint(st, g, ground.width, ground.height, tint, null, c, DEEP_AIR, f, n ? layers : null);
  const decks: CloudDecks | undefined = n ? { width: ground.width, height: ground.height, layers, freq: coverFrequency(spacing(st.n)), offsets: coverOffsets(seed, at_s), ...(at_s !== undefined ? { banks: { seed, at_s } } : {}), zonal: new Float32Array(ground.height * 4), ...deckHeights(cells, n) } : undefined;
  const clear = (!st.cover || st.cover.every((v) => v === 0)) && c.every((v) => v === 0) && f.every((v) => v === 255);
  return { tex, said: words(st, false), ground, clouds: { width: ground.width, height: ground.height, data: c, mean: [0, 0, 0], filter: f, ...(decks ? { decks } : {}), ...(clear ? { clear } : {}) }, ...(at_s !== undefined ? { sky_at_s: at_s } : {}) };
}

// ------------------------------------------------------------------ the picture carried by its winds (VP-A1)

/** Box-average `src` (`ch` values a pixel, `w0` by `h0`) down to `w` by `h`. */
function boxDown(src: ArrayLike<number>, w0: number, h0: number, w: number, h: number, ch: number, out: { [i: number]: number }): void {
  const sx = w0 / w;
  const sy = h0 / h;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      for (let c = 0; c < ch; c++) {
        let acc = 0;
        let n = 0;
        for (let y = Math.floor(j * sy); y < Math.max(Math.floor(j * sy) + 1, Math.floor((j + 1) * sy)); y++)
          for (let x = Math.floor(i * sx); x < Math.max(Math.floor(i * sx) + 1, Math.floor((i + 1) * sx)); x++, n++) acc += src[(y * w0 + x) * ch + c]!;
        out[(j * w + i) * ch + c] = acc / Math.max(1, n);
      }
}

/**
 * A face and the winds that carry it, both box-averaged to `width` across (the height kept in proportion), for a view
 * that carries the face pixel by pixel each frame (`flowFace`) and wants it small: the face and its winds must stay
 * the same size, or flowFace leaves the face where it is.
 */
export function flowAtWidth(face: TrueTexture, flow: AirFlow, width: number): { face: TrueTexture; flow: AirFlow } {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round((face.height * w) / face.width));
  const avg = new Float32Array(w * h * 4);
  boxDown(face.data, face.width, face.height, w, h, 4, avg);
  const data = new Uint8Array(w * h * 4);
  for (let k = 0; k < data.length; k++) data[k] = Math.round(avg[k]!);
  const east = new Float32Array(w * h);
  const north = new Float32Array(w * h);
  boxDown(flow.east, flow.width, flow.height, w, h, 1, east);
  boxDown(flow.north, flow.width, flow.height, w, h, 1, north);
  const rowEast = new Float64Array(h);
  for (let j = 0; j < h; j++) {
    let sum = 0;
    for (let i = 0; i < w; i++) sum += east[j * w + i]!;
    rowEast[j] = sum / w;
  }
  return { face: { width: w, height: h, data, mean: face.mean }, flow: { width: w, height: h, east, north, rowEast, ...(flow.storms ? { storms: flow.storms } : {}) } };
}

/** A storm as the weather op's `systems` give it, where it stood when the face was made. */
export interface FlowStorm {
  lat_deg: number;
  lon_deg: number;
  size_km: number;
  /** Length along the band over width (an oval); 1 when absent. */
  aspect?: number;
}

const DEG = Math.PI / 180;
const wrap01 = (u: number) => u - Math.floor(u);

/** Bilinear read of a face at a latitude and longitude (degrees), wrapping in longitude. */
function sample(face: TrueTexture, lat: number, lon: number, out: number[]): void {
  const { width: w, height: h, data } = face;
  // Pixel (i, j) is at longitude 360(i + ½)/w - 180 and latitude 180(j + ½)/h - 90 (paint, true-look.ts `equirect`).
  const x = wrap01((lon + 180) / 360) * w - 0.5;
  const y = Math.min(h - 1, Math.max(0, ((Math.max(-90, Math.min(90, lat)) + 90) / 180) * h - 0.5));
  const i0 = Math.floor(x);
  const j0 = Math.floor(y);
  const fx = x - i0;
  const fy = y - j0;
  const j1 = Math.min(h - 1, j0 + 1);
  const a = ((i0 % w) + w) % w;
  const b = (a + 1) % w;
  for (let ch = 0; ch < 4; ch++) {
    const top = data[(j0 * w + a) * 4 + ch]! * (1 - fx) + data[(j0 * w + b) * 4 + ch]! * fx;
    const bot = data[(j1 * w + a) * 4 + ch]! * (1 - fx) + data[(j1 * w + b) * 4 + ch]! * fx;
    out[ch] = top * (1 - fy) + bot * fy;
  }
}

/** The flow's eastward and northward wind nearest a latitude and longitude (degrees). */
function windAt(f: AirFlow, lat: number, lon: number): [number, number] {
  const i = Math.floor(wrap01((lon + 180) / 360) * f.width) % f.width;
  const j = Math.min(f.height - 1, Math.max(0, Math.floor(((lat + 90) / 180) * f.height)));
  return [f.east[j * f.width + i]!, f.north[j * f.width + i]!];
}

const rowOf = (f: AirFlow, lat: number) => Math.min(f.height - 1, Math.max(0, Math.floor(((lat + 90) / 180) * f.height)));

/**
 * The face `dt_s` seconds after it was made, carried by its own winds (visual polish 5.4, VP-A1). Every row slides
 * east at its jet's speed, u / (a cos φ), so the equator laps the temperate bands as Jupiter's does. A storm moves as
 * one piece at its centre's speed (the weather block's drift, Δλ = u Δt / (a cos φ)) and turns at the speed its
 * own winds go round it, read from the cells' winds about its centre. The turning is drawn with two phases blended
 * (the usual flow-map method, a quarter turn a cycle), so the picture never winds itself into a smear. Grade: fact; every speed is the
 * kernel's. The caller reads the face again from the kernel when the day changes, as the storms are born and die.
 */
export function flowFace(face: TrueTexture, flow: AirFlow, opts: { radius_m: number; dt_s: number; storms?: readonly FlowStorm[] }): TrueTexture {
  // The flow's own storms unless the caller names others.
  const { width: w, height: h } = face;
  const a = opts.radius_m;
  const dt = opts.dt_s;
  const data = new Uint8Array(w * h * 4);
  if (!(a > 0) || !Number.isFinite(dt) || flow.width !== w || flow.height !== h) return { ...face, data: Uint8Array.from(face.data) };
  // A row's eastward turn rate, degrees of longitude a second.
  const rate = (lat: number) => {
    const c = Math.max(0.02, Math.cos(lat * DEG));
    return (flow.rowEast[rowOf(flow, lat)]! / (a * c)) / DEG;
  };
  // Each storm: its radius (the weather block's, half its size), its drift, and how fast its winds go round it.
  const storms = (opts.storms ?? flow.storms ?? [])
    .filter((s) => s.size_km > 0)
    .map((s) => {
      const R = 0.5 * s.size_km * 1000;
      const drift = rate(s.lat_deg);
      const u0 = flow.rowEast[rowOf(flow, s.lat_deg)]!;
      // Mean angular speed of the wind round the centre at one radius, anticlockwise positive, from eight points.
      let om = 0;
      for (let k = 0; k < 8; k++) {
        const t = (k * Math.PI) / 4;
        const x = R * Math.cos(t);
        const y = R * Math.sin(t);
        const lat = s.lat_deg + (y / a) / DEG;
        const lon = s.lon_deg + (x / (a * Math.max(0.02, Math.cos(s.lat_deg * DEG)))) / DEG;
        const [ve, vn] = windAt(flow, lat, lon);
        om += (x * vn - y * (ve - u0)) / (R * R) / 8;
      }
      return { ...s, R, drift, om, u0 };
    });
  const A = [0, 0, 0, 0];
  const B = [0, 0, 0, 0];
  const C = [0, 0, 0, 0];
  for (let j = 0; j < h; j++) {
    const lat = ((j + 0.5) / h) * 180 - 90;
    const back = rate(lat) * dt;
    const cl = Math.max(0.02, Math.cos(lat * DEG));
    for (let i = 0; i < w; i++) {
      const lon = ((i + 0.5) / w) * 360 - 180;
      sample(face, lat, lon - back, C);
      for (const s of storms) {
        // Where the storm is now, and this pixel's place from its centre in metres (east, north).
        const lonNow = s.lon_deg + s.drift * dt;
        const dl = (((lon - lonNow + 180) % 360) + 360) % 360 - 180;
        const x = dl * DEG * a * cl;
        const y = (lat - s.lat_deg) * DEG * a;
        const r2 = (x * x + y * y) / (s.R * s.R);
        if (r2 > 9) continue;
        const g = Math.exp(-r2);
        // Turning: the angle the winds carried this point round, with two phases half a turn apart blended.
        const read = (turn: number, out: number[]) => {
          const [ve, vn] = windAt(flow, s.lat_deg + (y / a) / DEG, s.lon_deg + (x / (a * cl)) / DEG);
          const rr = x * x + y * y + 0.01 * s.R * s.R;
          const th = -((x * vn - y * (ve - s.u0)) / rr) * turn;
          const cx = Math.cos(th);
          const sx = Math.sin(th);
          const xs = x * cx - y * sx;
          const ys = x * sx + y * cx;
          sample(face, s.lat_deg + (ys / a) / DEG, s.lon_deg + (xs / (a * cl)) / DEG, out);
        };
        if (Math.abs(s.om) > 1e-12) {
          // A quarter turn a cycle: short enough that the faster core is not wound into a spiral within one.
          const T = Math.PI / 2 / Math.abs(s.om);
          const pa = wrap01(dt / T);
          const pb = wrap01(dt / T + 0.5);
          read(pa * T, A);
          read(pb * T, B);
          const wa = 1 - Math.abs(2 * pa - 1);
          for (let ch = 0; ch < 4; ch++) A[ch] = wa * A[ch]! + (1 - wa) * B[ch]!;
        } else read(0, A);
        for (let ch = 0; ch < 4; ch++) C[ch] = (1 - g) * C[ch]! + g * A[ch]!;
      }
      const o = (j * w + i) * 4;
      for (let ch = 0; ch < 4; ch++) data[o + ch] = Math.round(C[ch]!);
    }
  }
  return { width: w, height: h, data, mean: face.mean };
}

// ------------------------------------------------------------------ colours from the sheet

/** A sheet substance's names and its condensed colour (linear RGB, `optical.condensed_colour_rgb`), as read_matter gives it. */
export interface SheetSubstance {
  id: string;
  names?: { physics?: string; plain?: string; story?: string };
  optical?: { condensed_colour_rgb?: { v: number[] } };
  /** Heat capacity of the gas, rows of [K, J/mol/K]. */
  thermal?: { cp_ideal_gas?: { rows?: number[][] } };
}

/** Words that name a phase, not a substance ("ammonia ice" is the substance ammonia, condensed). */
const PHASE_WORDS = /\b(ice|ices|frost|snow|droplets?|cloud|clouds|haze|liquid|vapour|vapor)\b/g;
/** One spelling for a name: lower case, British "sulph" and American "sulf" alike, phase words dropped. */
export const nameKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/sulph/g, "sulf")
    .replace(PHASE_WORDS, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Match the weather op's condensate names to the sheet's substances by their names (any of physics, plain, story),
 * so a new substance on the sheet is coloured without a list here. Its `condensed_colour_rgb` is linear RGB. `droplets`
 * (from `readCloudRows`) colours condensates the sheet measures as droplets instead, by the weather op's own name.
 */
export function sheetColours(rows: readonly SheetSubstance[], droplets: Readonly<Record<string, Rgb>> = {}): ColourOf {
  const byName = new Map<string, Rgb>();
  for (const r of rows) {
    const v = r.optical?.condensed_colour_rgb?.v;
    if (!v || v.length < 3) continue;
    for (const n of [r.id, r.names?.physics, r.names?.plain, r.names?.story]) if (n) byName.set(nameKey(n), [v[0]!, v[1]!, v[2]!]);
  }
  for (const [n, c] of Object.entries(droplets)) byName.set(nameKey(n), c);
  return (condensate) => byName.get(nameKey(condensate)) ?? null;
}

/** A condensate whose droplets the sheet measures (cloud-rows.json): its row and droplet size. */
export interface CloudRow {
  row: string;
  radius_um: number;
  src?: string;
}

/** The condensate-to-row naming (cloud-rows.json). */
export const CLOUD_ROW_NAMES: Record<string, CloudRow> = CLOUD_ROWS.rows;

/**
 * A deck thick enough to stand for a semi-infinite cloud of it (a condensed colour is a thick layer's reflectance, as
 * the sheet's `condensed_colour_rgb` are; the deck's own optical depth is applied separately by `slabReflectance`).
 */
const THICK_DECK_TAU = 1e4;

let cloudRows: Promise<Record<string, Rgb>> | null = null;

/**
 * The colour of a thick deck of each cloud-rows.json condensate's droplets, linear RGB 0..1, from the row's measured
 * n + ik through the kernel (`light_through_gas` particles: anomalous diffraction per droplet and the adding method,
 * sse-light haze.rs) in sunlight, the eye adapted to it. Read once for the page; a reader without the op, or a row the
 * kernel refuses, leaves that condensate to the sheet's substances (or white, and the note says so).
 */
export function readCloudRows(k: Pick<FaceReader, "lightThroughGas">): Promise<Record<string, Rgb>> {
  cloudRows ??= (async () => {
    const out: Record<string, Rgb> = {};
    if (!k.lightThroughGas) return out;
    for (const [name, c] of Object.entries(CLOUD_ROW_NAMES)) {
      const r = await k.lightThroughGas([
        { address: `cloud:${name}`, t_k: constant("T_sun"), layers: [], particles: [{ material: c.row, radius_m: c.radius_um * 1e-6, optical_depth: THICK_DECK_TAU, at_nm: 550, asymmetry: CLOUD_G }], floor: 0 },
      ]);
      const v = r.ok ? (r.passages[0] as { reflected?: { reflectance_rgb?: number[] } } | undefined)?.reflected?.reflectance_rgb : undefined;
      if (v && v.length >= 3 && v.every((x) => Number.isFinite(x))) out[name] = [v[0]!, v[1]!, v[2]!];
    }
    return out;
  })();
  return cloudRows;
}

/** For tests: forget the page's copy. */
export function forgetCloudRows(): void {
  cloudRows = null;
}

/** The kernel door this needs (a ViewSession has both). */
export interface AirReader {
  weather(ask: Record<string, unknown>, how?: { picture?: boolean }): Promise<{ ok: true; data: unknown } | { ok: false; message: string }>;
  readMatter(ask: { table?: string; id?: string }): Promise<{ ok: true; value: unknown } | { ok: false; message: string }>;
}

let sheetRows: Promise<SheetSubstance[]> | null = null;

/** The sheet's substances, read once for the page (cheap: the sheet is in the kernel's memory). */
export function readSheetSubstances(k: AirReader): Promise<SheetSubstance[]> {
  sheetRows ??= (async () => {
    const l = await k.readMatter({});
    const ids = l.ok ? ((l.value as { substances?: string[] }).substances ?? []) : [];
    const rows = await Promise.all(
      ids.map(async (id) => {
        const r = await k.readMatter({ table: "substances", id });
        return r.ok ? ((r.value as { row?: SheetSubstance }).row ?? null) : null;
      }),
    );
    return rows.filter((r): r is SheetSubstance => !!r);
  })();
  return sheetRows;
}

/** Cells per face edge for the system view. */
export const AIR_N = 24;
/**
 * Cells per face edge for a giant's face: 48, about 1.7 degrees a cell. Each pixel blends the cells round it with a
 * Gaussian of half a cell, and Jupiter's belts and zones are 4 to 5 degrees wide: at 24 cells (3.5 degrees) that
 * blend halved their contrast before the finer face was drawn over it (13 Dec 2026, against Hubble's OPAL maps);
 * at 48 it keeps about four fifths. The kernel works out each distinct column's colour once, so the cost is the
 * field's cells, not their colours.
 */
export const GIANT_AIR_N = 48;
/** A giant's first face, the one the finer face (giant-detail.ts) is stretched from: about 1.4 degrees a pixel. */
export const GIANT_FACE_W = 256;
/**
 * Cells per face edge for a world with ground (W-synoptic's hand-on, owed since 26 Nov): its day's fronts, comma
 * heads and dry slots are a few hundred kilometres across, finer than 24 cells (about 420 km on Earth) can show;
 * 48 is about 210 km. The cover pattern (cloud-cover.ts) draws below that.
 */
export const AIR_N_GROUND = 48;

/** A world's weather field, all six faces at level 0, on a day (the Body globe asks the same way). */
export async function readAirTiles(k: AirReader, system: string, body: string, opts: { day?: number; at_s?: number; n?: number; colour?: boolean } = {}): Promise<{ ok: true; tiles: WeatherTile[] } | { ok: false; message: string }> {
  const when = { ...(opts.at_s !== undefined ? { at_s: opts.at_s } : {}), day: opts.day ?? 0 };
  const face = (f: number, more: Record<string, unknown>) => ({ want: "field", system, body, ...when, tile: [f, 0, 0, 0], n: opts.n ?? AIR_N, ...more });
  const FACES = [0, 1, 2, 3, 4, 5];
  if (opts.colour) {
    // A giant's colours from above (P2), and no more of its cells. All six at once, among the picture reads: several
    // kernels work them out side by side, and no other ask comes between them.
    const read = await Promise.all(FACES.map((f) => k.weather(face(f, { colour: true, seen_only: true }), { picture: true })));
    if (read.every((r) => r.ok)) return { ok: true, tiles: read.map((r) => (r as { data: unknown }).data as WeatherTile) };
  }
  // A giant whose colours the kernel cannot give is read whole, as any other world.
  const tiles: WeatherTile[] = [];
  for (const f of FACES) {
    const r = await k.weather(face(f, {}));
    if (!r.ok) return { ok: false, message: r.message };
    tiles.push(r.data as WeatherTile);
  }
  return { ok: true, tiles };
}

// ------------------------------------------------------------------ one reader for every True view

/** The kernel doors a True face needs (a ViewSession has them all). */
export interface FaceReader extends AirReader, LivingReader {
  surfaceTiles(system: string, body: string): Promise<{ ok: true; tiles: SurfaceTile[]; refused: unknown[]; record?: unknown; kind?: string } | { ok: false; message: string }>;
  campaignNow(): Promise<{ ok: true; at_s: bigint; set?: boolean } | { ok: false; message: string }>;
  /** For the air's rim (VP-A3); a reader without them draws no air shell. */
  resolvedSystem?(system: string): Promise<{ ok: true; result: { surfaces: { address: string }[]; facts: Record<string, Record<string, Json>> } } | { ok: false; message: string }>;
  readAirOptics?(airs: Json[], wavelengths_m?: number[]): Promise<{ ok: true; airs: Json[] } | { ok: false; message: string }>;
  /** For a giant's deep air and the gas over its decks (TA4); a reader without it draws them white. */
  lightThroughGas?(passages: Json[]): Promise<{ ok: true; passages: Json[] } | { ok: false; message: string }>;
}

/** Each channel's mean of a value given at every CHANNEL_NM wavelength, in order. */
function channelMeans(v: readonly number[]): Rgb {
  let i = 0;
  const out = CHANNEL_NM.map((band) => {
    let sum = 0;
    for (let j = 0; j < band.length; j++, i++) sum += v[i] ?? 0;
    return sum / band.length;
  });
  return [out[0]!, out[1]!, out[2]!];
}

/** The absorbing gases of an air's mix by the kernel's ids, at their mole fractions (the composition is by name: CH4 is ch4). */
function absorbingGases(f: AirFacts): { gas: string; number_density_m3: number }[] {
  const byId: Record<string, number> = {};
  for (const [name, x] of Object.entries(f.composition)) byId[KERNEL_GASES[name] ?? name.toLowerCase()] = x;
  return ABSORBING_GASES.filter((id) => (byId[id] ?? 0) > 0).map((id) => ({ gas: id, number_density_m3: byId[id]! }));
}

/**
 * LT3: what an air's gases absorb at its surface (a giant's reference level), per metre, red, green, blue: the kernel's
 * `light_through_gas` over one metre of one molecule per cubic metre, each absorbing gas at its mole fraction (the
 * absorption per molecule of air, as `readGiantGas` reads it) times the air's density, at each CHANNEL_NM wavelength
 * (`withGasAbsorb` keeps them and their means). Methane's red bands are what keep the long paths through Uranus's and Neptune's rims from
 * reddening into pink (Rayleigh alone takes the blue out). Null with no absorbing gas or no reader.
 */
export async function readGasAbsorb(k: { lightThroughGas?: FaceReader["lightThroughGas"] }, address: string, f: AirFacts, air: Air): Promise<[number[], number[], number[]] | null> {
  const gases = absorbingGases(f);
  if (!k.lightThroughGas || !gases.length || !(air.density_m3 > 0)) return null;
  const wl = CHANNEL_NM.flat().map((nm) => nm * 1e-9);
  const r = await k.lightThroughGas([{ address, t_k: f.temperature_k, wavelengths_m: wl, layers: [{ t_k: f.temperature_k, path_m: 1, gases }], path_factor: 1 }]);
  const tau = r.ok ? (r.passages[0] as { passed?: { optical_depth?: number[] } } | undefined)?.passed?.optical_depth : undefined;
  if (!tau || tau.length !== wl.length) return null;
  let i = 0;
  return CHANNEL_NM.map((band) => band.map(() => tau[i++]! * air.density_m3)) as [number[], number[], number[]];
}

/** Height between the entries of `Air.above`, m. */
export const ABOVE_STEP_M = 1000;

/**
 * HZ1: the share of an air's gas above each height, for air that stirs and so cools on the way up by the dry adiabat, as
 * the kernel's own (sse-climate `air_heat`): dT/dz = -g / cp(T) with each gas's heat capacity from the data sheet, and
 * d ln p / dz = -Mg / RT. At one temperature all the way Venus kept nine times too much gas over her clouds, and drew
 * blue. Until the air is all but gone; null when the sheet holds no heat capacity for a gas that matters.
 */
export function dryAirAbove(f: AirFacts, scale_height_m: number, rows: readonly SheetSubstance[]): number[] | null {
  const R = constant("R_gas");
  const gases: { x: number; cp: readonly (readonly number[])[] }[] = [];
  let all = 0;
  for (const [name, x] of Object.entries(f.composition)) {
    if (!(x > 0)) continue;
    all += x;
    const table = rows.find((r) => r.id === (KERNEL_GASES[name] ?? name.toLowerCase()))?.thermal?.cp_ideal_gas?.rows;
    if (table?.length) gases.push({ x, cp: table });
  }
  const known = gases.reduce((s, g) => s + g.x, 0);
  if (!(known > 0.9 * all) || !(scale_height_m > 0)) return null;
  const cpAt = (t: number) => {
    let sum = 0;
    for (const { x, cp } of gases) {
      const up = cp.findIndex((r) => r[0]! >= t);
      const i = up < 0 ? cp.length - 1 : Math.max(Math.min(1, cp.length - 1), up);
      const [a, b] = [cp[i - 1] ?? cp[i]!, cp[i]!];
      const w = b[0]! > a[0]! ? Math.min(1, Math.max(0, (t - a[0]!) / (b[0]! - a[0]!))) : 0;
      sum += x * (a[1]! + (b[1]! - a[1]!) * w);
    }
    return sum / known;
  };
  const out = [1];
  let t = f.temperature_k;
  let ln = 0;
  while (out.length < 1000 && ln > -12) {
    // One metre up is T0 / H of cooling at cp = R: g M / R, the same number the scale height came from.
    const next = t - (ABOVE_STEP_M * (f.temperature_k / scale_height_m) * R) / cpAt(t);
    if (!(next > 1)) break;
    ln -= (ABOVE_STEP_M * f.temperature_k) / (scale_height_m * ((t + next) / 2));
    t = next;
    out.push(Math.exp(ln));
  }
  return out;
}

/**
 * The air with its gases' absorption read in (`readGasAbsorb`), and how its gas thins with height (`dryAirAbove`) where
 * the reader has the data sheet; the air as it was when there is neither.
 */
export async function withGasAbsorb(k: { lightThroughGas?: FaceReader["lightThroughGas"]; readMatter?: AirReader["readMatter"] }, address: string, f: AirFacts, air: Air): Promise<Air> {
  const bands = await readGasAbsorb(k, address, f, air);
  const above = k.readMatter ? dryAirAbove(f, air.scale_height_m, await readSheetSubstances(k as AirReader)) : null;
  return { ...air, ...(bands ? { absorb_m: channelMeans(bands.flat()), absorb_bands_m: bands } : {}), ...(above ? { above } : {}) };
}

/**
 * A world's air in its own radius for the rim and terminator in True (VP-A3): its surface pressure, temperature,
 * gravity and gases from `resolved_system`, its optics from `read_air_optics`, as the Body globe reads them. A string
 * says why there is none (no air, or a reader without those doors).
 */
export async function readTrueAir(k: FaceReader, system: string, body: string): Promise<AirShape | string> {
  const a = await readAirAt(k, system, body);
  return typeof a === "string" ? a : a.shape;
}

/** `readTrueAir` with the surface pressure it was read at, bar. */
async function readAirAt(k: FaceReader, system: string, body: string): Promise<{ shape: AirShape; pressure_bar: number; air: Air } | string> {
  if (!k.resolvedSystem || !k.readAirOptics) return "this view cannot read the air";
  const rs = await k.resolvedSystem(system);
  if (!rs.ok) return rs.message;
  const surf = rs.result.surfaces.find((x) => x.address === body) as Parameters<typeof airFactsOf>[1];
  const facts = airFactsOf(rs.result.facts[body], surf);
  const req = facts ? airRequest(body, facts) : null;
  if (!facts || !req) return "no air";
  const ao = await k.readAirOptics([req.air]);
  if (!ao.ok || !ao.airs[0]) return ao.ok ? "no optics" : ao.message;
  const air = await withGasAbsorb(k, body, facts, airFromOptics(ao.airs[0] as Parameters<typeof airFromOptics>[0], req));
  const shape = airShapeOf(air, facts.radius_m);
  // OB1: how much of the air is above each height, for clouds that stand in it.
  const share = air.above?.length ? air.above : Array.from({ length: Math.ceil((TOP_H * air.scale_height_m) / ABOVE_STEP_M) + 1 }, (_, i) => Math.exp((-i * ABOVE_STEP_M) / air.scale_height_m));
  shape.above = { step_m: ABOVE_STEP_M, share };
  return { shape, pressure_bar: facts.pressure_pa / sheetUnitFactor("bar"), air };
}

/**
 * A giant's deep air and the gas over its decks, from the kernel (TA4): Rayleigh cross-sections from `read_air_optics`
 * and its absorbing gases from `light_through_gas`, at CHANNEL_NM. The deep air is `deepAirOf`; the gas over the decks
 * is `gasAbove` from the world's reference level (its pressure fact) up, lit by the system's star. Null when the reader or the world's air is missing.
 */
export async function readGiantGas(k: FaceReader, system: string, body: string): Promise<{ deep: Rgb; tint: Rgb | null } | null> {
  if (!k.resolvedSystem || !k.readAirOptics || !k.lightThroughGas) return null;
  const rs = await k.resolvedSystem(system);
  if (!rs.ok) return null;
  const surf = rs.result.surfaces.find((x) => x.address === body) as Parameters<typeof airFactsOf>[1];
  const f = rs.result.facts[body];
  // A giant has no surface pressure: its radius and air are quoted at the 1 bar level, the reference used here.
  const facts = airFactsOf(f, surf) ?? airFactsOf({ ...f, "atmosphere.surface_pressure": sheetUnitFactor("bar") }, surf);
  const req = facts ? airRequest(body, facts) : null;
  if (!facts || !req) return null;
  const wl = CHANNEL_NM.flat().map((nm) => nm * 1e-9);
  const ao = await k.readAirOptics([req.air], wl);
  const o = ao.ok ? (ao.airs[0] as { at?: { cross_section_m2: number }[]; mean_molecular_mass_kg?: number } | undefined) : undefined;
  const at = o?.at;
  const mean = o?.mean_molecular_mass_kg ?? 0;
  if (!at || at.length !== wl.length) return null;
  // The light: the system's star where the kernel gives its temperature, else the gas's own (only ratios are used).
  const star = Object.values(rs.result.facts).find((x) => typeof x["star.effective_temperature"] === "number")?.["star.effective_temperature"] as number | undefined;
  const t_k = star ?? facts.temperature_k;
  const gases = absorbingGases(facts);
  if (!gases.length) return { deep: deepAirOf(at.map((x) => x.cross_section_m2), []), tint: null };
  // Per molecule of air: each absorbing gas at its mole fraction over one metre of one molecule per cubic metre.
  const unit = { address: body, t_k, wavelengths_m: wl, layers: [{ t_k: facts.temperature_k, path_m: 1, gases }], path_factor: 1 };
  const above = gasAbove(body, { gases: Object.fromEntries(gases.map((g) => [g.gas, g.number_density_m3])), pressure_bar: facts.pressure_pa / sheetUnitFactor("bar"), t_surface_k: facts.temperature_k, gravity_m_s2: facts.gravity_m_s2, mean_molar_kg: mean * constant("N_A") });
  const r = await k.lightThroughGas([unit, ...(above ? [{ ...above, t_k }] : [])]);
  if (!r.ok) return null;
  const tau = (r.passages[0] as { passed?: { optical_depth?: number[] } } | undefined)?.passed?.optical_depth;
  if (!tau || tau.length !== wl.length) return null;
  const tint = above && r.passages[1] ? gasTint(r.passages[1] as unknown as GasColours) : null;
  return { deep: deepAirOf(at.map((x) => x.cross_section_m2), tau), tint };
}

/**
 * A world's True face, read from the kernel once: its ground from the level-0 tiles (true-look.ts), today's clouds
 * and haze laid over it; a world with no ground (a giant) is its cloud decks alone. A string says why there is none.
 * The system view and the size comparison both read faces through here, so a world looks the same in each; `storms`
 * also reads a giant's storms for a view that carries its bands (the size comparison).
 */
/**
 * Whether a giant's face is stirred when the view does not say (JB5). On since JB1 to JB6: the eddies no longer carry
 * cloud across a held jet (JB1, Dritschel & McIntyre 2008), the mixed face comes with the face (JB3), the folds in about
 * a second on a GPU (JB6) and the traced still in 6 to 16 s (JB4), measured on AC-ProArt 2 and 4 Dec
 * (handover/packages/JB6.md). Alex, 4 Dec: folds, then the traced still.
 */
export const STIR_BY_DEFAULT = true;

/**
 * How a giant's stirred picture is made: off; the mixed face at once, then the folds, then the traced still (`settle`,
 * the default when stirred); the quick still traced along the winds alone (JB4); the folds alone (JB6); or the mixed
 * face alone (JB3). A page's address may ask for one (`?stir=folds`, for side-by-sides); otherwise the view's own
 * choice, then the default.
 */
export type StirMode = "off" | "settle" | "trace" | "folds" | "mixed";
export function stirMode(asked?: boolean): StirMode {
  const q = typeof location !== "undefined" ? new URLSearchParams(location.search).get("stir") : null;
  if (q === "off" || q === "settle" || q === "trace" || q === "folds" || q === "mixed") return q;
  return (asked ?? STIR_BY_DEFAULT) ? "settle" : "off";
}

/**
 * Let the page take a press and draw a frame between the long steps of reading a world's face (each a tenth of a
 * second or more of work on the page's thread on a laptop): without it a press made while "Reading surfaces" ran was
 * taken only when the whole world was done, seconds later (7 Dec 2026). Nothing waits in node.
 * It also stands aside while a photograph is drawn (stand-aside.ts).
 */
export const breathe = async (): Promise<void> => {
  if (typeof document === "undefined") return;
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  await (s?.yield ? s.yield() : new Promise<void>((r) => setTimeout(r, 0)));
  await noneWaited();
};

/**
 * A world's quick first face from its coarse level-0 tiles (Session.coarseGround): its bare ground in its measured
 * colour and its stains, as `readTrueFace` lays them, with no clouds or air yet. Null for a giant (its face is its
 * cloud decks) or a world with no ground tiles. A "fast rough one" (Alex): shown at once, the full face takes its place.
 */
export async function readRoughFace(k: FaceReader, tiles: readonly SurfaceTile[], record: unknown, body: string, kind?: string): Promise<TrueTexture | null> {
  if (kind === "cloud-deck" || !tiles.length) return null;
  const stains = await readStains(k, record);
  const optics = await readGroundOptics(k, groundRowsOf(record, body));
  await breathe();
  return trueSurfaceOff(withLiquid(withGround(tiles, optics, stains), liquidOf(record, body)), 128, 64, stains);
}

/**
 * OB1: a world's air for its quick first face: its gas alone, read in about a tenth of the time its weather takes, so
 * the rim and the blue over the ground are there from the first ground and only the clouds and the haze come later.
 * Null for a world with no air to draw, or none that can be read.
 */
export async function readRoughAir(k: FaceReader, system: string, body: string): Promise<AirShape | null> {
  const r = await readAirAt(k, system, body);
  return typeof r === "string" ? null : r.shape;
}

/**
 * OB1: how the air over a world's cloud decks is counted. Air counted from the clouds up (`front` of the whole, below 1
 * under Venus's decks) starts at them, so the share of it over a deck is that much larger. None where a haze hangs at a
 * height of its own (Titan's): it is drawn over the decks, so they are not lifted out from under the air.
 */
export function airOverDecks(above: AirShape["above"], front: number, tiles: readonly WeatherTile[]): AirShape["above"] {
  const hangs = tiles.some((t) => t.cells.some((c) => (c.aerosols ?? []).some((x) => x.at_bar !== undefined && x.optical_depth > 0)));
  return above && !hangs ? { ...above, share: above.share.map((x) => x / Math.max(front, 1e-12)) } : undefined;
}

/** A world's gas as it is drawn round it, given its weather's tiles (null: they were not read): with its haze, counted from its clouds up. */
async function gasOver(k: FaceReader, system: string, body: string, tiles: readonly WeatherTile[] | null): Promise<{ shell: AirShape | null; haze: ReturnType<typeof hazeOf> }> {
  const read = await readAirAt(k, system, body);
  const front = typeof read !== "string" && tiles ? gasInFront(tiles, read.pressure_bar, read.air) : 1;
  const thinned = (x: [number, number, number]) => x.map((v) => v * front) as [number, number, number];
  const gas = typeof read === "string" ? read : front < 1 ? { ...read.shape, beta: thinned(read.shape.beta), ...(read.shape.absorb ? { absorb: thinned(read.shape.absorb) } : {}), ...(read.shape.absorb_bands ? { absorb_bands: read.shape.absorb_bands.map((b) => b.map((x) => x * front)) as [number[], number[], number[]] } : {}) } : read.shape;
  // Its haze in the air's shell too (PQ4), so the limb is the haze's colour, not clean air's blue.
  const haze = typeof gas !== "string" && tiles ? hazeOf(tiles) : undefined;
  const { above, ...seen_gas } = typeof gas !== "string" ? gas : ({} as Partial<AirShape>);
  const over = tiles ? airOverDecks(above, front, tiles) : undefined;
  const lifted = over ? { above: over } : {};
  const shell = typeof gas !== "string" ? ({ ...seen_gas, ...lifted, ...(haze ? { haze } : {}) } as AirShape) : null;
  return { shell, haze };
}

/**
 * `quick`: a giant settling makes its folds only, not the traced still (the clock is running, and a fresh face is read
 * again in a moment).
 * `first`: given a giant's face as soon as its decks are coloured, before its storms and curls are read closer (about
 * a second's work against the whole read's several, up to twenty or more on a busy laptop), so a view shows the
 * giant in its own colours at once rather than its grey deck tiles while the rest is worked out (9 Dec 2026: the
 * trailer's grey-banded Jupiter and grey Neptune were that wait). The same face the whole read builds on, not a
 * second one.
 * `rough`: a world's quick coarse ground, if one is shown: today's clouds are read first and `sky` is given them over
 * it, so they do not wait for the whole ground (OB2). The same tiles then go over the whole ground.
 */
export async function readTrueFace(k: FaceReader, system: string, body: string, opts: { storms?: boolean; detail?: boolean; detail_px?: number; stir?: boolean; quick?: boolean; at_s?: number; first?: (look: AirLook) => void; ground?: (ground: TrueTexture) => void; rough?: TrueTexture; sky?: (look: AirLook) => void } = {}): Promise<AirLook | string> {
  // `at_s`: a date asked for (JB7: the picture clock's while it runs), else the campaign's now.
  const when = async () => {
    const now = opts.at_s !== undefined ? null : await k.campaignNow();
    const at_s = opts.at_s ?? (now?.ok ? Number(now.at_s) : undefined);
    return at_s !== undefined ? { at_s, day: at_s / constant("day") } : {};
  };
  const date: { at_s?: number } = await when();
  const at_s = date.at_s;
  const early = opts.rough && opts.sky ? await readAirTiles(k, system, body, { ...date, n: AIR_N_GROUND }) : null;
  if (early?.ok) {
    const { shell } = await gasOver(k, system, body, early.tiles);
    await breathe();
    const l = withAir(opts.rough!, early.tiles, sheetColours(await readSheetSubstances(k), await readCloudRows(k)), null, `${system}|${body}`, at_s);
    opts.sky!(shell ? { ...l, air: shell } : l);
    await breathe();
  }
  const s = await k.surfaceTiles(system, body);
  // A giant's tiles are its cloud deck's relief, not a ground: its face is its decks alone (trueGiant).
  const giantDeck = s.ok && s.kind === "cloud-deck";
  // What stains its ground (TRUE4): the kernel's stains, each hued by its sheet row's optics.
  const stains = s.ok && !giantDeck ? await readStains(k, s.record) : [];
  // Bare ground in its measured colour from the data sheet (ground-optics.ts, VP3 part 5), then stained.
  const optics = s.ok && !giantDeck ? await readGroundOptics(k, groundRowsOf(s.record, body)) : null;
  await breathe();
  const ground =
    optics && s.ok ? await trueSurfaceOff(await grown(k, system, body, withLiquid(withGround(s.tiles, optics, stains), liquidOf(s.record, body))), 128, 64, stains) : null;
  // The ground alone, the moment it is laid: a view can show it while the clouds and air are read (a world drawn once,
  // the quick picture first; Alex 9 Dec: the side globe showed a world seconds before the main view did).
  if (ground) opts.ground?.(ground);
  const groundWhy = s.ok ? String((s.refused[0] as { why?: string } | undefined)?.why ?? "no surface tiles") : s.message;
  const day = at_s !== undefined ? at_s / constant("day") : 0;
  const dated = { system, body, ...(at_s !== undefined ? { at_s } : {}), day };
  const asPicture = { picture: true };
  const tilesRead = ground && early?.ok ? Promise.resolve(early) : readAirTiles(k, system, body, { ...date, colour: giantDeck, n: ground ? AIR_N_GROUND : giantDeck ? GIANT_AIR_N : AIR_N });
  // Its storms and poles read closer, and what its stirring needs, asked for while its decks are still being read: the
  // tiles stand first in the line, so the first face comes no later for it.
  const mode = giantDeck && !ground && opts.detail !== false ? stirMode(opts.stir) : "off";
  const detailRead = giantDeck && !ground && opts.detail !== false ? readGiantDetail(k, system, body, { ...(at_s !== undefined ? { at_s } : {}), day }, opts.detail_px) : Promise.resolve(null);
  const mixingRead = mode !== "off" ? k.weather({ want: "mixing", ...dated }, asPicture) : null;
  // Looked at below, or never where its decks could not be read.
  detailRead.catch(() => {});
  mixingRead?.catch(() => {});
  // The data sheet's colours, asked for now: at the end of the line they kept a giant's first face waiting.
  const sheetRead = giantDeck ? Promise.all([readSheetSubstances(k), readCloudRows(k)]) : null;
  sheetRead?.catch(() => {});
  const air = await tilesRead;
  const { shell, haze } = ground ? await gasOver(k, system, body, air.ok ? air.tiles : null) : { shell: null, haze: undefined };
  const hazeSaid = haze ? [`Its haze is drawn in its air's rim and tints the light on its ground; it is spread up like the gas, as the weather gives no haze height yet.`] : [];
  const lagSaid = s.ok && !giantDeck ? lagWords(s.tiles) : [];
  const withGas = <T extends AirLook>(l: T): T => {
    const said = [...l.said, ...hazeSaid, ...lagSaid];
    return shell ? { ...l, air: shell, said } : { ...l, said };
  };
  // What stains its ground and where the colour comes from, said in True's note (PQ6).
  const stained = s.ok && !giantDeck ? stainNote("", stainFacts(s.record), stains) : "";
  const withStains = <T extends AirLook>(l: T): T => (stained ? { ...l, said: [stained, ...l.said] } : l);
  if (!air.ok) return ground ? withStains(withGas({ tex: ground, ground, said: [`Its clouds are not shown: ${air.message}`] })) : groundWhy;
  const colours = sheetColours(...(await (sheetRead ?? Promise.all([readSheetSubstances(k), readCloudRows(k)]))));
  await breathe();
  if (ground) return withStains(withGas(withAir(ground, air.tiles, colours, null, `${system}|${body}`, at_s)));
  // The kernel's colours from above hold the deep air and the gas over the decks; only without them are those read here.
  const seen = air.tiles.every((t) => t.cells.every((c) => !!c.seen_rgb));
  const gg = seen ? null : await readGiantGas(k, system, body);
  await breathe();
  const giant = trueGiant(air.tiles, colours, GIANT_FACE_W, GIANT_FACE_W / 2, gg?.tint ?? null, gg?.deep ?? null);
  if (!giant) return groundWhy;
  if (at_s !== undefined) giant.at_s = at_s;
  opts.first?.(giant);
  // Its storms and poles read closer, turned by their winds, with curls at the band edges (giant-detail.ts).
  const detail = await detailRead;
  const laid = (source: boolean) => detailGiantOff(giant.tex, giant.flow, detail!, colours, { deep: gg?.deep ?? null, tint: gg?.tint ?? null, ...(source ? { source } : {}), ...(opts.detail_px ? { width: opts.detail_px } : {}) });
  const over = (d: Awaited<ReturnType<typeof laid>>, tex = d.tex): AirLook => ({ ...giant, tex, said: [...giant.said, ...d.said], ...(d.flow ? { flow: d.flow } : {}) });
  // The mixed face (JB3, design SSE4-jet-barriers-design.md 5.4): the old cloud's share of the stirred picture, each
  // band flat in its own mean colour with a sharp edge where a jet holds, storms kept. It needs no GPU, so a stirred
  // giant shows it first on every device, and the stirred still settles in over it. It, the folds and the still are all
  // made from one laying of the face with no winding or curls (`src`): made for each, it took a second of a giant's wait.
  let look: AirLook = giant;
  let mixed: TrueTexture | undefined;
  let src: Awaited<ReturnType<typeof laid>> | undefined;
  // The winds its cloud is carried by are worked out while its first face is laid.
  const carryRead = detail && mode !== "off" && typeof document !== "undefined" ? k.weather({ want: "carry", ...dated }, asPicture) : null;
  carryRead?.catch(() => {});
  if (detail) {
    const mx = mixingRead && (await mixingRead);
    if (mx?.ok) {
      const p = mx.data as MixingProfile;
      src = await laid(true);
      // Each storm kept where the face draws it (its own place for the day, as giant-detail.ts reads it), not along
      // its coarse track, which put Jupiter's great oval 34° from where it is drawn and dropped it (AC-ProArt, 4 Dec).
      const storms = liveSystems({ day, systems: [...detail.systems] } as WeatherMap).map((x) => ({ lat_deg: x.lat_deg, lon_deg: x.lon_deg, size_km: x.size_km, aspect: (x as WeatherSystem & { aspect?: number }).aspect ?? 1 }));
      mixed = await mixedFaceOff(src.tex, p, p.radius_m, storms);
      look = over(src, mixed);
      look.said = [...look.said, "Its old cloud is drawn mixed: each band in its own mean colour, spread as far as its eddies carry it and stopped where a jet holds."];
    } else look = over(await laid(false));
  }
  if (at_s !== undefined) look.at_s = at_s;
  // The winds that carry its cloud and the face they carry, for the folds and the still alike: asked for once.
  let carried: Promise<{ table: CarryTable; face: TrueTexture } | null> | undefined;
  const carry = () =>
    (carried ??= (async () => {
      const ct = await (carryRead ?? k.weather({ want: "carry", ...dated }, asPicture));
      return ct.ok ? { table: ct.data as CarryTable, face: (src ?? (await laid(true))).tex } : null;
    })());
  // The stirred still (WS5): the same face with no winding or curls, carried back along the kernel's winds on a GPU
  // of its own; the view shows the face above until it comes. Only where a page can make a GPU (never in node).
  // Settling happens only in a page (never in node, where nothing is drawn); asked for by name, the folds run anywhere.
  const key = `${system}|${body}|${at_s ?? "now"}|${opts.detail_px ?? "-"}`;
  if (detail && (mode === "folds" || (mode === "settle" && typeof document !== "undefined"))) {
    // The folds (JB6): the face folded by its eddies acting in turn, on a GPU of its own or on the processor.
    const folds = (async () => {
      const { keptFolds, foldFace } = await import("./stirred-folds-runner.ts");
      const have = keptFolds(key);
      if (have) return have;
      const c = await carry();
      return c && foldFace(key, c.face, c.table, mixed);
    })().catch(() => null);
    if (mode === "folds") look.stirred = folds;
    else look.stirredSoon = folds;
  }
  if (detail && (mode === "trace" || (mode === "settle" && !opts.quick)) && typeof document !== "undefined") {
    // Settling, the traced still waits for the folds, so the two never hold the GPU at once and the quick one comes
    // first.
    const before = look.stirredSoon ?? Promise.resolve(null);
    look.stirred = (async () => {
      const { keptStill, stirFace } = await import("./stirred-runner.ts");
      const { deviceSlow } = await import("./stir-pace.ts");
      const have = keptStill(key);
      if (have) return have;
      await before;
      if (deviceSlow()) return null;
      const c = await carry();
      // The old cloud's share is read from the mixed face (JB3), the young cloud's from the face itself.
      return c && stirFace(key, c.face, c.table, mixed);
    })().catch(() => null);
  }
  // A giant read closer carries its storms where the face draws them (JB7: the GPU rolls each whole); otherwise only a
  // view that carries the bands asks for them (the size comparison), and the rest skip the kernel call.
  if (look.flow && detail) look.flow.storms = liveSystems({ day, systems: [...detail.systems] } as WeatherMap).map((x) => ({ lat_deg: x.lat_deg, lon_deg: x.lon_deg, size_km: x.size_km, aspect: (x as WeatherSystem & { aspect?: number }).aspect ?? 1 }));
  else if (look.flow && opts.storms) {
    // The storms, so each is carried as one piece as the bands slide (VP-A1).
    const live = detail?.systems ?? (await (async () => {
      const sy = await k.weather({ want: "systems", system, body, ...(at_s !== undefined ? { at_s } : {}), day });
      return sy.ok ? (sy.data as WeatherSystem[]) : [];
    })());
    look.flow.storms = liveSystems({ day, systems: [...live] } as WeatherMap).map((x) => ({ ...stormAt(x, day), size_km: x.size_km }));
  }
  return look;
}

/**
 * A world's cloud decks alone at a date (PQ-CL2): the kernel's weather field for `at_s` (absolute seconds, as the
 * kernel counts them) laid out as `withAir` lays them, for a key picture the GPU rolls from during Play. `at_clock_s`
 * is the same moment on the picture's clock (seconds since the campaign's epoch), kept with it. Null when the field
 * cannot be read or holds no decks.
 */
export async function readCloudDecks(k: FaceReader, system: string, body: string, at_s: number, at_clock_s: number, width = 128, height = 64): Promise<CloudDecks | null> {
  const air = await readAirTiles(k, system, body, { at_s, day: at_s / constant("day"), n: AIR_N_GROUND });
  if (!air.ok) return null;
  const colours = sheetColours(await readSheetSubstances(k), await readCloudRows(k));
  const ground: TrueTexture = { width, height, data: new Uint8Array(width * height * 4), mean: [0, 0, 0] };
  const d = withAir(ground, air.tiles, colours, null, `${system}|${body}`, at_s).clouds?.decks;
  if (!d) return null;
  // RC3: what carries this picture from its date, the kernel's flow (the same the kernel carried the day's cloud by):
  // its rows' wind for each deck, and its storms for the GPU's folds (gpu-cloud-decks.ts, deck-folds.ts).
  const ct = await k.weather({ want: "carry", system, body, at_s, day: at_s / constant("day") });
  const flow = ct.ok && Array.isArray((ct.data as FlowTable).u_m_s) && typeof (ct.data as FlowTable).layer_rise === "number" ? (ct.data as FlowTable) : null;
  return { ...d, ...(flow ? { flow, zonal: flowRows(flow, height) } : {}), at_s: at_clock_s };
}

// ------------------------------------------------------------------ the gas above the decks

/** The weather climate's conditions this needs: the world's gases (mole fractions), its reference pressure and temperature. */
export interface AirConditions {
  gases?: Record<string, number>;
  pressure_bar?: number;
  t_surface_k?: number;
  gravity_m_s2?: number;
  mean_molar_kg?: number;
}

/** Gases the sheet gives visible absorption rows for (ND2): only these tint the light. Read by id, so a new row only needs its id here. */
export const ABSORBING_GASES = ["ch4", "na", "k"] as const;

/**
 * The gas over the decks as one passage for `light_through_gas` (ND2), as the light thread set it out: one layer from
 * the reference level up, each absorbing gas at n = p x / (k T) over one scale height H = k T / (m g), so its column is
 * x p / (m g); the light goes down and back up (path factor 2). Null when the world has no absorbing gas or the
 * numbers to place it. Boltzmann's and Avogadro's constants and the bar are the sheet's.
 */
export function gasAbove(address: string, c: AirConditions): Record<string, unknown> | null {
  const k = { boltzmann: constant("k_B"), avogadro: constant("N_A") };
  const p = (c.pressure_bar ?? 0) * sheetUnitFactor("bar");
  const t = c.t_surface_k ?? 0;
  const g = c.gravity_m_s2 ?? 0;
  const m = (c.mean_molar_kg ?? 0) / k.avogadro;
  if (!(p > 0 && t > 0 && g > 0 && m > 0)) return null;
  const h = (k.boltzmann * t) / (m * g);
  const gases = ABSORBING_GASES.filter((id) => (c.gases?.[id] ?? 0) > 0).map((id) => ({ gas: id, number_density_m3: (p * c.gases![id]!) / (k.boltzmann * t) }));
  if (!gases.length) return null;
  return { address, layers: [{ t_k: t, path_m: h, gases }], path_factor: 2 };
}

/** A passage's result as the light thread's op returns it: colours in and out (linear sRGB scaled to its brightest, and XYZ). */
export interface GasColours {
  colour_in: { xyz: number[]; linear_srgb: number[] };
  colour_out: { xyz: number[]; linear_srgb: number[] };
}

/**
 * What the gas does to light, as a factor per channel (linear RGB): the colour's change from the op's colours in and
 * out, scaled so its brightness is the eye's Y out over Y in. Rec. 709 luminance weights, as weather.ts uses.
 */
export function gasTint(r: GasColours): Rgb {
  const yIn = r.colour_in.xyz[1] ?? 0;
  const yOut = r.colour_out.xyz[1] ?? 0;
  if (!(yIn > 0)) return [1, 1, 1];
  const t = [0, 1, 2].map((ch) => {
    const a = r.colour_in.linear_srgb[ch] ?? 0;
    return a > 0 ? (r.colour_out.linear_srgb[ch] ?? 0) / a : 0;
  });
  const lum = 0.2126 * t[0]! + 0.7152 * t[1]! + 0.0722 * t[2]!;
  const s = lum > 0 ? yOut / yIn / lum : 0;
  return [t[0]! * s, t[1]! * s, t[2]! * s];
}

export const AIR_REFS = [
  { what: "Reflectance of a scattering layer, two-stream, and layers combined by the adding method", cite: "Bohren 1987, Am. J. Phys. 55, 524", url: "https://doi.org/10.1119/1.15109" },
] as const;
