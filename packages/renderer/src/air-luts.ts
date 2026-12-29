// Look-up tables for the air in True (VP-A3), after Hillaire (2020): the light a world's air lets through from any
// height in any direction (transmittance), and the light it scatters more than once (multiple scattering, his ψ_ms).
// Both are worked out once per world from the kernel's own optics (`read_air_optics`: Rayleigh scattering at the
// ground per wavelength and the scale height, atmosphere.ts), on the processor, then read by the shader of the air's
// shell (gpu-air-shell.ts) in a few texture reads a step instead of a march towards the light at every step.
// Nothing here is typed in: the air is the kernel's, and the shell's top is where the density has fallen to e^-10.
// Rayleigh, plus the weather's haze where it has one (PQ4, VP-A5): the haze's optical depth and colour are the weather
// op's, spread up with the gas's own scale height (the op gives no haze height yet); no droplets. The ground under it
// sends light back up where the shape says how bright it is (`ground`).

import type { Ops, V3 } from "./ladder-noise.ts";

/** One world's air in units of its own radius (radius 1). */
export interface AirShape {
  /** Rayleigh scattering at the ground per planet radius, red, green, blue. */
  beta: [number, number, number];
  /** Scale height over the radius. */
  scale_height: number;
  /** LT3: the gas's absorption at the ground per radius, red, green, blue (methane's red bands): extinction only. */
  absorb?: [number, number, number];
  /** HZ1: that absorption wavelength by wavelength within each colour (their means are `absorb`), for light that has diffused a long way. */
  absorb_bands?: [number[], number[], number[]];
  /**
   * PQ4: the weather's haze, spread up with the same scale height. `tau` its vertical optical depth from the ground
   * (grey: the same at every colour), `albedo` each colour's single-scattering albedo (read back from the haze's
   * colour, true-air.ts `albedoOfColour`), `g` its Henyey-Greenstein asymmetry.
   */
  haze?: {
    tau: number;
    albedo: [number, number, number];
    g: number;
    /** GU1: grains with a measured size, two lobes per colour (ground-air.ts `grainPhase`); absent, the grey `g` lobe. */
    phase?: { fd: [number, number, number]; gd: [number, number, number]; gb: number };
  };
  /**
   * How much of the light that meets it the ground under this air sends back, red, green, blue: over sunlit sand or snow
   * the air is lit from below too, and its sky is brighter by that. Absent: a black ground.
   */
  ground?: [number, number, number];
  /**
   * OB1: how much of this air lies above each height, a share for every `step_m` from the ground, so a cloud deck is
   * seen and lit through the air above it alone (`heightInAir`). A share past 1 is a deck below all the air this
   * shape counts. Absent where a haze hangs over the decks: they are then drawn under the whole air, as the ground is.
   */
  above?: { step_m: number; share: number[] };
}

/**
 * Where a cloud top `z_m` metres up stands in this air, in the world's radii: the height at which the shape's even
 * thinning (e^(-h/H)) leaves the share of air above it that the real air does. A cold high air is thinner than that
 * thinning says and an air counted only from its clouds up starts at them, so it is the air over the cloud that is
 * kept, not the metres. Between the ground and the top of the shell; the ground where the shape does not say.
 */
export function heightInAir(a: AirShape, z_m: number): number {
  const t = a.above;
  if (!t || !t.share.length || !(z_m > 0)) return 0;
  const i = z_m / t.step_m;
  const j = Math.floor(i);
  const at = t.share[j] ?? 0;
  const share = at + ((t.share[j + 1] ?? 0) - at) * (i - j);
  return a.scale_height * Math.min(TOP_H, Math.max(0, share > 0 ? -Math.log(share) : TOP_H));
}

/** The haze's extinction at the ground per radius (its vertical depth over the scale height), 0 with none. */
export const hazeExt = (a: AirShape): number => (a.haze && a.haze.tau > 0 ? a.haze.tau / a.scale_height : 0);
/** Extinction per radius at relative density rho, one colour: Rayleigh scattering, the gas's absorption and the haze's extinction. */
const extinction = (a: AirShape, c: number, rho: number) => (a.beta[c]! + (a.absorb?.[c] ?? 0) + hazeExt(a)) * rho;
/** Scattering per radius at relative density rho, one colour: Rayleigh plus the haze's scattered share. */
const scattering = (a: AirShape, c: number, rho: number) => (a.beta[c]! + hazeExt(a) * (a.haze?.albedo[c] ?? 1)) * rho;

/** Scale heights from the ground to the top of the shell (the density there is e^-TOP_H of the ground's). */
export const TOP_H = 10;

export const TRANS_W = 64;
export const TRANS_H = 32;
export const MS_N = 32;

export interface AirLuts {
  /** Top of the shell over the radius. */
  top: number;
  /** RGBA float rows, TRANS_W × TRANS_H: u the cosine of the zenith angle from -1 to 1, v the height from 0 to top. */
  transmittance: Float32Array;
  /** RGBA float rows, MS_N × MS_N: u the cosine of the sun's zenith angle from -1 to 1, v the height. ψ_ms per unit sun. */
  multiple: Float32Array;
  /**
   * As `transmittance`, but of the light that scatters: the beam with what a thick haze has only nudged forward, still
   * travelling with it and scattering as it does (`deepLight`). The same as `transmittance` in clear air.
   */
  beam: Float32Array;
  /**
   * As `multiple`: how much more of the many-times-scattered light a look straight up meets than a level one (less,
   * looking down), because it streams one way and grains throw it on forward. Times the look's own zenith cosine at
   * the point, it is added to ψ_ms. Next to nothing in clear air.
   */
  stream: Float32Array;
}

const topOf = (a: AirShape) => 1 + TOP_H * a.scale_height;

/**
 * Where a view ray is in the air, as the air's shell (gpu-air-shell.ts) marches it: from where it enters the shell's
 * true sphere (radius `top`), or from the camera when the camera is inside, to where it leaves that sphere or meets
 * the ground (radius 1), whichever comes first. In units of the world's radius, along the ray from the fragment's own
 * point `o` with unit direction `d`: `b` is o·d, `oo` is o·o, and `camBack` how far behind that point the camera is.
 * Written once for the GPU (a TSL node) and the processor (numbers, for the test), as the ladder's noises are.
 *
 * The fragment is on the shell's mesh, whose flat facets lie inside the sphere they approximate by up to about a
 * pixel of the disc (limb.ts): on a giant, whose air is a few thousandths of its radius deep, that is below the
 * ground. Starting the march at the fragment marched those facets through the whole planet at ground density, and
 * every such facet drew black (issue 1236, 18 Dec 2026: a gas giant covered in black triangles in True and on the
 * Globe, fine on Sizes, which draws no air).
 */
export function shellSpan<S>(n: Ops<S>, b: S, oo: S, camBack: S, top: S): { tIn: S; tEnd: S } {
  const nb = n.sub(n.k(0), b);
  const bb = n.mul(b, b);
  const rootTop = n.sqrt(n.max(n.sub(bb, n.sub(oo, n.mul(top, top))), n.k(0)));
  const tIn = n.max(n.sub(nb, rootTop), n.sub(n.k(0), camBack));
  const tOut = n.add(nb, rootTop);
  // The ground's near crossing, counted only when the ray meets the ground at all and after it entered the air.
  const discG = n.sub(bb, n.sub(oo, n.k(1)));
  const tG = n.sub(nb, n.sqrt(n.max(discG, n.k(0))));
  const hit = n.mul(n.step(n.k(0), discG), n.step(tIn, tG));
  const tEnd = n.min(tOut, n.add(n.mul(tG, hit), n.mul(n.k(1e9), n.sub(n.k(1), hit))));
  return { tIn, tEnd };
}

/**
 * OB1: the view ray's way through the air down to a cloud top `low` radii from the world's centre, as `shellSpan` to
 * the ground. A ray that passes beside that height (the deck's own shell stands a little higher than its cloud) ends
 * at its lowest point, where the cloud it shows would be.
 */
export function cloudSpan<S>(n: Ops<S>, b: S, oo: S, camBack: S, top: S, low: S): { tIn: S; tEnd: S } {
  const nb = n.sub(n.k(0), b);
  const bb = n.mul(b, b);
  const rootTop = n.sqrt(n.max(n.sub(bb, n.sub(oo, n.mul(top, top))), n.k(0)));
  const tIn = n.max(n.sub(nb, rootTop), n.sub(n.k(0), camBack));
  const tLow = n.sub(nb, n.sqrt(n.max(n.sub(bb, n.sub(oo, n.mul(low, low))), n.k(0))));
  return { tIn, tEnd: n.max(tIn, tLow) };
}

/**
 * The view ray in the drawn globe's own shape, where that globe is the unit sphere (issue 1236, second pass). A giant
 * spinning fast is drawn flattened (true-shape.ts `flattenScale`: Jupiter 2.3% wider at the equator than its mean
 * radius, Saturn 3.5%), a locked moon stretched; its air's top is only 0.4% above the ground. A round shell left the
 * bulging equator poking through the air and treated the ground as round where it is not, so the shell is drawn with
 * the globe's own turn and stretch and the march runs in the space where both are spheres again.
 *
 * `o` the fragment and `d` the unit view direction, both turned into the world's own frame and in units of its radius;
 * `inv` one over the globe's stretch along each of its own axes (1, 1, 1 for a round world). Returns the fragment `o`
 * and unit direction `d` in that space, and `k`, its length for one radius along the true ray (steps in that space
 * are divided by `k` to count the air's depth in true lengths).
 */
export function shapedRay<S>(n: Ops<S>, o: V3<S>, d: V3<S>, inv: V3<S>): { o: V3<S>; d: V3<S>; k: S } {
  const os: V3<S> = [n.mul(o[0], inv[0]), n.mul(o[1], inv[1]), n.mul(o[2], inv[2])];
  const dx = n.mul(d[0], inv[0]);
  const dy = n.mul(d[1], inv[1]);
  const dz = n.mul(d[2], inv[2]);
  const k = n.sqrt(n.add(n.add(n.mul(dx, dx), n.mul(dy, dy)), n.mul(dz, dz)));
  return { o: os, d: [n.div(dx, k), n.div(dy, k), n.div(dz, k)], k };
}

/**
 * How much of one march step's light reaches the start of the step, per unit of light scattered per unit length:
 * (1 - e^(-ext ds)) / ext, the step's own optical depth integrated exactly (Hillaire 2020, section 5.6) instead of the
 * light at its middle times its length. The middle rule dims a step by half its own depth before counting it, so a
 * step that is opaque on its own counted almost nothing: an air hundreds of optical depths thick (a 65,000 bar giant
 * from a V3 save, issue 1236 third report) drew grey with a dark ring inside its limb, where the march's first step
 * was already deep. Exact, an opaque step gives its source (scattered light over extinction), however long it is.
 * Below 1e-4 of depth the series' first terms (ds (1 - x/2)) stand in, so a clear step divides nothing by nothing.
 */
export function stepShare<S>(n: Ops<S>, ext: S, ds: S): S {
  const x = n.mul(ext, ds);
  const thin = n.step(x, n.k(1e-4)); // 1 when x <= 1e-4
  const exact = n.div(n.sub(n.k(1), n.exp(n.sub(n.k(0), x))), n.max(ext, n.k(1e-30)));
  const series = n.mul(ds, n.sub(n.k(1), n.mul(x, n.k(0.5))));
  return n.add(n.mul(thin, series), n.mul(n.sub(n.k(1), thin), exact));
}

/** Optical depth past which a march stops: nothing behind it reaches the eye (e^-30). */
export const OPAQUE_DEPTH = 30;

/**
 * Where a view ray's march can stop because the air in front is already opaque (issue 1236 third report): a 65,000
 * bar giant's air is hundreds of optical depths thick, and sixteen steps spread to the ground put one or two of them
 * where the light comes from, so the picture banded into rings. From where the march starts (`tIn`, along the ray
 * from the fragment with `b` = o·d and `oo` = o·o), the depth OPAQUE_DEPTH in the clearest colour (`ext0`, its
 * extinction at the ground per radius) is reached about where the air's density has risen to it on a straight
 * descent at the ray's slope (never shallower than a grazing ray's column, √(H/2π)); the march ends there, or at
 * `tEnd` when that comes first or the ray never gets so deep. A thin air never reaches it, so nothing changes there.
 */
export function opaqueEnd<S>(n: Ops<S>, b: S, oo: S, tIn: S, tEnd: S, ext0: S, H: S): S {
  const bi = n.add(b, tIn);
  const ri2 = n.add(n.add(oo, n.mul(n.k(2), n.mul(b, tIn))), n.mul(tIn, tIn));
  const ri = n.sqrt(n.max(ri2, n.k(1e-12)));
  const slope = n.max(n.sub(n.k(0), n.div(bi, ri)), n.sqrt(n.div(H, n.k(2 * Math.PI))));
  const rhoIn = n.exp(n.sub(n.k(0), n.div(n.max(n.sub(ri, n.k(1)), n.k(0)), H)));
  const rhoCut = n.add(rhoIn, n.div(n.mul(n.k(OPAQUE_DEPTH), slope), n.max(n.mul(ext0, H), n.k(1e-30))));
  // Below the ground (rhoCut > 1) there is no cut; otherwise the radius of that depth and the ray's near crossing.
  const rc = n.sub(n.k(1), n.mul(H, n.log(n.max(rhoCut, n.k(1e-30)))));
  const disc = n.sub(n.mul(bi, bi), n.sub(ri2, n.mul(rc, rc)));
  const t = n.sub(n.sub(n.k(0), bi), n.sqrt(n.max(disc, n.k(0))));
  const ok = n.mul(n.mul(n.step(rhoCut, n.k(1)), n.step(n.k(0), disc)), n.step(n.k(0), t));
  return n.min(tEnd, n.add(n.mul(ok, n.add(tIn, t)), n.mul(n.sub(n.k(1), ok), n.k(1e9))));
}

/** The haze's mean asymmetry in one colour: its two lobes' where its grains have a size, else the grey lobe's. */
const hazeG = (a: AirShape, c: number): number => {
  const p = a.haze?.phase;
  return p ? p.fd[c]! * p.gd[c]! + (1 - p.fd[c]!) * p.gb : (a.haze?.g ?? 0);
};

/**
 * How far one colour's light is diffuse light, 0 to 1: the chance that light sent straight down through the whole air
 * would meet it twice or more, 1 - (1 + τ) e^-τ. The local series of `airLuts` (Hillaire 2020) is right in thin air
 * and `deepLight` in thick, and this weighs one against the other. Earth's clear air gives 0.02 in green, Titan's
 * haze 0.999.
 */
export function deepShare(a: AirShape, c: number): number {
  const tau = extinction(a, c, 1) * a.scale_height;
  return 1 - (1 + tau) * Math.exp(-tau);
}

/** Layers of `deepLight` to each row of the multiple-scattering table. */
const DEEP_SUB = 4;

/**
 * Light that has diffused down through a thick air. The local series takes the light round a point to be the light at
 * that point, and starts from the light straight from the star; under a haze several optical depths thick none of that
 * is left, so the ground came out black (Titan at midday, 26 Dec 2026), where a haze that absorbs little passes on a
 * good part of the light. Here the flow of light between the layers is solved: the two-stream (Eddington) equation
 *   (1/3) d²J/dτ² = (1 - ω) J - ω B / 4π,
 * J the scattered light's mean radiance and B the star's beam, down the vertical column, with nothing coming in at the
 * top, and at the bottom what the ground sends back (`AirShape.ground`; none where it does not say). Grains that throw light forward hardly turn it, so the share g of what they scatter is
 * counted as not scattered at all, as Joseph, Wiscombe and Weinman (1976) do with g²: the depth is τ (1 - ωg), the
 * share scattered on ω (1 - g) / (1 - ωg), and the beam keeps what was only nudged. The beam's own path is the round world's (`column`), so the light fades through dusk.
 * Gives J and its stream (`AirLuts.stream`) on the table's rows, one colour and one sun height, the gas absorbing
 * `absorb` per radius at the ground.
 */
function deepLight(a: AirShape, c: number, absorb: number, cols: readonly number[], muS: number, J: Float64Array, stream: Float64Array): void {
  const n = cols.length;
  const ext = a.beta[c]! + absorb + hazeExt(a);
  const sca = scattering(a, c, 1);
  const forward = (hazeExt(a) * (a.haze?.albedo[c] ?? 1) * hazeG(a, c)) / ext; // ω g
  const like = 1 - forward;
  const w = (sca / ext - forward) / like;
  const depth = (i: number) => ext * like * a.scale_height * Math.exp((-TOP_H * i) / (n - 1));
  const beam = (i: number) => Math.exp(-like * ext * cols[i]!);
  const lo = new Float64Array(n); // coupling of node i to i - 1 (the matrix is symmetric)
  const mid = new Float64Array(n);
  const rhs = new Float64Array(n);
  for (let i = 0; i < n - 1; i++) {
    const d = depth(i) - depth(i + 1);
    const k = 1 / (3 * d);
    // The beam's mean over the layer, exact for a layer it dies out in.
    const [b0, b1] = [beam(i), beam(i + 1)];
    const l = like * ext * (cols[i]! - cols[i + 1]!);
    const mean = Math.abs(l) > 1e-6 ? (b1 - b0) / l : b0;
    const src = (w * mean * d) / (8 * Math.PI);
    const loss = ((1 - w) * d) / 2;
    mid[i]! += k + loss;
    mid[i + 1]! += k + loss;
    lo[i + 1] = -k;
    rhs[i]! += src;
    rhs[i + 1]! += src;
  }
  // No scattered light comes in from space (Marshak's condition: the stream out is J / 2). The ground sends back its
  // share `r` of the light coming down on it, the scattered and the star's beam: J (1 - r) / 2 - r μ B / 2π is lost to it,
  // over 1 + r.
  const r = a.ground?.[c] ?? 0;
  const kept = (0.5 * (1 - r)) / (1 + r);
  const back = (r * Math.max(0, muS) * beam(0)) / (2 * Math.PI * (1 + r));
  mid[0]! += kept;
  rhs[0]! += back;
  mid[n - 1]! += 0.5;
  for (let i = 1; i < n; i++) {
    const q = lo[i]! / mid[i - 1]!;
    mid[i]! -= q * lo[i]!;
    rhs[i]! -= q * rhs[i - 1]!;
  }
  const all = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) all[i] = (rhs[i]! - (i < n - 1 ? lo[i + 1]! * all[i + 1]! : 0)) / mid[i]!;
  const g = forward / (sca / ext);
  for (let j = 0; j < J.length; j++) {
    const i = j * DEEP_SUB;
    J[j] = all[i]!;
    // Looking up meets the light coming down: J less its rise with depth (the boundaries' own slope at the ends).
    const slope = i === 0 ? -3 * (kept * all[0]! - back) : i === n - 1 ? 1.5 * all[i]! : (all[i - 1]! - all[i + 1]!) / (depth(i - 1) - depth(i + 1));
    stream[j] = -g * slope;
  }
}

/** Distance along a ray from radius r with zenith cosine mu to a sphere of radius R (outward), or -1 if it misses. */
function toSphere(r: number, mu: number, R: number, near: boolean): number {
  const disc = r * r * (mu * mu - 1) + R * R;
  if (disc < 0) return -1;
  const s = Math.sqrt(disc);
  const t = near ? -r * mu - s : -r * mu + s;
  return t;
}

/** Optical depth (column of relative density) from radius r along zenith cosine mu to the top; Infinity if it meets the ground. */
function column(a: AirShape, r: number, mu: number, top: number, steps = 40): number {
  // From the ground itself (r = 1) a downward ray meets it at once (distance 0): that counts as meeting it.
  const ground = toSphere(r, mu, 1, true);
  if (ground >= 0 && mu < 0) return Infinity;
  const t = toSphere(r, mu, top, false);
  if (!(t > 0)) return 0;
  const ds = t / steps;
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const s = (i + 0.5) * ds;
    const h = Math.sqrt(r * r + s * s + 2 * r * s * mu) - 1;
    sum += Math.exp(-h / a.scale_height) * ds;
  }
  return sum;
}

/** Transmittance from height h (over the radius) looking along zenith cosine mu, by the table (bilinear). */
export function readTransmittance(l: AirLuts, h: number, mu: number, out: number[]): void {
  read(l.transmittance, TRANS_W, TRANS_H, (mu + 1) / 2, h / (l.top - 1), out);
}

/** The light that scatters at a height, sun at zenith cosine mu, by the table (`AirLuts.beam`). */
export function readBeam(l: AirLuts, h: number, mu: number, out: number[]): void {
  read(l.beam, TRANS_W, TRANS_H, (mu + 1) / 2, h / (l.top - 1), out);
}

function read(tab: Float32Array, w: number, hgt: number, u: number, v: number, out: number[]): void {
  const x = Math.min(w - 1, Math.max(0, u * (w - 1)));
  const y = Math.min(hgt - 1, Math.max(0, v * (hgt - 1)));
  const i = Math.min(w - 2, Math.floor(x));
  const j = Math.min(hgt - 2, Math.floor(y));
  const fx = x - i;
  const fy = y - j;
  for (let c = 0; c < 3; c++) {
    const a = tab[(j * w + i) * 4 + c]! * (1 - fx) + tab[(j * w + i + 1) * 4 + c]! * fx;
    const b = tab[((j + 1) * w + i) * 4 + c]! * (1 - fx) + tab[((j + 1) * w + i + 1) * 4 + c]! * fx;
    out[c] = a * (1 - fy) + b * fy;
  }
}

/**
 * The two tables for a world's air. Multiple scattering after Hillaire (2020) section 5.5: from each point, the
 * second-order light L2 and the share f_ms the air sends on again, gathered over the sphere of directions with an
 * isotropic phase, the sunlit ground where a direction meets it included (`AirShape.ground`); the infinite series of further orders is L2 / (1 - f_ms). In thick air `deepLight` takes over, by
 * `deepShare`.
 */
export function airLuts(a: AirShape, dirs = 64, steps = 20): AirLuts {
  const top = topOf(a);
  const transmittance = new Float32Array(TRANS_W * TRANS_H * 4);
  const beam = new Float32Array(TRANS_W * TRANS_H * 4);
  const deep = [0, 1, 2].map((c) => deepShare(a, c));
  // The share of the extinction that is light thrown on forward (ω g): it stays with the beam.
  const nudged = [0, 1, 2].map((c) => hazeExt(a) * (a.haze?.albedo[c] ?? 1) * hazeG(a, c));
  for (let j = 0; j < TRANS_H; j++) {
    const r = 1 + (j / (TRANS_H - 1)) * (top - 1);
    for (let i = 0; i < TRANS_W; i++) {
      const mu = (i / (TRANS_W - 1)) * 2 - 1;
      const col = column(a, r, mu, top);
      const o = (j * TRANS_W + i) * 4;
      for (let c = 0; c < 3; c++) {
        const t = Number.isFinite(col) ? Math.exp(-extinction(a, c, col)) : 0;
        transmittance[o + c] = t;
        beam[o + c] = Number.isFinite(col) ? t + deep[c]! * (Math.exp((nudged[c]! - extinction(a, c, 1)) * col) - t) : 0;
      }
      transmittance[o + 3] = beam[o + 3] = 1;
    }
  }
  const luts: AirLuts = { top, transmittance, multiple: new Float32Array(MS_N * MS_N * 4), beam, stream: new Float32Array(MS_N * MS_N * 4) };
  // Directions spread evenly over the sphere (a Fibonacci lattice), each with the same solid angle 4π / dirs.
  const golden = Math.PI * (3 - Math.sqrt(5));
  const D: [number, number, number][] = [];
  for (let k = 0; k < dirs; k++) {
    const z = 1 - (2 * (k + 0.5)) / dirs;
    const s = Math.sqrt(1 - z * z);
    D.push([s * Math.cos(golden * k), s * Math.sin(golden * k), z]);
  }
  const iso = 1 / (4 * Math.PI);
  const Ts = [0, 0, 0];
  // Along one look the air is the same wherever the sun stands, so each row walks its looks once, for every sun height:
  // where each step is (`at`: across, up and height), what it sends back to the point in each colour (`share`), and what
  // of the light on the ground at the look's end reaches it (`floor`).
  const at = new Float64Array(dirs * steps * 3);
  const share = new Float64Array(dirs * steps * 3);
  const floor = new Float64Array(dirs * 3);
  const seen = new Uint8Array(dirs);
  // The sky's light on the ground is what the air took from the beam and scattered down: half of it, more where grains
  // throw it on forward.
  const down = [0, 1, 2].map((c) => (extinction(a, c, 1) > 0 ? (scattering(a, c, 1) + nudged[c]!) / (2 * extinction(a, c, 1)) : 0));
  // Light off the ground is on its way up, and grains throw it on up: what the eye below gets of it is the share they
  // turn round, counted as in `deepLight` (the share g of what they scatter not scattered at all).
  const turned = [0, 1, 2].map((c) => (scattering(a, c, 1) > 0 ? 1 - nudged[c]! / scattering(a, c, 1) : 0));
  for (let j = 0; j < MS_N; j++) {
    const r0 = 1 + (j / (MS_N - 1)) * (top - 1);
    const F = [0, 0, 0];
    seen.fill(0);
    D.forEach((d, q) => {
      // A downward direction from the ground row (r0 = 1) meets the ground at distance 0 and gathers no air. Taken
      // as missing it, it marched into the world, where the density grows as exp(depth / H): with a scale height
      // under about a thousandth of the radius that overflowed, the row went NaN, and the air's shell drew every lit
      // disc black (imported V3 worlds of about 1 bar, 15 Dec 2026). Earth sat just above that edge.
      const ground = toSphere(r0, d[2], 1, true);
      const meets = ground >= 0 && d[2] < 0;
      const t = meets ? ground : toSphere(r0, d[2], top, false);
      const tau = [0, 0, 0];
      if (t > 0) {
        seen[q] = 1;
        const ds = t / steps;
        for (let s = 0; s < steps; s++) {
          const x = d[0] * (s + 0.5) * ds;
          const y = d[1] * (s + 0.5) * ds;
          const z = r0 + d[2] * (s + 0.5) * ds;
          const r = Math.sqrt(x * x + y * y + z * z);
          const o = (q * steps + s) * 3;
          at[o] = x / r;
          at[o + 1] = z / r;
          at[o + 2] = r - 1;
          const rho = Math.exp(-(r - 1) / a.scale_height);
          for (let c = 0; c < 3; c++) {
            // What scatters sends light on; what absorbs (the haze's coloured share) only takes it out.
            const ext = extinction(a, c, rho);
            share[o + c] = Math.exp(-(tau[c]! + 0.5 * ext * ds)) * scattering(a, c, rho) * ds;
            F[c]! += share[o + c]! / dirs;
            tau[c]! += ext * ds;
          }
        }
      }
      for (let c = 0; c < 3; c++) floor[q * 3 + c] = meets && a.ground ? (Math.exp(-tau[c]!) * a.ground[c]! * turned[c]!) / Math.PI : 0;
    });
    for (let i = 0; i < MS_N; i++) {
      const muS = (i / (MS_N - 1)) * 2 - 1;
      // The point at (0, 0, r0); the sun in the x-z plane.
      const sunX = Math.sqrt(Math.max(0, 1 - muS * muS));
      const L2 = [0, 0, 0];
      for (let q = 0; q < dirs; q++) {
        // Second order: the light reaching the point from this direction, scattered isotropically towards any one.
        if (seen[q])
          for (let s = 0; s < steps; s++) {
            const o = (q * steps + s) * 3;
            readTransmittance(luts, at[o + 2]!, at[o]! * sunX + at[o + 1]! * muS, Ts);
            for (let c = 0; c < 3; c++) L2[c]! += (share[o + c]! * Ts[c]! * iso) / dirs;
          }
        // The ground at the look's end, sending back evenly the star's light and the sky's on it.
        if (!a.ground || !(floor[q * 3]! + floor[q * 3 + 1]! + floor[q * 3 + 2]! > 0)) continue;
        const t = Math.max(0, toSphere(r0, D[q]![2], 1, true));
        const mu = D[q]![0] * t * sunX + (r0 + D[q]![2] * t) * muS;
        if (!(mu > 0)) continue;
        readTransmittance(luts, 0, mu, Ts);
        for (let c = 0; c < 3; c++) L2[c]! += (floor[q * 3 + c]! * mu * (Ts[c]! + down[c]! * (1 - Ts[c]!))) / dirs;
      }
      const o = (j * MS_N + i) * 4;
      for (let c = 0; c < 3; c++) luts.multiple[o + c] = L2[c]! / Math.max(1e-6, 1 - F[c]!);
      luts.multiple[o + 3] = 1;
    }
  }
  const rows = (MS_N - 1) * DEEP_SUB + 1;
  const J = new Float64Array(MS_N);
  const stream = new Float64Array(MS_N);
  for (let i = 0; i < MS_N; i++) {
    const muS = (i / (MS_N - 1)) * 2 - 1;
    const cols = Array.from({ length: rows }, (_, k) => column(a, 1 + (k / (rows - 1)) * (top - 1), muS, top));
    for (let c = 0; c < 3; c++) {
      if (!(deep[c]! > 0)) continue;
      // Each wavelength on its own, then the colour's mean: diffusing light goes many times round, so a gas's band is
      // soon black while the gaps beside it still pass (methane on Titan, whose mean over the red took all the red).
      const bands = a.absorb_bands?.[c] ?? [a.absorb?.[c] ?? 0];
      for (let j = 0; j < MS_N; j++) luts.multiple[(j * MS_N + i) * 4 + c]! *= 1 - deep[c]!;
      for (const absorb of bands) {
        deepLight(a, c, absorb, cols, muS, J, stream);
        for (let j = 0; j < MS_N; j++) {
          const o = (j * MS_N + i) * 4 + c;
          luts.multiple[o]! += (deep[c]! * J[j]!) / bands.length;
          luts.stream[o]! += (deep[c]! * stream[j]!) / bands.length;
        }
      }
    }
  }
  return luts;
}

/** ψ_ms at a height and sun zenith cosine, by the table. */
export function readMultiple(l: AirLuts, h: number, muS: number, out: number[]): void {
  read(l.multiple, MS_N, MS_N, (muS + 1) / 2, h / (l.top - 1), out);
}

/** The stream of the many-times-scattered light (`AirLuts.stream`) at a height and sun zenith cosine, by the table. */
export function readStream(l: AirLuts, h: number, muS: number, out: number[]): void {
  read(l.stream, MS_N, MS_N, (muS + 1) / 2, h / (l.top - 1), out);
}

/** A world's air shape in its own radius from the kernel's optics (atmosphere.ts `Air`) and its radius in metres. */
export function airShapeOf(air: { rayleigh_m: [number, number, number]; scale_height_m: number; absorb_m?: [number, number, number]; absorb_bands_m?: [number[], number[], number[]] }, radius_m: number): AirShape {
  const shape: AirShape = { beta: air.rayleigh_m.map((b) => b * radius_m) as [number, number, number], scale_height: air.scale_height_m / radius_m };
  if (air.absorb_m && air.absorb_m.some((x) => x > 0)) shape.absorb = air.absorb_m.map((x) => x * radius_m) as [number, number, number];
  if (shape.absorb && air.absorb_bands_m) shape.absorb_bands = air.absorb_bands_m.map((b) => b.map((x) => x * radius_m)) as [number[], number[], number[]];
  return shape;
}

export const AIR_LUT_REFS = [
  { what: "Transmittance and multiple-scattering look-up tables for sky and aerial perspective", cite: "Hillaire 2020, Computer Graphics Forum 39(4), 13-22", url: "https://doi.org/10.1111/cgf.14050" },
  { what: "Two-stream light through a thick, forward-scattering air, with the forward peak counted as not scattered", cite: "Joseph, Wiscombe and Weinman 1976, Journal of the Atmospheric Sciences 33(12), 2452-2459", url: "https://doi.org/10.1175/1520-0469(1976)033<2452:TDEAFR>2.0.CO;2" },
];
