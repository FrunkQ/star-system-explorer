// Stars drawn from their physics (R5a): a limb-darkened photosphere in the
// star's own colour, spots where the activity cycle puts them, and the corona
// in X-rays. The numbers come from the kernel: effective temperature, radius,
// mass and age from the system's facts, and spot coverage, cycle phase, X-ray
// power, spin and flares from the light track's `read_activity` (O10). This
// file turns them into pixels; where it has to choose something the kernel
// does not publish (spot places, spot temperature, coronal temperature) the
// choice is named here and in docs/fudges.md.
import { constant, planck, thermalColour, type LightLeft, type ViewBand } from "../../ui-contract/src/index.ts";
import { srgb255 } from "./srgb.ts";

export const STAR_REFERENCES = [
  { text: "Eddington, A. S. (1926). The Internal Constitution of the Stars. Cambridge University Press (grey atmosphere limb darkening, I(mu)/I(1) = (2 + 3 mu) / 5).", url: "https://archive.org/details/internalconstitu0000eddi" },
  { text: "Mihalas, D. (1978). Stellar Atmospheres, 2nd ed. W. H. Freeman (the grey atmosphere's T^4 = (3/4) Teff^4 (tau + 2/3); the Eddington-Barbier relation I(mu) = S(tau = mu)).", url: "https://ui.adsabs.harvard.edu/abs/1978stat.book.....M" },
  { text: "Hathaway, D. H. (2015). The Solar Cycle. Living Reviews in Solar Physics 12, 4 (Sporer's law: spots start near 25 to 30 degrees and drift to about 8 degrees).", doi: "10.1007/lrsp-2015-4" },
  { text: "Berdyugina, S. V. (2005). Starspots: a key to the stellar dynamo. Living Reviews in Solar Physics 2, 8 (spot temperature contrasts; polar spots on active stars).", doi: "10.12942/lrsp-2005-8" },
  { text: "Aschwanden, M. J. (2005). Physics of the Solar Corona. Springer (hydrostatic scale height kT/(mu m_H g); optically thin emission measure).", doi: "10.1007/3-540-30766-4" },
  { text: "Nordlund, A., Stein, R. F. and Asplund, M. (2009). Solar Surface Convection. Living Reviews in Solar Physics 6, 2 (granules: bright hot upflows in dark cool lanes).", doi: "10.12942/lrsp-2009-2" },
  { text: "Wedemeyer-Bohm, S. and Rouppe van der Voort, L. (2009). On the continuum intensity distribution of the solar photosphere. A&A 503, 225 (granulation rms intensity contrast about 14% at 630 nm, Hinode).", doi: "10.1051/0004-6361/200911983" },
  { text: "Chiavassa, A. et al. (2010). Radiative hydrodynamics simulations of red supergiant stars II. A&A 515, A12 (Betelgeuse: a few giant convective cells).", doi: "10.1051/0004-6361/200913907" },
];

const K_B = constant("k_B");
const M_H = 1.6735575e-27;
const G = constant("G");
/** Spot umbra this much cooler than the photosphere (Berdyugina 2005: about 2000 K in G0 stars, falling to 200 K in M4). Stand-in. */
export const SPOT_DELTA_K = 1700;
/** Coronal temperature (quiet Sun 1 to 2 MK). Stand-in until the kernel publishes one. */
export const CORONA_K = 1.5e6;
/**
 * Granule temperature spread, as a share of the surface temperature (rms). Set so the Sun's granulation has
 * the observed rms intensity contrast of about 14% in green light (Wedemeyer-Bohm and Rouppe van der Voort
 * 2009): dI/I = x dT/T with x = hc / (lambda k T) about 4.5 at 550 nm, so dT/T = 0.031 (about 180 K).
 * The same share is used for every star; the kernel publishes sizes and speeds, not contrasts. Stand-in.
 */
export const GRANULE_DT = 0.031;
/** Smallest granule, in pixels across, worth drawing; below it the pattern averages out to the plain disc. */
export const GRANULE_MIN_PX = 6;
/** Most cells drawn over a whole star. */
const GRANULE_MAX = 60000;
const HC_K = 0.014387769;
/** Wavelengths for the red, green and blue channels, metres. */
const RGB_M = [610e-9, 550e-9, 465e-9] as const;

/** Grey-atmosphere limb darkening (Eddington): intensity at mu = cos(angle from disc centre) over the centre's. */
export const limbDarkening = (mu: number) => (2 + 3 * Math.max(0, mu)) / 5;

/**
 * Limb darkening in one colour (Eddington-Barbier in the same grey atmosphere): the light leaving at mu is the
 * Planck light at the depth tau = mu, where T^4 = (3/4) Teff^4 (tau + 2/3); over the centre's. Bluer light falls
 * further toward the limb than redder, and the Sun's green limb comes out near a third of its centre, as observed;
 * the grey law above is this summed over all colours. Drawing-side physics for now (fudge register: to move into a
 * kernel table through the bake seam).
 */
export function limbDarkeningAt(mu: number, lambda_m: number, teff_k: number): number {
  const t = (m: number) => teff_k * (0.75 * (Math.max(0, m) + 2 / 3)) ** 0.25;
  const x = (m: number) => HC_K / (lambda_m * t(m));
  return Math.expm1(x(1)) / Math.expm1(x(mu));
}

/** Steps across mu for the drawing's limb tables (one per channel, made once a picture). */
const LIMB_STEPS = 256;

export interface Spot {
  lat_deg: number;
  lon_deg: number;
  /** Angular radius on the star, degrees. */
  radius_deg: number;
}

/** A small deterministic generator (mulberry32) from a text key: the same star and cycle draw the same spots. */
function rng(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Spots covering `coverage` of the surface. With a cycle, they sit in two
 * belts whose mean latitude follows Sporer's law, from 28 degrees at cycle
 * minimum to 8 degrees at the next (Hathaway 2015). Without a cycle (saturated
 * stars) they spread up to high latitudes, as on very active stars
 * (Berdyugina 2005). Places and sizes are drawn from the star's address and
 * the cycle number: the kernel publishes coverage, not maps.
 */
export function spotsFor(address: string, coverage: number, cycle: { phase: number; number: number } | null): Spot[] {
  if (!(coverage > 0)) return [];
  const r = rng(`${address}|${cycle ? cycle.number : "sat"}`);
  const n = Math.max(1, Math.min(48, Math.round(coverage / 0.0004)));
  const each = coverage / n;
  const out: Spot[] = [];
  for (let i = 0; i < n; i++) {
    const size = each * (0.4 + 1.2 * r());
    const radius_deg = (Math.acos(1 - 2 * size) * 180) / Math.PI;
    const hemi = r() < 0.5 ? -1 : 1;
    const lat = cycle ? 28 - 20 * cycle.phase + (r() - 0.5) * 10 : 15 + r() * 60;
    out.push({ lat_deg: hemi * Math.max(2, lat), lon_deg: r() * 360, radius_deg });
  }
  return out;
}

/** Coronal scale height in stellar radii: kT / (mu m_H g) with mu = 0.6 (ionised solar mix). */
export function coronaScaleHeight(mass_kg: number, radius_m: number, t_k = CORONA_K): number {
  const g = (G * mass_kg) / (radius_m * radius_m);
  return (K_B * t_k) / (0.6 * M_H * g) / radius_m;
}

/** The kernel's surface convection for a star (read_activity, O10), the parts the picture uses. */
export interface Convection {
  /** Pressure scale height at the photosphere, metres (kT / μ m_H g). */
  pressure_scale_height_m?: number;
  granule_size_m: number;
  granule_lifetime_s: number;
  supergranule_size_m: number;
  supergranule_lifetime_s: number;
  speed_m_s: number;
  sound_speed_m_s: number;
  granules_across: number;
  network_cells: number;
}

/** Granule cells over the whole star: centres on the unit sphere, with a lookup grid. */
export interface Granules {
  n: number;
  /** Mean spacing between neighbouring centres, as a chord on the unit sphere. */
  spacing: number;
  pts: Float64Array;
  grid: Map<number, number[]>;
  cell: number;
  /** Mean and spread of the raw pattern, so the picture's mean light equals the plain disc's. */
  mean: number;
  rms: number;
  /** Each cell's strength now, 0 to 1 (star-churn.ts: a cell rises, domes and fades over its life); left out, all 1. */
  amp?: Float64Array;
  /** How far each cell is pushed back from its ground, as a chord: a cell on its way in or out as the star's count of
   * cells changes holds less of the surface, down to none (star-churn.ts). Left out, all 0. */
  back?: Float64Array;
  /** How soft its cells are drawn, 0 crisp lanes to 1 glows that run together (`softness`). */
  soft: number;
}

/** How many granules cover a star with `across` granules over its diameter: the sphere's area over a hexagon's. */
export const granuleCount = (across: number) => Math.round((Math.PI * across * across) / (Math.sqrt(3) / 2));

/**
 * Whether a disc `disc_px` across shows granules (`across` over the diameter): each must be at least
 * GRANULE_MIN_PX wide on the screen, and the star must not need more than GRANULE_MAX cells.
 */
export const granulesShow = (across: number, disc_px: number) => across > 0 && disc_px / across >= GRANULE_MIN_PX && granuleCount(across) <= GRANULE_MAX;

/**
 * How much of their contrast granules are drawn with, 0 to 1: none where they are too small to show (`granulesShow`),
 * all of it once each is half as wide again as the least that shows, so cells come up out of a star that grows on the
 * screen instead of appearing at once.
 */
export function granulesShown(across: number, disc_px: number): number {
  if (!granulesShow(across, disc_px)) return 0;
  const u = Math.min(1, (disc_px / across / GRANULE_MIN_PX - 1) / 0.5);
  return u * u * (3 - 2 * u);
}

const gkey = (i: number, j: number, k: number) => (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512);

/**
 * Granule centres for a star at one generation of cells. Cells live `granule_lifetime_s`, so a new
 * generation (a new `epoch`) is a fresh set; the same star and epoch always give the same cells. Centres
 * are a Fibonacci lattice, jittered by a share of the spacing so they read as convection, not a grid.
 */
export function granulesFor(address: string, across: number, epoch: number): Granules {
  const n = Math.max(12, granuleCount(across));
  const r = rng(`${address}|granules|${epoch}`);
  const spacing = Math.sqrt((4 * Math.PI) / n) * 1.07;
  const pts = new Float64Array(n * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const turn = r() * 2 * Math.PI;
  for (let i = 0; i < n; i++) {
    let z = 1 - (2 * (i + 0.5)) / n;
    let phi = i * golden + turn;
    // Jitter: up to about 0.35 of a cell in each direction.
    z = Math.max(-1, Math.min(1, z + (r() - 0.5) * 1.0 * (spacing * Math.sqrt(Math.max(0, 1 - z * z)) || spacing)));
    phi += ((r() - 0.5) * 1.0 * spacing) / Math.max(0.05, Math.sqrt(Math.max(0, 1 - z * z)));
    const q = Math.sqrt(Math.max(0, 1 - z * z));
    pts[i * 3] = q * Math.cos(phi);
    pts[i * 3 + 1] = z;
    pts[i * 3 + 2] = q * Math.sin(phi);
  }
  return finishGranules(n, spacing, pts);
}

/** A set of cell centres made ready to draw: the lookup grid, and the pattern's mean and spread from a fixed sample. */
export function finishGranules(n: number, spacing: number, pts: Float64Array, amp?: Float64Array, back?: Float64Array, soft = softness(spacing)): Granules {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const cell = spacing * 1.5;
  const grid = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const k = gkey(Math.floor(pts[i * 3]! / cell), Math.floor(pts[i * 3 + 1]! / cell), Math.floor(pts[i * 3 + 2]! / cell));
    const b = grid.get(k);
    if (b) b.push(i);
    else grid.set(k, [i]);
  }
  const g: Granules = { n, spacing, pts, grid, cell, mean: 0, rms: 1, soft, ...(amp ? { amp } : {}), ...(back ? { back } : {}) };
  // The raw pattern's mean and spread, from a fixed sample of the sphere.
  let s1 = 0;
  let s2 = 0;
  const m = 4000;
  for (let i = 0; i < m; i++) {
    const z = 1 - (2 * (i + 0.5)) / m;
    const q = Math.sqrt(1 - z * z);
    const v = granulePattern(g, q * Math.cos(i * golden), z, q * Math.sin(i * golden));
    s1 += v;
    s2 += v * v;
  }
  g.mean = s1 / m;
  g.rms = Math.sqrt(Math.max(1e-9, s2 / m - g.mean * g.mean));
  return g;
}

/** A soft cell's glow: its spread, as a share of the cell spacing. Stand-in, by eye. */
const SOFT_CELL = 0.34;
/**
 * How soft the cells are drawn, 0 to 1, by how much of the star one of them covers. Cells far too small to tell apart
 * keep crisp lanes; where a cell is a tenth of the star it is a glow that runs into its neighbours, for the light of a
 * giant leaves over a depth that is itself a few hundredths of the star, and no line on it is drawn sharp. Granules
 * only: the lanes between a giant's few huge cells (churningBigCells) are far wider than that depth, and stay. Stand-in.
 */
const softness = (spacing: number) => {
  const u = Math.max(0, Math.min(1, (spacing - 0.03) / 0.08));
  return u * u * (3 - 2 * u);
};

/**
 * The raw granulation pattern at a point on the unit sphere: bright, domed cell interiors (hot upflow)
 * falling to dark lanes where two cells meet (cool downflow), from the two nearest centres.
 */
function granulePattern(g: Granules, x: number, y: number, z: number): number {
  const soft = g.soft;
  const spread = -0.5 / (SOFT_CELL * g.spacing) ** 2;
  let glow = 0;
  let f1 = Infinity;
  let f2 = Infinity;
  let near = -1;
  const i0 = Math.floor(x / g.cell);
  const j0 = Math.floor(y / g.cell);
  const k0 = Math.floor(z / g.cell);
  for (let i = i0 - 1; i <= i0 + 1; i++)
    for (let j = j0 - 1; j <= j0 + 1; j++)
      for (let k = k0 - 1; k <= k0 + 1; k++) {
        const b = g.grid.get(gkey(i, j, k));
        if (!b) continue;
        for (const p of b) {
          const dx = x - g.pts[p * 3]!;
          const dy = y - g.pts[p * 3 + 1]!;
          const dz = z - g.pts[p * 3 + 2]!;
          let d2 = dx * dx + dy * dy + dz * dz;
          if (g.back && g.back[p]! > 0) d2 = (Math.sqrt(d2) + g.back[p]!) ** 2;
          if (soft > 0) glow += (g.amp ? 0.35 + 0.65 * g.amp[p]! : 1) * Math.exp(d2 * spread);
          if (d2 < f1) {
            f2 = f1;
            f1 = d2;
            near = p;
          } else if (d2 < f2) f2 = d2;
        }
      }
  if (soft === 1) return glow;
  if (!Number.isFinite(f2)) return 0.5;
  // Lanes take about a third of a cell, rising smoothly into a domed, brightest-in-the-middle cell.
  const a = Math.min(1, Math.sqrt(f1) / (0.75 * g.spacing));
  const u = Math.min(1, (Math.sqrt(f2) - Math.sqrt(f1)) / (0.45 * g.spacing));
  const lane = u * u * (3 - 2 * u);
  // A cell being born or fading is a weaker dome: its upflow is not yet, or no longer, at full strength.
  const k = g.amp && near >= 0 ? g.amp[near]! : 1;
  const sharp = lane * (1 - 0.7 * a * a) * (0.35 + 0.65 * k);
  return soft > 0 ? sharp + soft * (glow - sharp) : sharp;
}

/** The granulation as a temperature change at a point on the star, kelvin (mean zero over the star). */
export function granuleDeltaT(g: Granules, teff_k: number, x: number, y: number, z: number): number {
  return ((granulePattern(g, x, y, z) - g.mean) / g.rms) * GRANULE_DT * teff_k;
}

/**
 * A flare's white-light patch (star-events.ts, from the kernel's light description): its angular radius on the star,
 * how much brighter than the photosphere it is in each channel at its peak, and its light now over its peak.
 */
export interface FlarePatch {
  radius_deg: number;
  contrast: number[];
  k: number;
}

export interface StarDraw {
  teff_k: number;
  /** What its own air lets out of its glow (ui-contract `LightLeft`); left out, all of it. */
  left?: LightLeft | undefined;
  spots: Spot[];
  /** Central meridian longitude, degrees (the star turns under the viewer). */
  lon_deg: number;
  /** Tilt of the pole towards the viewer, degrees. */
  lat_deg: number;
  /** The bands a star face is drawn in: two of the sheet's view bands (ui-contract `ViewBand`). */
  light: Extract<ViewBand, "visible" | "xray">;
  /** Coronal scale height in stellar radii (X-ray view). */
  corona_h: number;
  /** Flares going on now: where and how bright (peak power over the star's X-ray power). */
  flares?: { lat_deg: number; lon_deg: number; strength: number; patch?: FlarePatch }[];
  /** Granule cells (from granulesFor), drawn in visible light when the disc resolves them. */
  granules?: Granules | null;
  /**
   * The cells' share of their full contrast in this picture (star-churn.ts `granuleBlur`): a picture that stands for
   * more than a cell's life averages several generations, as a long exposure does. Left out, 1.
   */
  granuleContrast?: number;
  /**
   * The larger cells (star-churn.ts `churningBigCells`, the kernel's supergranule scale) and their temperature contrast
   * as a share of the surface temperature (`bigCellContrast`): on a red supergiant a few cells as wide as the star.
   * Drawn in visible light over the granules; left out, none.
   */
  bigCells?: { granules: Granules; dt: number } | null;
  /** The finer stirring inside the granules (star-churn.ts `finerCells`), each size at its share of their contrast. */
  finer?: { granules: Granules; share: number }[] | null;
  /**
   * How far the cells lift and drop the limb, in stellar radii per standard deviation of the pattern (star-churn.ts
   * `limbLumps`, from the pressure scale height). Seen only where it reaches a pixel: on giants. Left out, a round limb.
   */
  lumps?: number;
  /** The air's pressure scale height in stellar radii: the limb fades over it. Seen where it reaches a pixel: on giants. Left out, a clean limb. */
  haze?: number;
}

/** Most the limb is lifted, in stellar radii per standard deviation; twice this must fit in the square round the disc. */
export const LUMP_MAX = 0.04;

/** Most the limb's fade is stretched, stellar radii a scale height: three of them fit in the square round the disc. */
export const HAZE_MAX = 0.025;

/** Readings along a grazing line of sight, for a giant's uneven edge. */
const LIMB_SAMPLES = 9;
/** Where on the disc the edge's lift begins to be felt, stellar radii. */
const LIMB_FROM = 0.6;

const decode = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Unit vector on the star for latitude and longitude, turned to the viewer's frame (z towards the viewer). */
function toView(lat: number, lon: number, cLat: number, cLon: number): [number, number, number] {
  const la = (lat * Math.PI) / 180;
  const lo = ((lon - cLon) * Math.PI) / 180;
  const x = Math.cos(la) * Math.sin(lo);
  const y0 = Math.sin(la);
  const z0 = Math.cos(la) * Math.cos(lo);
  const t = (cLat * Math.PI) / 180;
  return [x, y0 * Math.cos(t) - z0 * Math.sin(t), y0 * Math.sin(t) + z0 * Math.cos(t)];
}

/** A point on the visible disc (x right, y up, z towards the viewer) back to the star's own frame: the inverse of toView. */
function toStar(x: number, y: number, z: number, cLat: number, cLon: number): [number, number, number] {
  const t = (cLat * Math.PI) / 180;
  const y0 = y * Math.cos(t) + z * Math.sin(t);
  const z0 = -y * Math.sin(t) + z * Math.cos(t);
  const lo = (cLon * Math.PI) / 180;
  // Star frame used by granulesFor: x and z in the equator, y to the pole; longitude turns about y.
  return [x * Math.cos(lo) + z0 * Math.sin(lo), y0, -x * Math.sin(lo) + z0 * Math.cos(lo)];
}

/**
 * Draw a star into RGBA pixels, `size` across, the disc filling `disc` of
 * that (the rest shows the corona in X-rays). Visible: the photosphere's
 * colour from its temperature, darkened to the limb, spots by their own
 * blackbody at each channel. X-ray: the optically thin corona's emission
 * measure along each line of sight (a hydrostatic shell), brighter over active
 * regions, on a mapped colour scale.
 */
export function drawStar(out: { width: number; data: Uint8ClampedArray }, s: StarDraw, disc = 0.8): void {
  const n = out.width;
  const d = out.data;
  const R = (n / 2) * disc;
  const c = n / 2;
  const base = (thermalColour(s.teff_k, s.left).match(/[0-9a-f]{2}/gi) ?? ["ff", "ff", "ff"]).map((h) => decode(parseInt(h, 16) / 255));
  const spotT = Math.max(1000, s.teff_k - SPOT_DELTA_K);
  const spotRatio = RGB_M.map((l) => planck(l, spotT) / planck(l, s.teff_k));
  const spots = s.spots.map((p) => {
    const ru = (p.radius_deg * Math.PI) / 180;
    const rp = ru * 1.8;
    // Sines of the edges' angles: near an edge, (cos angle - cos edge) / sin edge is how far inside it the point is.
    return { v: toView(p.lat_deg, p.lon_deg, s.lat_deg, s.lon_deg), cosr: Math.cos(ru), pen: Math.cos(rp), sinr: Math.max(1e-6, Math.sin(ru)), sinp: Math.max(1e-6, Math.sin(rp)) };
  });
  const pixelDeg = (180 / Math.PI) * (1 / Math.max(1, R));
  const flares = (s.flares ?? []).map((f) => {
    const drawn = f.patch ? Math.max(f.patch.radius_deg, pixelDeg) : 0;
    const cap = (deg: number) => 1 - Math.cos((deg * Math.PI) / 180);
    return { v: toView(f.lat_deg, f.lon_deg, s.lat_deg, s.lon_deg), k: f.strength, patch: f.patch, patchCos: Math.cos((drawn * Math.PI) / 180), patchShare: f.patch ? cap(f.patch.radius_deg) / Math.max(1e-12, cap(drawn)) : 0 };
  });
  const H = Math.max(0.01, s.corona_h);
  // Granules change each channel by d(ln B)/d(ln T) = x / (1 - e^-x), x = hc / (lambda k T): linear in dT, so the
  // disc's mean light is the plain disc's.
  const gran = s.light === "visible" ? (s.granules ?? null) : null;
  const finer = gran ? (s.finer ?? []) : [];
  // The measured contrast is of all the sizes a picture shows, so finer ones share it with the granules.
  const contrast = Math.max(0, Math.min(1, s.granuleContrast ?? 1)) / Math.sqrt(finer.reduce((sum, f) => sum + f.share * f.share, 1));
  const big = s.light === "visible" && s.bigCells && s.bigCells.dt > 0 ? s.bigCells : null;
  const lump = gran ? Math.min(LUMP_MAX, Math.max(0, s.lumps ?? 0)) : 0;
  const lumpy = lump * R >= 0.25;
  // The edge seen is the pile-up of all the cells a grazing line of sight passes, as far either side of the limb as the
  // curve hides one scale height: a few big cells lift it in lumps, many small ones even out. One reading a dot round it.
  let limb: Float64Array | null = null;
  if (lumpy) {
    limb = new Float64Array(Math.max(64, Math.ceil(2 * Math.PI * R)));
    const arc = Math.sqrt(2 * lump);
    for (let i = 0; i < limb.length; i++) {
      const w = (i / limb.length) * 2 * Math.PI;
      let sum = 0;
      for (let k = 0; k < LIMB_SAMPLES; k++) {
        const f = arc * ((2 * k) / (LIMB_SAMPLES - 1) - 1);
        const [lx, ly, lz] = toStar(Math.cos(w) * Math.cos(f), Math.sin(w) * Math.cos(f), Math.sin(f), s.lat_deg, s.lon_deg);
        sum += granuleDeltaT(gran!, 1, lx, ly, lz) / GRANULE_DT;
      }
      limb[i] = lump * Math.max(-2, Math.min(2, sum / LIMB_SAMPLES));
    }
  }
  const haze = s.light === "visible" && (s.haze ?? 0) * R >= 0.5 ? Math.min(HAZE_MAX, s.haze!) : 0;
  const hazeEnd = 1 / disc;
  const limbTable = RGB_M.map((l) => Float64Array.from({ length: LIMB_STEPS + 1 }, (_, i) => limbDarkeningAt(i / LIMB_STEPS, l, s.teff_k)));
  const limbAt = (tab: Float64Array, mu: number) => {
    const f = mu * LIMB_STEPS;
    const i = Math.min(LIMB_STEPS - 1, Math.floor(f));
    return tab[i]! + (f - i) * (tab[i + 1]! - tab[i]!);
  };
  const rim0 = srgb255(base[0]! * limbTable[0]![0]!);
  const rim1 = srgb255(base[1]! * limbTable[1]![0]!);
  const rim2 = srgb255(base[2]! * limbTable[2]![0]!);
  const slope = RGB_M.map((l) => {
    const x = HC_K / (l * s.teff_k);
    return x / (1 - Math.exp(-x)) / s.teff_k;
  });
  for (let py = 0; py < n; py++) {
    for (let px = 0; px < n; px++) {
      const o = (py * n + px) * 4;
      let x = (px + 0.5 - c) / R;
      let y = -(py + 0.5 - c) / R;
      let b2 = x * x + y * y;
      let b = Math.sqrt(b2);
      let r = 0;
      let g = 0;
      let bl = 0;
      let a = 0;
      if (s.light === "visible") {
        // A lumpy limb (giants): the edge at this bearing lifted or dropped by the cell under it, the disc scaled to it.
        let rl = 1;
        if (limb && b > LIMB_FROM) {
          const at = ((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * limb.length;
          const i = Math.floor(at) % limb.length;
          const lift = limb[i]! + (at - Math.floor(at)) * (limb[(i + 1) % limb.length]! - limb[i]!);
          // The whole lift at the edge and none well inside it, so no seam shows on the face.
          const u = Math.min(1, (b - LIMB_FROM) / (1 - LIMB_FROM));
          rl = 1 + lift * u * u * (3 - 2 * u);
        }
        if (b >= rl && haze > 0) {
          // Past the limb a giant's air thins over its scale height: its depth along the line of sight falls by e each
          // scale height, so what it lets through is exp(-depth), 1 at the limb. It ends where the square does.
          const past = (b - rl) / haze;
          const end = Math.max(0, Math.min(1, (hazeEnd - b) / (0.35 * (hazeEnd - 1))));
          const cover = (1 - Math.exp(-Math.exp(-past))) * end;
          d[o] = rim0;
          d[o + 1] = rim1;
          d[o + 2] = rim2;
          d[o + 3] = Math.round(255 * cover);
          continue;
        }
        if (b >= rl) {
          // Clear, in the limb's own colour, so a filtered edge blends toward the limb and never toward black.
          d[o] = rim0;
          d[o + 1] = rim1;
          d[o + 2] = rim2;
          d[o + 3] = 0;
          continue;
        }
        const edgeB = b;
        if (rl !== 1) {
          x /= rl;
          y /= rl;
          b2 = x * x + y * y;
          b = Math.sqrt(b2);
        }
        const mu = Math.sqrt(1 - b2);
        const ld0 = limbAt(limbTable[0]!, mu);
        const ld1 = limbAt(limbTable[1]!, mu);
        const ld2 = limbAt(limbTable[2]!, mu);
        // Each channel's share of the plain disc's light here (three numbers, not an array: this runs per pixel).
        let f0 = 1;
        let f1 = 1;
        let f2 = 1;
        if (gran || big) {
          const [sx, sy, sz] = toStar(x, y, mu, s.lat_deg, s.lon_deg);
          let dT = gran ? contrast * granuleDeltaT(gran, s.teff_k, sx, sy, sz) : 0;
          for (const f of finer) dT += contrast * f.share * granuleDeltaT(f.granules, s.teff_k, sx, sy, sz);
          if (big) dT += ((granulePattern(big.granules, sx, sy, sz) - big.granules.mean) / big.granules.rms) * big.dt * s.teff_k;
          f0 = Math.max(0, 1 + slope[0]! * dT);
          f1 = Math.max(0, 1 + slope[1]! * dT);
          f2 = Math.max(0, 1 + slope[2]! * dT);
        }
        // Each spot's umbra and penumbra, their edges spread over one pixel of the face (an edge between two pixels is
        // shared by both, as a camera's would be), so a spot is not stair-stepped; the darkest cover wins.
        let wu = 0;
        let wp = 0;
        if (spots.length) {
          // A pixel's angle on the star here: 1/R at the middle, longer toward the limb as the surface turns away.
          const pix = 1 / (Math.max(1, R) * Math.max(0.1, mu));
          for (const sp of spots) {
            const cosang = x * sp.v[0] + y * sp.v[1] + mu * sp.v[2];
            if (cosang <= sp.pen - sp.sinp * pix) continue;
            const p = Math.min(1, Math.max(0, 0.5 + (cosang - sp.pen) / sp.sinp / pix));
            const u = Math.min(1, Math.max(0, 0.5 + (cosang - sp.cosr) / sp.sinr / pix));
            if (p > wp) wp = p;
            if (u > wu) wu = u;
          }
        }
        if (wp > 0) {
          // Photosphere, penumbra (halfway to the umbra's light) and umbra, by how much of the pixel each covers.
          const k0 = 1 - wp;
          const kp = wp - wu;
          f0 = f0 * k0 + (0.5 + 0.5 * spotRatio[0]!) * kp + spotRatio[0]! * wu;
          f1 = f1 * k0 + (0.5 + 0.5 * spotRatio[1]!) * kp + spotRatio[1]! * wu;
          f2 = f2 * k0 + (0.5 + 0.5 * spotRatio[2]!) * kp + spotRatio[2]! * wu;
        }
        for (const fl of flares) {
          const cosang = x * fl.v[0] + y * fl.v[1] + mu * fl.v[2];
          if (fl.patch) {
            // The kernel's patch, drawn at least a pixel wide with its light spread to keep the same power.
            if (cosang > fl.patchCos) {
              const q = fl.patch.k * fl.patchShare;
              f0 += q * (fl.patch.contrast[0]! - 1);
              f1 += q * (fl.patch.contrast[1]! - 1);
              f2 += q * (fl.patch.contrast[2]! - 1);
            }
          } else if (cosang > 0.995) {
            const q = Math.min(3, fl.k);
            f0 += q;
            f1 += q;
            f2 += q;
          }
        }
        r = base[0]! * ld0 * f0;
        g = base[1]! * ld1 * f1;
        bl = base[2]! * ld2 * f2;
        a = 1;
        // Soft rim (pixel coverage).
        a = haze > 0 ? 1 - Math.exp(-Math.exp((rl - edgeB) / haze)) : Math.min(1, (rl - edgeB) * R + 0.5);
      } else {
        // Optically thin corona: column of n^2 through a shell n = n0 exp(-(r - 1)/H), Chapman's approximation
        // for the emission scale H/2; behind the disc the star hides the far half.
        let em: number;
        if (b >= 1) em = Math.exp(-(2 * (b - 1)) / H) * Math.sqrt((Math.PI * b * H) / 2);
        else {
          const mu = Math.sqrt(1 - b2);
          em = Math.min(H / (2 * Math.max(mu, 1e-3)), Math.sqrt((Math.PI * H) / 2));
        }
        // Active regions: X-ray bright loops above spots (and flares far brighter).
        let act = 0;
        const z = b < 1 ? Math.sqrt(1 - b2) : 0;
        const nx = b < 1 ? x : x / b;
        const ny = b < 1 ? y : y / b;
        for (const sp of spots) {
          const cosang = nx * sp.v[0] + ny * sp.v[1] + z * sp.v[2];
          act += Math.exp(-(1 - cosang) / 0.01) * 6;
        }
        for (const fl of flares) {
          const cosang = nx * fl.v[0] + ny * fl.v[1] + z * fl.v[2];
          act += Math.exp(-(1 - cosang) / 0.004) * 20 * fl.k;
        }
        em *= 1 + act;
        // Mapped colour: log emission measure on a black-violet-white ramp.
        const v = Math.max(0, Math.min(1, 1 + Math.log10(em / Math.sqrt((Math.PI * H) / 2) + 1e-6) / 3));
        r = v ** 1.2 * 0.95;
        g = v ** 2.2 * 0.85;
        bl = Math.min(1, v ** 0.8 * 1.1);
        // An X-ray picture is a detector image on black: opaque within the round field, clear outside it.
        const fr = Math.hypot(px + 0.5 - c, py + 0.5 - c) / (n / 2);
        a = Math.max(0, Math.min(1, (1 - fr) * (n / 2) + 0.5));
      }
      d[o] = srgb255(r);
      d[o + 1] = srgb255(g);
      d[o + 2] = srgb255(bl);
      d[o + 3] = 255 * a;
    }
  }
}

/** The star in words, for the text tier and screen readers. */
export function narrateStar(label: string, teff_k: number, spots: number, coverage: number, regime: string, light: StarDraw["light"]): string {
  const part = light === "visible" ? `${label}'s photosphere at ${Math.round(teff_k).toLocaleString("en-GB")} K, darker towards the edge` : `${label}'s corona in X-rays, brightest over active regions and at the rim`;
  return `${part}. ${spots ? `${spots} spot${spots === 1 ? "" : "s"} cover about ${(coverage * 100).toFixed(coverage < 0.01 ? 2 : 1)}% of the surface` : "No spots"}; activity ${regime}.`;
}

const km = (m: number) => (m >= 1e9 ? `${(m / 1e9).toPrecision(2)} million km` : `${Math.round(m / 1000).toLocaleString("en-GB")} km`);
const DAY_S = constant("day");
const span = (s: number) => (s < 3600 ? `${Math.round(s / 60)} minutes` : s < 2 * DAY_S ? `${Math.round(s / 3600)} hours` : s < 2 * 365.25 * DAY_S ? `${Math.round(s / DAY_S)} days` : `${Math.round(s / (365.25 * DAY_S))} years`);

/** The churning surface in words: what the cells are, and whether this picture shows them. */
export function narrateGranules(c: Convection | null | undefined, disc_px: number): string {
  if (!c) return "No granules: the surface is too hot to churn (above about 6,900 K), so heat leaves by radiation alone.";
  const across = Math.round(c.granules_across);
  const shown = granulesShow(c.granules_across, disc_px)
    ? `About ${across.toLocaleString("en-GB")} across the disc, drawn here.`
    : `About ${across.toLocaleString("en-GB")} across the disc, too small to draw at this size, so the disc shows their average.`;
  return `Granules about ${km(c.granule_size_m)} wide, each living about ${span(c.granule_lifetime_s)}, churning at ${(c.speed_m_s / 1000).toFixed(1)} km/s. ${shown} Supergranules about ${km(c.supergranule_size_m)} wide outline the magnetic network.`;
}
