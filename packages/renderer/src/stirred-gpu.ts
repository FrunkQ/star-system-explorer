// The stirred face's carrying on the GPU (track WS, package WS5; design SSE4-stirred-clouds-design.md 3.6 and 6).
//
// The same sums and steps as stirred-carry.ts `sourcePlaces`, its processor twin, run for every pixel at once: each
// fragment follows its place's cloud back along the kernel's jets, storms and eddies (the carry table) in fixed
// fourth-order Runge-Kutta steps, for the younger generation and on to the older, and writes where today's face is to
// be read for each. One shader source for WebGPU and WebGL2 (three.js TSL), drawn into a float target and read back.
//
// Float32 on the GPU, so the sums are arranged to keep large numbers apart:
// - every date is counted from the table's start (`day0`), never the campaign's;
// - the storms' barrier works on the background's stream function relative to its value here, D (1 − G), not on
//   Ψ itself (Ψ reaches 10^10 m²/s on Jupiter, beyond what a float keeps to the metre a second);
// - angles between nearby places come from the chord by a series, not acos, so near a centre they keep their digits;
// - a vortex's own winds are its stream function's slopes across a hundredth of its radius;
// - a place's frame and its neighbours a step away are taken from the place's own vector, with no angles;
// - sine, cosine and arc tangent are written out as series: a device's own may be off by 1e-3 (SwiftShader's are), which
//   carried over a thousand steps moves cloud by hundreds of kilometres.
// Each draw takes the wind once for every pixel, a quarter of a Runge-Kutta step, with the state kept between draws in
// float targets, so no draw runs long and no loop wraps the wind (a loop round it made SwiftShader's compiler take
// 13 GB). A whole step a draw wrote the wind out four times over: 17,800 lines, which Chromium on Windows took 92 s to
// build on WebGL2, and a page closed meanwhile held every other page of the browser still until it was done (23 Dec 2026).
// The test (tests/ui/stirred-gpu.e2e.mjs) holds this to stirred-carry.ts on the kernel's own table.
//
// The table is filed for the GPU in stirred-pack.ts.

import { ClampToEdgeWrapping, DataTexture, type Texture, FloatType, Mesh, NearestFilter, NoBlending, OrthographicCamera, PlaneGeometry, RedFormat, RGBAFormat, RenderTarget, RGFormat, Scene, Vector2 } from "three";
import { MeshBasicNodeMaterial, type WebGPURenderer } from "three/webgpu";
import { Fn, If, Loop, mix, step as step2, abs, atan, ceil, clamp, cross, dot, exp, float, floor, int, ivec2, length, max, min, normalize, screenCoordinate, select, sqrt, outputStruct, property, textureLoad, uniform, vec2, vec3, vec4 } from "three/tsl";
import { CELL_DEG, COLS, EDDY_TEXELS, GRID_D, ROWS, SPLIT, STORM_TEXELS, W, legSteps, type PackedCarry } from "./stirred-pack.ts";
import { slope5, smooth5 } from "./gpu-curves.ts";
import { constant } from "../../ui-contract/src/index.ts";

export { packCarry, mostSteps, legSteps, type PackedCarry } from "./stirred-pack.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const DEG = 180 / Math.PI;
const DAY_S = constant("day");
const dataTexture = (data: Float32Array, per: 1 | 2 | 4, w = W) => {
  const tex = new DataTexture(data, w, data.length / per / w, per === 1 ? RedFormat : per === 2 ? RGFormat : RGBAFormat, FloatType);
  tex.magFilter = NearestFilter;
  tex.minFilter = NearestFilter;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
};

/**
 * The carrying as a TSL program: reads a place per texel from `places` (lat, lon in degrees, RG) and writes
 * vec4(younger lat, lon, older lat, lon) of where today's face is read.
 */
/** A material whose output is the numbers given, untouched by colour, blending or alpha. */
function raw(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.blending = NoBlending;
  m.depthTest = false;
  m.depthWrite = false;
  m.toneMapped = false;
  return m;
}

/** A data texture whose contents are replaced for each table (`load`), so the shaders that read it never change. */
const placeholder = (per: 1 | 2 | 4) => dataTexture(new Float32Array(W * per), per);
function refill(tex: DataTexture, data: Float32Array, per: 1 | 2 | 4, w: number) {
  // A new size needs a new texture on the device: let the old one go, and the next draw makes it afresh.
  tex.dispose();
  tex.image = { data, width: w, height: data.length / per / w } as typeof tex.image;
  tex.needsUpdate = true;
}

/**
 * The carrying as a TSL program, for any giant and date: every number of the table is a uniform and every table a
 * texture refilled by `load`, so the shaders are built once a session, not once a still (on AC-ProArt building them
 * took 2.4 s of a 7.9 s Jupiter on WebGPU and 14 s on WebGL2, 1 Dec). Reads a place per texel from `places` (lat, lon
 * in degrees, RG).
 */
export function carryProgram() {
  const textures = {
    u: placeholder(1),
    psiN: placeholder(1),
    psiS: placeholder(1),
    storms: placeholder(4),
    eddies: placeholder(4),
    grid: placeholder(4),
    rates: placeholder(1),
    list: placeholder(1),
    ages: placeholder(4),
  };
  const places = new DataTexture(new Float32Array(2), 1, 1, RGFormat, FloatType);
  places.magFilter = NearestFilter;
  places.minFilter = NearestFilter;
  places.generateMipmaps = false;
  // Shader functions that read the table's textures are written out where they are called, not as functions of their
  // own: on WebGL, three.js r187 names a texture inside a function of its own after another uniform, and the shader
  // fails to compile. The layouts are kept beside each for the day that is mended.
  const inline = (f: N, _layout: unknown): N => f;
  // The table's numbers (`load` sets them). Loop counts are uniforms too, so no compiler unrolls a loop.
  const A = uniform(1);
  const TURN = uniform(1);
  const uDay = uniform(0);
  const uStorms = uniform(0);
  const sidesN = uniform(0);
  const sidesS = uniform(0);
  const orientN = uniform(0);
  const orientS = uniform(0);
  /** How near a side's middle lies to the pole, over its corner's distance: cos(π / sides). */
  const flatN = uniform(1);
  const flatS = uniform(1);
  const rJet = uniform(0);
  const LN = uniform(1);
  const aKm = uniform(1);
  const uCount = uniform(2);
  const psiCount = uniform(2);
  const uStep = uniform(1);
  const psiStep = uniform(1);
  const psiSouth = uniform(0);
  const polyLat = uniform(90);
  const dtS = uniform(1);
  const dtPoly = uniform(1);
  const jets = uniform(1);
  /** Where the equator's own stream ends (kernel `GiantBands`): the bands inside it and its latitude; even bands put it at the pole. */
  const bandEdge = uniform(new Vector2(1, 90));
  const bins = uniform(1);
  const listW = uniform(W);
  /** Four sides, told as a number the compiler cannot know, so it leaves the loop a loop. */
  const uSides = uniform(int(4));
  // The table's textures are data read by index, never pictures, so they are never flipped. On WebGL three.js adds a
  // flip check per texture (a uniform it declares as it builds), and inside a shader function of its own that uniform
  // is given the texture's name (three r187): the check is left out here.
  const at = (tex: DataTexture, i: N, w: N = W): N => {
    const k = int(i).toVar();
    // Whole rows are a power of two (stirred-pack.ts `W`), which costs no division.
    const node = textureLoad(tex, w === W ? ivec2(k.bitAnd(int(W - 1)), k.shiftRight(int(Math.log2(W)))) : ivec2(k.mod(int(w)), k.div(int(w))));
    (node as unknown as { setupUV: (b: unknown, uv: N) => N }).setupUV = (_b, uv) => uv;
    return node;
  };
  /** Fill the program with a table and the places to carry. */
  const load = (p: PackedCarry, placeData: Float32Array, width: number, height: number) => {
    const t = p.table;
    refill(textures.u, p.u, 1, W);
    refill(textures.psiN, p.psiN, 1, W);
    refill(textures.psiS, p.psiS, 1, W);
    refill(textures.storms, p.storms, 4, W);
    refill(textures.eddies, p.eddies, 4, W);
    refill(textures.grid, p.grid, 4, W);
    refill(textures.rates, p.rates, 1, W);
    refill(textures.list, p.list, 1, p.listW);
    refill(textures.ages, p.ages, 4, W);
    refill(places, placeData, 2, width);
    if (places.image.height !== height) throw new Error("the places are not the face's size");
    const poleN = t.poles.find((q) => q.north);
    const poleS = t.poles.find((q) => !q.north);
    A.value = t.radius_m;
    TURN.value = t.turn;
    uDay.value = t.day - p.day0;
    uStorms.value = p.stormCount;
    sidesN.value = poleN?.polygon_sides ?? 0;
    sidesS.value = poleS?.polygon_sides ?? 0;
    flatN.value = Math.cos(Math.PI / Math.max(sidesN.value, 1));
    flatS.value = Math.cos(Math.PI / Math.max(sidesS.value, 1));
    orientN.value = poleN?.orient_lon_deg ?? 0;
    orientS.value = poleS?.orient_lon_deg ?? 0;
    rJet.value = (((90 - t.polar_jet_lat_deg) / DEG) * t.radius_m) / 1000;
    LN.value = 2 * Math.max(t.jet_deformation_km, 1);
    aKm.value = t.radius_m / 1000;
    uCount.value = t.u_m_s.length;
    psiCount.value = t.psi_north.length;
    uStep.value = t.u_step_deg;
    psiStep.value = t.psi_step_deg;
    psiSouth.value = t.psi_south;
    polyLat.value = t.poly_lat_deg;
    dtS.value = t.dt_s;
    dtPoly.value = t.dt_poly_s;
    jets.value = Math.max(t.jets, 1);
    bandEdge.value.set(t.band_edge?.[0] ?? jets.value, t.band_edge?.[1] ?? 90);
    bins.value = p.bins;
    listW.value = p.listW;
  };

  // Sine and cosine written out for the same reason: a quarter turn taken off (π/2 in two parts, so nothing is lost
  // taking it), then the series to the twelfth power, good to the float's grain over the quarter turn left.
  // Two angles at once cost the shader no more lines than one. What two branches share is worked out before them, here and
  // below: three.js writes it out again in each branch otherwise.
  const sinCos2 = (a: N): { s: N; c: N } => {
    const q = floor(a.mul(2 / Math.PI).add(0.5)).toVar();
    const r = a.sub(q.mul(1.5707963705062866)).sub(q.mul(-4.371139000186243e-8)).toVar();
    const r2 = r.mul(r).toVar();
    // Horner's rule on r²: sin r = r (1 − r²/3! + r⁴/5! − …), cos r = 1 − r²/2! + r⁴/4! − ….
    const series = (terms: number[]): N => terms.slice(0, -1).reduceRight((acc: N, c: number) => acc.mul(r2).add(c), vec2(terms[terms.length - 1]!, terms[terms.length - 1]!));
    const sn = r.mul(series([1, -1 / 6, 1 / 120, -1 / 5040, 1 / 362880, -1 / 39916800])).toVar();
    const cs = series([1, -1 / 2, 1 / 24, -1 / 720, 1 / 40320, -1 / 3628800, 1 / 479001600]).toVar();
    // The quarter turns taken off: 0 (s, c), 1 (c, −s), 2 (−s, −c), 3 (−c, s).
    const half = floor(q.div(2)).toVar();
    const odd = q.sub(half.mul(2)).toVar();
    const flip = vec2(1, 1).sub(half.sub(floor(half.div(2)).mul(2)).mul(2)).toVar();
    return { s: mix(sn, cs, odd).mul(flip).toVar(), c: mix(cs, sn.negate(), odd).mul(flip).toVar() };
  };
  const sinCos = (a: N): N => {
    const { s, c } = sinCos2(vec2(a, 0));
    return vec2(s.x, c.x).toVar();
  };
  const unitOf = (lat: N, lon: N): N => {
    const { s, c } = sinCos2(vec2(lat, lon).div(DEG));
    return vec3(c.x.mul(c.y), c.x.mul(s.y), s.x).toVar();
  };
  // The arc tangent written out: some GPUs' own (SwiftShader's among them) are off by 1e-4 radians, kilometres on a
  // giant, where this is good to the float's own grain. Halved twice to under tan(π/8), then eight terms of the series.
  const atan2Two = (y: N, x: N): N => {
    const both = (v: number): N => vec2(v, v);
    const ax = abs(x).toVar();
    const ay = abs(y).toVar();
    const t0 = min(ax, ay).div(max(max(ax, ay), both(1e-30))).toVar();
    const far = step2(both(Math.SQRT2 - 1), t0).toVar();
    const tt = mix(t0, t0.sub(1).div(t0.add(1)), far).toVar();
    const t2 = tt.mul(tt).toVar();
    let series: N = both(-1 / 15);
    for (const k of [13, 11, 9, 7, 5, 3]) series = series.mul(t2).add((k % 4 === 1 ? 1 : -1) / k);
    const r = series.mul(t2).add(1).mul(tt).add(far.mul(Math.PI / 4)).toVar();
    r.assign(mix(r, both(Math.PI / 2).sub(r), step2(ax, ay)));
    r.assign(mix(r, both(Math.PI).sub(r), step2(x, both(-1e-37))));
    return r.mul(both(1).sub(step2(y, both(-1e-37)).mul(2)));
  };
  /** A place's latitude and longitude, degrees. */
  const latLonOf = (q: N): N => atan2Two(q.zy, vec2(length(q.xy), q.x)).mul(DEG).toVar();
  const latOf = (q: N): N => latLonOf(q).x;
  // A place's frame from the place itself, with no angles taken: east along the row, north up the meridian (at a pole,
  // east is taken as it is at longitude 0, as the processor's frame takes it).
  const eastOf = (q: N): N => {
    const l = length(q.xy).toVar();
    return select(l.greaterThan(1e-12), vec3(q.y.negate(), q.x, 0).div(max(l, 1e-12)), vec3(0, 1, 0));
  };
  const northOf = (q: N, e: N): N => cross(q, e);
  /** Sine and cosine of a small angle (under a tenth of a radian here), by their series. */
  const small = (d: N): N => {
    const d2 = d.mul(d);
    return vec2(d.mul(float(1).sub(d2.div(6)).add(d2.mul(d2).div(120))), float(1).sub(d2.div(2)).add(d2.mul(d2).div(24)).sub(d2.mul(d2).mul(d2).div(720)));
  };
  /** The place `d` radians up its meridian (unitOf(lat + d, lon)). */
  const upBy = (q: N, n: N, d: N): N => {
    const sc = small(d);
    return q.mul(sc.y).add(n.mul(sc.x));
  };
  /** The place `d` radians east about the axis (unitOf(lat, lon + d)). */
  const eastBy = (q: N, d: N): N => {
    const sc = small(d);
    return vec3(q.x.mul(sc.y).sub(q.y.mul(sc.x)), q.x.mul(sc.x).add(q.y.mul(sc.y)), q.z);
  };
  // The angle between two places: near, from the chord by the arc sine's series (2 asin(c/2) = c + c³/24 + 3c⁵/640 +
  // 5c⁷/7168, good to 1e-8 under half a radian); far, where it is only weighed against a storm's reach, the device's own.
  const angle = (a: N, b: N): N => {
    const c = length(a.sub(b)).toVar();
    const c2 = c.mul(c).toVar();
    const near = c.mul(float(1).add(c2.mul(float(1 / 24).add(c2.mul(float(3 / 640).add(c2.mul(5 / 7168)))))));
    return select(c.lessThan(0.5), near, atan(length(cross(a, b)), dot(a, b)));
  };
  const wrapLon = (l: N): N => {
    const x = l.add(180).sub(floor(l.add(180).div(360)).mul(360));
    return x.sub(180);
  };

  const zonal: N = inline(Fn(([lat]: [N]) => {
    const x = clamp(lat.add(90).div(uStep), 0, uCount.sub(1));
    const k = min(floor(x), uCount.sub(2));
    const f = x.sub(k);
    const u0 = at(textures.u, k).x;
    const u1 = at(textures.u, k.add(1)).x;
    return u0.add(u1.sub(u0).mul(f));
  }), { name: "ssZonal", type: "float", inputs: [{ name: "lat", type: "float" }] });

  /** The pole's polygon edge along a longitude and its slope, km and km a radian; the jet's circle without one. */
  const polygon: N = inline(Fn(([lat, lon]: [N, N]) => {
    const sides = select(lat.greaterThanEqual(0), sidesN, sidesS);
    const orient = select(lat.greaterThanEqual(0), orientN, orientS);
    const out = vec2(rJet, 0).toVar();
    If(sides.greaterThan(0), () => {
      const twoPi = float(2 * Math.PI);
      const seg = twoPi.div(sides);
      const r = lon.sub(orient).div(DEG);
      const e = r.sub(floor(r.div(twoPi)).mul(twoPi));
      const tt = e.sub(floor(e.div(seg)).mul(seg));
      const ts = tt.sub(float(Math.PI).div(sides));
      const sc = sinCos(ts);
      const c = sc.y;
      const k = rJet.mul(select(lat.greaterThanEqual(0), flatN, flatS));
      out.assign(vec2(k.div(c) as N, k.mul(sc.x).div(c.mul(c)) as N));
    });
    return out;
  }), { name: "ssPolygon", type: "vec2", inputs: [{ name: "lat", type: "float" }, { name: "lon", type: "float" }] });

  /**
   * The bands' and polar jet's wind, m/s east and north, and their stream function, m²/s (stirred-carry.ts `bandWind`
   * and `bandPsi`): the two read the same edge, so they are worked out as one.
   */
  const bands: N = inline(Fn(([lat, lon, cosLat]: [N, N, N]) => {
    const h = select(lat.greaterThanEqual(0), float(1), float(-1)).toVar();
    const r = float(90).sub(abs(lat)).div(DEG).mul(aKm).toVar();
    const pe = polygon(lat, lon).toVar();
    const edge = pe.x;
    const slope = pe.y;
    // The row whose band is read here, and how the wind there turns to follow the edge: this row, unturned, away from it.
    const latRho = lat.toVar();
    const rho = r.toVar();
    const turn = vec2(1, 0).toVar();
    If(slope.notEqual(0).or(edge.notEqual(rJet)), () => {
      const inside = r.lessThan(edge).toVar();
      const x = r.div(edge).toVar();
      const q = float(1).sub(x.mul(x)).toVar();
      const trIn = x.mul(4).mul(q).div(edge).toVar();
      const z = r.sub(edge).div(LN).toVar();
      const tOut = exp(z.mul(z).negate()).toVar();
      const trOut = z.mul(-2).div(LN).mul(tOut).toVar();
      const tt = select(inside, float(1).sub(q.mul(q)), tOut);
      const tr = select(inside, trIn, trOut);
      const te = select(inside, x.negate().mul(trIn), trOut.negate());
      const off = rJet.sub(edge);
      rho.assign(r.add(off.mul(tt)));
      latRho.assign(h.mul(float(90).sub(clamp(rho.div(aKm).mul(DEG), 0, 180))));
      turn.assign(vec2(float(1).add(off.mul(tr)) as N, h.mul(slope.negate().mul(tt).add(off.mul(te).mul(slope))).div(aKm.mul(cosLat as N) as N) as N));
    });
    const u: N = zonal(latRho) as N;
    const x = clamp(rho.div(aKm).mul(DEG).div(psiStep), 0, psiCount.sub(1));
    const k = min(floor(x), psiCount.sub(2));
    const north = h.greaterThan(0);
    const a0 = select(north, at(textures.psiN, k).x, at(textures.psiS, k).x).toVar();
    const a1 = select(north, at(textures.psiN, k.add(1)).x, at(textures.psiS, k.add(1)).x).toVar();
    const psi = a0.add(a1.sub(a0).mul(x.sub(k))).toVar();
    return vec3(turn.mul(u) as N, select(north, psi, psiSouth.sub(psi)) as N);
  }), { name: "ssBands", type: "vec3", inputs: [{ name: "lat", type: "float" }, { name: "lon", type: "float" }, { name: "cosLat", type: "float" }] });

  /** How firmly a pole's polygon holds cloud at a place (stirred-carry.ts `polygonHold`). */
  const polygonHold: N = inline(Fn(([lat, lon]: [N, N]) => {
    const sides = select(lat.greaterThanEqual(0), sidesN, sidesS);
    const r = float(90).sub(abs(lat)).div(DEG).mul(aKm);
    const edge = polygon(lat, lon).x;
    const z = r.sub(edge).div(LN);
    const hold = select(r.lessThan(edge), float(1), exp(z.mul(z).negate()));
    return select(sides.greaterThan(0), hold, float(0));
  }), { name: "ssHold", type: "float", inputs: [{ name: "lat", type: "float" }, { name: "lon", type: "float" }] });

  /** A storm's centre and frame on a day, and its ellipse: [c, east, north] and (k, half size, km). */
  const stormAt = (slat: N, slon: N, size: N, aspect: N) => {
    const c = unitOf(slat, slon);
    const e = eastOf(c);
    return { c, e, n: northOf(c, e), k: select(aspect.greaterThan(0), sqrt(aspect), float(1)), rr: max(size, 1).mul(0.5) };
  };
  type Storm = ReturnType<typeof stormAt>;
  /** A storm's distance in its own radii, in its ellipse. */
  const stormR = (pp: N, S: Storm): N => {
    const way = vec2(dot(pp, S.e), dot(pp, S.n)).toVar();
    const len = length(way).toVar();
    const d = angle(pp, S.c).mul(aKm);
    // At the centre itself the way has no direction, and no length.
    return select(len.lessThan(1e-15), float(0), d.div(max(len, 1e-30)).mul(length(way.mul(vec2(float(1).div(S.k), S.k)))).div(S.rr)).toVar();
  };

  /** The quintic taper of a vortex between 2.5 and 3 radii. */
  const taperOf = (x: N): N => smooth5(float(3).sub(x).div(0.5));
  const taperSlope = (x: N): N => slope5(float(3).sub(x).div(0.5)).mul(-60);
  const shield = (r: N): N => smooth5(r.sub(1).div(0.5));

  /**
   * A storm's stream function at a place, m²/s: tapered between 3 and 4 radii, and screened past the jets that hold it
   * (JB8, stirred-carry.ts `stormScreen`; `held` is its holds' latitudes, widths and holds, `slat` its centre's).
   */
  const stormPhi = (pp: N, x: N, q: N, slat: N, held: [N, N, N]): N => {
    const [hLat, hW, hH] = held;
    const away = select(hLat.greaterThan(vec4(slat)), vec4(1, 1, 1, 1), vec4(-1, -1, -1, -1));
    const u = away.mul(latOf(pp).sub(hLat)).div(hW).add(1).div(2);
    const f = vec4(1, 1, 1, 1).sub(hH.mul(smooth5(u)));
    const screen = f.x.mul(f.y).mul(f.z).mul(f.w);
    return q.negate().mul(exp(float(0.5).mul(float(1).sub(x.mul(x))))).mul(smooth5(float(4).sub(x))).mul(screen);
  };

  /** The eddies' winds along the surface and their stream function at a place (vec4: wind, Ψ). */
  const eddySum: N = inline(Fn(([pp, lat, lon, e, n, day]: [N, N, N, N, N, N]) => {
    const out = vec4(0, 0, 0, 0).toVar();
    const raw = floor(day.div(GRID_D));
    If(raw.greaterThanEqual(0).and(raw.lessThanEqual(bins)), () => {
      const bin = min(raw, bins.sub(1));
      const row = clamp(floor(lat.add(90).div(CELL_DEG)), 0, ROWS - 1);
      // The place's longitude in its row's frame, turned back to the bin's start (packCarry files the eddies so).
      const turned = lon.sub(at(textures.rates, row).x.mul(day.sub(bin.mul(GRID_D))));
      const col = clamp(floor(wrapLon(turned).add(180).div(CELL_DEG)), 0, COLS - 1);
      const cell = at(textures.grid, bin.mul(ROWS * COLS).add(row.mul(COLS)).add(col));
      // Where its list starts, in two parts (stirred-pack.ts `SPLIT`): the whole of it is past a float's whole numbers.
      const first = int(cell.x).mul(SPLIT).add(int(cell.y));
      const count = int(cell.z);
      Loop({ start: int(0), end: count, type: "int", condition: "<" }, ({ i }: { i: N }) => {
        const idx = at(textures.list, first.add(i), listW).x;
        const e0 = at(textures.eddies, idx.mul(EDDY_TEXELS));
        const e1 = at(textures.eddies, idx.mul(EDDY_TEXELS).add(1));
        const born = e1.y;
        const ends = e1.z;
        const alive = day.greaterThanEqual(born).and(day.lessThan(ends)).and(ends.greaterThan(born));
        const e0Wave = sinCos2(vec2(float(Math.PI).mul(day.sub(born)).div(ends.sub(born)) as N, e0.x.div(DEG) as N));
        const sx = e0Wave.s.x;
        const s = select(alive, e0.w.mul(sx).mul(sx), float(0));
        const r = e0.z.mul(500);
        const up = vec2(e0Wave.s.y, e0Wave.c.y);
        const clon = e0.y.add(e1.w.mul(day.sub(born)).mul(DAY_S).div(A.mul(max(up.y, 1e-6))).mul(DEG));
        const round = sinCos(clon.div(DEG));
        const c = vec3(up.y.mul(round.y) as N, up.y.mul(round.x) as N, up.x as N);
        const sigma = angle(pp, c);
        const d = sigma.mul(A);
        const x = d.div(r);
        const x2 = x.mul(x);
        If(s.greaterThan(0).and(x2.lessThanEqual(9)), () => {
          const h = select(e0.x.greaterThanEqual(0), float(1), float(-1));
          const q = e1.x.mul(h).mul(TURN).mul(s).mul(r);
          const ex = exp(float(0.5).mul(float(1).sub(x2)));
          const w = taperOf(x);
          const dw = taperSlope(x);
          const sn = length(cross(pp, c));
          const dphi = q.mul(ex).div(r).mul(x.mul(w).sub(dw));
          const ok = sn.greaterThan(1e-12);
          // Held by the jets in reach (JB1, stirred-carry.ts `holdFactor`): Ψ times B(φ) = Π (1 − h exp(−z²)).
          const hLat = at(textures.eddies, idx.mul(EDDY_TEXELS).add(2));
          const hW = at(textures.eddies, idx.mul(EDDY_TEXELS).add(3));
          const hH = at(textures.eddies, idx.mul(EDDY_TEXELS).add(4));
          const z = lat.sub(hLat).div(hW);
          const g = hH.mul(exp(z.mul(z).negate()));
          const f = vec4(1, 1, 1, 1).sub(g);
          const df = g.mul(2).mul(z).div(hW.div(DEG).mul(A));
          // The product and its slope, one core at a time.
          const b01 = f.x.mul(f.y);
          const d01 = df.x.mul(f.y).add(f.x.mul(df.y));
          const b23 = f.z.mul(f.w);
          const d23 = df.z.mul(f.w).add(f.z.mul(df.w));
          const bb = b01.mul(b23);
          const dbb = d01.mul(b23).add(b01.mul(d23));
          const psiE = q.negate().mul(ex).mul(w);
          const u = select(ok, dphi.mul(dot(n, c)).div(sn).mul(bb).sub(psiE.mul(dbb)), float(0));
          const v = select(ok, dphi.negate().mul(dot(e, c)).div(sn).mul(bb), float(0));
          out.addAssign(vec4(e.mul(u).add(n.mul(v)), psiE.mul(bb)));
        });
      });
    });
    return out;
  }), { name: "ssEddies", type: "vec4", inputs: [{ name: "p", type: "vec3" }, { name: "lat", type: "float" }, { name: "lon", type: "float" }, { name: "e", type: "vec3" }, { name: "n", type: "vec3" }, { name: "day", type: "float" }] });

  const storm = (i: N, k: number): N => at(textures.storms, int(i).mul(STORM_TEXELS).add(k));
  /** A live storm's centre on a day. */
  const stormLon = (s0: N, s2: N, day: N): N => wrapLon(s0.y.add(s2.y.mul(day.sub(s2.x))));

  /**
   * The wind at a place on a day, m/s along the surface (stirred-carry.ts `Carrier.wind`): the storms' own winds, and
   * the bands' and eddies' behind them, which a storm near the place turns with it as one body: Ψ' = Ψ + D (1 − G), D
   * the near storms' drift against Ψ here, weighed by 1 − shield, and G the product of their shields.
   *
   * Every piece is written once, for Direct3D builds the shader line by line and held the graphics card for four seconds
   * over 5,000 of them (Grand Zoom, 29 Dec 2026). So the place itself and the storms' centres share one loop, which reads
   * the bands and eddies at each, and a storm's slopes and its shield's are read in one loop of the places round here.
   */
  const wind: N = inline(Fn(([pp, day]: [N, N]) => {
    const e = eastOf(pp).toVar();
    const n = northOf(pp, e).toVar();
    const cosLat = length(pp.xy).toVar();
    const own = vec2(0, 0).toVar();
    const background = vec3(0, 0, 0).toVar();
    const psi0 = float(0).toVar();
    // A step for the shields, radians of a hundredth of a degree, wider than the processor's 1e-4: the drift term is
    // Ω a² times a difference of sin(lat) and the shield a difference of storm distances, and in floats a 1e-3 step left
    // a ten-thousandth of the wind in rounding, enough to move a first read near a storm by hundreds of kilometres
    // (Neptune's third storm on the field draws, 12 Dec 2026). The fields change over hundreds of kilometres, so 1 km of
    // step costs nothing in truncation.
    const wide = 1e-2 / DEG;
    // A step north, south, east and west: G, Σ x and Σ x δ at each; and G here.
    const g = vec4(1, 1, 1, 1).toVar();
    const sx = vec4(0, 0, 0, 0).toVar();
    const sd = vec4(0, 0, 0, 0).toVar();
    const g0 = float(1).toVar();
    // Round 0 is the place itself, and round i + 1 storm i.
    Loop({ start: int(0), end: int(uStorms).add(1), type: "int", condition: "<" }, ({ i: round }: { i: N }) => {
      const here = round.equal(0).toVar();
      const i = max(round.sub(1), 0).toVar();
      const s0 = storm(i, 0).toVar();
      const s1 = storm(i, 1).toVar();
      const s2 = storm(i, 2).toVar();
      If(here.or(day.greaterThanEqual(s1.z).and(day.lessThan(s1.w))), () => {
        const slon = stormLon(s0, s2, day).toVar();
        const at0 = stormAt(s0.x, slon, s0.z, s0.w);
        const S: Storm = { c: at0.c.toVar(), e: at0.e.toVar(), n: at0.n.toVar(), k: at0.k.toVar(), rr: at0.rr.toVar() };
        const r = select(here, float(0), stormR(pp, S)).toVar();
        const base = float(0).toVar();
        If(r.lessThan(1.6), () => {
          const c = select(here, pp, S.c).toVar();
          const where = latLonOf(c);
          const lat = where.x;
          const lon = where.y;
          const bw: N = bands(lat, lon, max(length((c as N).xy), 1e-9)).toVar();
          const ed = eddySum(c, lat, lon, e, n, day).toVar();
          If(here, () => {
            background.assign(e.mul(bw.x).add(n.mul(bw.y)).add(ed.xyz));
            psi0.assign(bw.z.add(ed.w));
          }).Else(() => {
            base.assign(bw.z.add(ed.w).sub(psi0));
            g0.mulAssign(shield(r));
          });
        });
        If(here.not().and(r.lessThanEqual(4.01)), () => {
          const held: [N, N, N] = [storm(i, 3).toVar(), storm(i, 4).toVar(), storm(i, 5).toVar()];
          const h = select(s0.x.greaterThanEqual(0), float(1), float(-1));
          const q = s1.y.mul(h).mul(TURN).mul(s1.x).mul(S.rr).mul(1000).toVar();
          const drift = s2.y.div(DEG).div(DAY_S).mul(A).mul(A).toVar();
          // The slopes of the storm's own winds across a hundredth of its radius (radians here, degrees in the processor's).
          const fine = S.rr.mul(10).div(A).toVar();
          const cp = max(cosLat, 1e-6);
          // Rounds 0 to 3 the storm's own winds, 4 to 7 its shield, where it is near: north, south, east, west.
          Loop({ start: int(0), end: select(r.lessThan(1.6), uSides.mul(2), uSides), type: "int", condition: "<" }, ({ i: j }: { i: N }) => {
            const shields = j.greaterThanEqual(4).toVar();
            const side = select(shields, j.sub(4), j).toVar();
            const which = one(side).toVar();
            const sign = which.x.add(which.z).sub(which.y).sub(which.w).toVar();
            const d = select(shields, float(wide), fine).toVar();
            const east = side.greaterThanEqual(2).toVar();
            // Up the meridian, or about the axis: by as much ground for the winds, by the same angle for the shield.
            const sc = small(select(east.and(shields.not()), d.div(cp), d).mul(sign)).toVar();
            const p: N = select(east, vec3(pp.x.mul(sc.y).sub(pp.y.mul(sc.x)), pp.x.mul(sc.x).add(pp.y.mul(sc.y)), pp.z), pp.mul(sc.y).add(n.mul(sc.x))).toVar();
            const x = stormR(p, S).toVar();
            If(shields, () => {
              const sv = shield(x).toVar();
              g.mulAssign(mix(vec4(1, 1, 1, 1), vec4(sv), which));
              // Never below nought: a whole shield can round to a hair over one.
              const wgt = which.mul(max(float(1).sub(sv), 0)).toVar();
              sx.addAssign(wgt);
              // The storm's drift against Ψ at a place: sin(lat) is the place's own z.
              sd.addAssign(wgt.mul(base.sub(drift.mul(p.z.sub(S.c.z)))));
            }).Else(() => {
              const slope = stormPhi(p, x, q, s0.x, held).mul(sign).div(d.mul(2)).div(A);
              own.addAssign(select(east, vec2(0, slope), vec2(slope.negate(), 0)));
            });
          });
        });
      });
    });
    const chi = sd.div(max(sx, vec4(1e-30, 1e-30, 1e-30, 1e-30))).mul(vec4(1, 1, 1, 1).sub(g)).toVar();
    const step = 2 * wide;
    const ux = chi.y.sub(chi.x).div(step).div(A);
    const vx = chi.z.sub(chi.w).div(step).div(A.mul(max(cosLat, 1e-6)));
    return background.mul(g0).add(e.mul(own.x.add(ux))).add(n.mul(own.y.add(vx)));
  }), { name: "ssWind", type: "vec3", inputs: [{ name: "p", type: "vec3" }, { name: "day", type: "float" }] });

  /** One fourth-order Runge-Kutta step of h seconds (negative: backwards). */
  const step: N = inline(Fn(([pp, day, h]: [N, N, N]) => {
    const hd = h.div(DAY_S);
    const k1 = wind(pp, day);
    const k2 = wind(normalize(pp.add(k1.mul(h.mul(0.5).div(A)))), day.add(hd.mul(0.5)));
    const k3 = wind(normalize(pp.add(k2.mul(h.mul(0.5).div(A)))), day.add(hd.mul(0.5)));
    const k4 = wind(normalize(pp.add(k3.mul(h.div(A)))), day.add(hd));
    const v = k1.add(k2.mul(2)).add(k3.mul(2)).add(k4).div(6);
    return normalize(pp.add(v.mul(h.div(A))));
  }), { name: "ssStep", type: "vec3", inputs: [{ name: "p", type: "vec3" }, { name: "day", type: "float" }, { name: "h", type: "float" }] });

  /** Where today's face is read for cloud that was at x `age` days ago (stirred-carry.ts `readPlace`). */
  const readPlace: N = inline(Fn(([x, day, age]: [N, N, N]) => {
    const where = latLonOf(x);
    const lat = where.x;
    const lon = where.y;
    const then = day.sub(age).toVar();
    const row = zonal(lat).mul(age).mul(DAY_S).div(A.mul(max(length(x.xy), 1e-6))).mul(DEG);
    const band = float(1).sub(polygonHold(lat, lon)).mul(row);
    const g = float(0).toVar();
    const moved = float(0).toVar();
    Loop({ start: int(0), end: int(uStorms), type: "int", condition: "<" }, ({ i }: { i: N }) => {
      const s0 = storm(i, 0);
      const s1 = storm(i, 1);
      const s2 = storm(i, 2);
      If(then.greaterThanEqual(s1.z).and(then.lessThan(s1.w)), () => {
        const r = stormR(x, stormAt(s0.x, stormLon(s0, s2, then), s0.z, s0.w));
        const gs = exp(r.mul(r).negate());
        If(r.lessThanEqual(3).and(gs.greaterThan(g)), () => {
          g.assign(gs);
          moved.assign(s2.y.mul(age));
        });
      });
    });
    return vec2(lat, wrapLon(lon.add(select(g.greaterThan(0), moved, band))));
  }), { name: "ssRead", type: "vec2", inputs: [{ name: "x", type: "vec3" }, { name: "day", type: "float" }, { name: "age", type: "float" }] });

  const ij = () => ivec2(int(screenCoordinate.x), int(screenCoordinate.y));
  /** The ages a place's cloud is read at, by its band (stirred-pack.ts `ages`, up to MOST_READS). */
  const agesAt = (lat: N): N => {
    const a = min(abs(lat), 90);
    const x = select(a.lessThan(bandEdge.y), bandEdge.x.mul(a).div(bandEdge.y), bandEdge.x.add(jets.sub(bandEdge.x).mul(a.sub(bandEdge.y)).div(max(float(90).sub(bandEdge.y), 1e-6))));
    const k = min(floor(x), jets.sub(1));
    return at(textures.ages, k.add(select(lat.greaterThanEqual(0), float(0), jets))).toVar();
  };
  /** Read age `k` (a uniform or a number) of a vec4 of ages, and the one before it (0 before the first). */
  const one = (k: N): N => vec4(select(k.equal(0), 1, 0), select(k.equal(1), 1, 0), select(k.equal(2), 1, 0), select(k.equal(3), 1, 0));
  const ageOf = (ages: N, k: N): N => dot(ages, one(k));
  const ageBefore = (ages: N, k: N): N => dot(vec4(0, ages.xyz), one(k));
  /** A texture read swapped between draws (`.value`), so one shader serves every draw of a kind. */
  const swappable = (tex: Texture): N => textureLoad(tex, ij());
  /**
   * One wind of a fourth-order Runge-Kutta step, for every pixel, on the leg from read age k − 1 (today for the first)
   * to read age k: four draws (`part` 0 to 3) make a step, and `done` whole steps of the leg came before it. The state
   * is three textures: the place, the step's winds so far weighed 1, 2, 2, 1, and the wind just taken. A draw writes two
   * of them (the winds, or after the fourth the new place), never three: WebGPU promises no more than 32 bytes a pixel
   * written at once, and Chrome refused three float targets. Every leg steps as the place the path set out from; a place
   * whose leg is finished keeps its place.
   */
  const legMaterial = (stateTex: Texture) => {
    const m = raw();
    const uLeg = uniform(int(0));
    const done = uniform(float(0));
    const part = uniform(int(0));
    const state = swappable(stateTex);
    // Three textures, never one given twice: the builder makes one binding of a texture it meets again, and the three
    // could then not be swapped apart.
    const blank: [Texture, Texture] = [placeholder(4), placeholder(4)];
    const sums = swappable(blank[0]);
    const last = swappable(blank[1]);
    // Both results come of one function called once: the wind asked for from two outputs is written out for each.
    const taken: N = property("vec4", "ssTaken");
    const first: N = Fn(() => {
      const here: N = textureLoad(places, ij()).toVar();
      const ages: N = agesAt(here.x);
      const was = ageBefore(ages, uLeg).toVar();
      const days: N = ageOf(ages, uLeg).sub(was).toVar();
      const dt = select(abs(here.x).greaterThanEqual(polyLat), dtPoly, dtS);
      const n = select(days.greaterThan(0), max(ceil(days.mul(DAY_S).div(dt)), 1), float(0)).toVar();
      // Backwards, so each step is of −h seconds.
      const h: N = days.mul(DAY_S).div(max(n, 1)).toVar();
      const q: N = state.xyz.toVar();
      const k: N = vec3(0, 0, 0).toVar();
      const out: N = select(part.equal(3), q, vec3(0, 0, 0)).toVar();
      If(done.lessThan(n), () => {
        const day = uDay.sub(was).sub(done.mul(h).div(DAY_S));
        // How far into the step this wind is taken: its start, its middle twice, its end.
        const into = select(part.equal(0), float(0), select(part.equal(3), float(1), float(0.5))).toVar();
        const at: N = q.toVar();
        If(part.greaterThan(0), () => {
          at.assign(normalize(q.sub(last.xyz.mul(h.mul(into).div(A)))));
        });
        k.assign(wind(at, day.sub(h.div(DAY_S).mul(into)).toVar()));
        If(part.equal(0), () => {
          out.assign(k);
        }).ElseIf(part.lessThan(3), () => {
          out.assign(sums.xyz.add(k.mul(2)));
        }).Else(() => {
          out.assign(normalize(q.sub(sums.xyz.add(k).div(6).mul(h.div(A)))));
        });
      });
      taken.assign(vec4(k, 0));
      return vec4(out, 0);
    })();
    m.fragmentNode = outputStruct(first, taken);
    return { material: m, state, sums, last, blank, leg: uLeg, done, part };
  };
  /** Where today's face is read for the cloud at a leg's end (read age k): vec4(lat, lon, 0, 0). */
  const readMaterial = (stateTex: Texture) => {
    const m = raw();
    const uRead = uniform(int(0));
    const state = swappable(stateTex);
    m.fragmentNode = Fn(() => {
      const here = textureLoad(places, ij());
      return vec4(readPlace(state.xyz, uDay, ageOf(agesAt(here.x), uRead)), 0, 0);
    })();
    return { material: m, state, read: uRead };
  };
  /**
   * What the carrying reads at each place, for its tests: 0, the place and its first two read ages; 1, the wind there
   * today (east, north) and the bands' wind alone; 2, the place one step of `h` seconds back from today, and how far a
   * place's own lat and lon come back from it.
   */
  const probeMaterial = (kind: 0 | 1 | 2, h = 0) => {
    const m = raw();
    m.fragmentNode = Fn(() => {
      const here = textureLoad(places, ij());
      const pp = unitOf(here.x, here.y);
      if (kind === 0) return vec4(here.xy, agesAt(here.x).xy);
      if (kind === 1) {
        const v = wind(pp, uDay);
        const e = eastOf(pp);
        return vec4(dot(v, e), dot(v, northOf(pp, e)), bands(here.x, here.y, max(length(pp.xy), 1e-9)).xy);
      }
      const q = step(pp, uDay, float(-h));
      return vec4(latLonOf(q), latLonOf(pp).sub(here.xy));
    })();
    return m;
  };
  return {
    legMaterial,
    readMaterial,
    probeMaterial,
    load,
    dispose() {
      for (const x of Object.values(textures)) x.dispose();
      places.dispose();
    },
  };
}

/** What the carrying asks of a WebGPU device (so no WebGPU type package is needed). */
interface Device {
  limits: { maxTextureDimension2D: number };
  queue: { onSubmittedWorkDone(): Promise<void> };
  pushErrorScope(filter: "validation" | "out-of-memory"): void;
  popErrorScope(): Promise<{ message: string } | null>;
}

/** The largest texture side the renderer's device allows. */
function maxSide(renderer: WebGPURenderer): number {
  const b = renderer.backend as { device?: Device | null; gl?: WebGL2RenderingContext };
  if (b.device) return b.device.limits.maxTextureDimension2D;
  if (b.gl) return b.gl.getParameter(b.gl.MAX_TEXTURE_SIZE) as number;
  return 8192;
}

/**
 * A promise kept when the GPU has done everything asked of it so far: WebGPU's own signal, or a fence on WebGL2
 * looked at between tasks. Nothing is read back, and no frame is waited for (JB4: on AC-ProArt a texel read back took
 * 5 ms and the frame wait 5 ms more after every 7 ms of work, 1 Dec).
 */
export function doneSignal(renderer: WebGPURenderer): () => Promise<void> {
  const b = renderer.backend as { device?: Device | null; gl?: WebGL2RenderingContext };
  const device = b.device;
  if (device) return () => device.queue.onSubmittedWorkDone();
  const gl = b.gl;
  if (!gl) return () => Promise.resolve();
  return () => {
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    return new Promise<void>((done, fail) => {
      const look = () => {
        const r = gl.clientWaitSync(sync!, 0, 0);
        if (r === gl.TIMEOUT_EXPIRED) return void setTimeout(look, 0);
        gl.deleteSync(sync);
        if (r === gl.WAIT_FAILED) fail(new Error("the GPU's fence failed"));
        else done();
      };
      look();
    });
  };
}

type Program = ReturnType<typeof carryProgram>;
/** Each renderer's program and materials, built on its first still and kept for the next (the view's GPU of its own). */
type Kept = { prog: Program; leg?: ReturnType<Program["legMaterial"]>; read?: ReturnType<Program["readMaterial"]>; built: Set<MeshBasicNodeMaterial> };
const programs = new WeakMap<WebGPURenderer, Kept>();

/** How a carrying went, for the package's measurements (JB4). */
export interface CarryStats {
  draws: number;
  batches: number;
  compileMs: number;
  gpuMs: number;
  totalMs: number;
  steps: number[];
}

/**
 * Carry every place given (lat, lon in degrees, `width` × `height` of them, row by row) back on the GPU, along one
 * path through each of its read ages, in fixed steps of four draws each (`legMaterial`), the state kept between draws in
 * float targets, so no one draw runs long enough to stall the device. Draws go in batches sized
 * to `budgetMs` of the GPU's time, two batches in flight, each waited on by the GPU's own done signal: the GPU is never
 * left idle waiting on the page, and no batch holds it long from the view's own frames. Returns, per place, each read
 * age's lat and lon in turn (two ages: younger lat, lon, older lat, lon, as before JB3).
 */
export async function carryOnGpu(renderer: WebGPURenderer, p: PackedCarry, places: Float32Array, width: number, height: number, opts: { budgetMs?: number; stats?: (s: CarryStats) => void; between?: () => Promise<boolean>; probe?: { kind: 0 | 1 | 2; h?: number } } = {}): Promise<Float32Array> {
  const began = performance.now();
  // Every table texture must fit the device: a texture too tall to exist is not an error three.js throws, it only
  // leaves every draw after it invalid, and the carrying would return its places unmoved (AC-ProArt, 28 Nov).
  const side = maxSide(renderer);
  const tallest = Math.max(p.list.length / p.listW, ...[p.u.length, p.psiN.length, p.psiS.length, p.storms.length / 4, p.eddies.length / 4, p.grid.length / 4].map((n) => n / W));
  const widest = Math.max(p.listW, W, width);
  if (tallest > side || widest > side || height > side) throw new Error(`the carry table needs a texture ${widest} wide and ${Math.ceil(tallest)} tall; this device allows ${side}`);
  const device = (renderer.backend as { device?: Device | null }).device ?? null;
  device?.pushErrorScope("out-of-memory");
  device?.pushErrorScope("validation");
  const tex = (data: Float32Array, format: typeof RGFormat | typeof RGBAFormat) => {
    const x = new DataTexture(data, width, height, format, FloatType);
    x.magFilter = NearestFilter;
    x.minFilter = NearestFilter;
    x.generateMipmaps = false;
    x.needsUpdate = true;
    return x;
  };
  const kept: Kept = programs.get(renderer) ?? { prog: carryProgram(), built: new Set<MeshBasicNodeMaterial>() };
  programs.set(renderer, kept);
  const prog = kept.prog;
  prog.load(p, places, width, height);
  const target = () => new RenderTarget(width, height, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
  // The path starts from the places themselves.
  const init = new Float32Array(width * height * 4);
  for (let k = 0; k < width * height; k++) {
    const la = places[k * 2]! / DEG;
    const lo = places[k * 2 + 1]! / DEG;
    init.set([Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la), 0], k * 4);
  }
  const initTex = tex(init, RGBAFormat);
  const states = () => new RenderTarget(width, height, { count: 2, type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
  const targets = [states(), states(), states()];
  const reads = Array.from({ length: opts.probe ? 1 : p.reads }, target);
  const scene = new Scene();
  const quad = new Mesh(new PlaneGeometry(2, 2));
  scene.add(quad);
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  cam.position.z = 0.5;
  const was = renderer.getRenderTarget();
  const materials: { dispose(): void }[] = [];
  const done = doneSignal(renderer);
  const budget = opts.budgetMs ?? 8;
  const stats: CarryStats = { draws: 0, batches: 0, compileMs: 0, gpuMs: 0, totalMs: 0, steps: [] };
  const built = kept.built;
  // Batches in flight, each with when it was asked for.
  const flying: { kept: Promise<void>; draws: number }[] = [];
  let batch = 1;
  let inBatch = 0;
  let lastKept = 0;
  const settle = async () => {
    const f = flying.shift()!;
    await f.kept;
    const now = performance.now();
    // With the next batch already queued behind it, the time between two batches' ends is the GPU's own time on one.
    const took = lastKept ? now - lastKept : 0;
    lastKept = now;
    stats.gpuMs += took;
    if (took && took < budget / 2 && batch < 4096) batch *= 2;
    else if (took > budget && batch > 1) batch = Math.max(1, batch >> 1);
  };
  const draw = async (m: MeshBasicNodeMaterial, into: RenderTarget) => {
    quad.material = m;
    renderer.setRenderTarget(into);
    // Each material's shader is built once, before its first draw, without holding the page (the carrying's is large).
    if (!built.has(m)) {
      built.add(m);
      const t0 = performance.now();
      await renderer.compileAsync(scene, cam);
      stats.compileMs += performance.now() - t0;
      lastKept = 0;
    }
    renderer.render(scene, cam);
    stats.draws++;
    if (++inBatch < batch) return;
    inBatch = 0;
    stats.batches++;
    flying.push({ kept: done(), draws: batch });
    if (flying.length >= 2) await settle();
    // The person first (stir-pace.ts): a wait here is not the card's time on a batch.
    if (opts.between && (await opts.between())) lastKept = 0;
  };
  const finish = async () => {
    if (inBatch) {
      inBatch = 0;
      flying.push({ kept: done(), draws: 0 });
    }
    while (flying.length) await settle();
  };
  // A target reads back from the bottom row up on WebGL, while the shaders count rows from the top as WebGPU does.
  const readBack = async (rt: RenderTarget): Promise<Float32Array> => {
    const px = (await renderer.readRenderTargetPixelsAsync(rt, 0, 0, width, height)) as Float32Array;
    if (!(renderer.backend as { isWebGLBackend?: boolean }).isWebGLBackend) return px;
    const out = new Float32Array(px.length);
    const row = width * 4;
    for (let j = 0; j < height; j++) out.set(px.subarray((height - 1 - j) * row, (height - j) * row), j * row);
    return out;
  };
  let popped = false;
  try {
    if (opts.probe) {
      const m = prog.probeMaterial(opts.probe.kind, opts.probe.h);
      materials.push(m);
      await draw(m, reads[0]!);
      await finish();
      return await readBack(reads[0]!);
    }
    const legs = legSteps(p);
    stats.steps = legs;
    // One shader for every step of every leg and one to read: their state textures are swapped between draws, so each is
    // built once (it was built three times over, 12.5 s on AC-ProArt, 1 Dec).
    kept.leg ??= prog.legMaterial(initTex);
    kept.read ??= prog.readMaterial(initTex);
    const { leg, read } = kept;
    // Where the place is kept, and the winds; each draw writes to a target that holds neither.
    let place: Texture = initTex;
    let winds: Texture[] = leg.blank;
    for (let r = 0; r < p.reads; r++) {
      leg.leg.value = r;
      for (let d = 0; d < legs[r]!; d++) {
        leg.done.value = d;
        for (let part = 0; part < 4; part++) {
          leg.part.value = part;
          leg.state.value = place;
          [leg.sums.value, leg.last.value] = winds as [Texture, Texture];
          const rt = targets.find((t) => t.textures[0] !== place && t.textures[0] !== winds[0])!;
          await draw(leg.material, rt);
          if (part < 3) winds = rt.textures;
          else place = rt.textures[0]!;
        }
      }
      read.state.value = place;
      read.read.value = r;
      await draw(read.material, reads[r]!);
    }
    await finish();
    const got = await Promise.all(reads.map(readBack));
    // Each place's read ages in turn.
    const out = new Float32Array(width * height * 2 * p.reads);
    for (let i = 0; i < width * height; i++)
      for (let r = 0; r < p.reads; r++) {
        out[(i * p.reads + r) * 2] = got[r]![i * 4]!;
        out[(i * p.reads + r) * 2 + 1] = got[r]![i * 4 + 1]!;
      }
    // Any error on the way leaves the places unmoved or wrong: refuse them rather than show them.
    const bad = (await device?.popErrorScope()) ?? null;
    const oom = (await device?.popErrorScope()) ?? null;
    popped = true;
    if (bad || oom) throw new Error(`the GPU refused the carrying: ${(bad ?? oom)!.message}`);
    stats.totalMs = performance.now() - began;
    opts.stats?.(stats);
    return out;
  } finally {
    if (!popped) void device?.popErrorScope().then(() => device.popErrorScope()).catch(() => {});
    renderer.setRenderTarget(was);
    for (const m of materials) m.dispose();
    for (const r of [...targets, ...reads]) r.dispose();
    initTex.dispose();
  }
}
