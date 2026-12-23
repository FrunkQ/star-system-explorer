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

import { ClampToEdgeWrapping, DataTexture, type Texture, FloatType, Mesh, NearestFilter, NoBlending, OrthographicCamera, PlaneGeometry, RedFormat, RGBAFormat, RenderTarget, RGFormat, Scene } from "three";
import { MeshBasicNodeMaterial, type WebGPURenderer } from "three/webgpu";
import { Fn, If, Loop, abs, atan, ceil, clamp, cross, dot, exp, float, floor, int, ivec2, length, max, min, normalize, screenCoordinate, select, sqrt, outputStruct, property, textureLoad, uniform, vec2, vec3, vec4 } from "three/tsl";
import { CELL_DEG, COLS, EDDY_TEXELS, GRID_D, ROWS, SPLIT, STORM_TEXELS, W, legSteps, type PackedCarry } from "./stirred-pack.ts";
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
  const bins = uniform(1);
  const listW = uniform(W);
  // The table's textures are data read by index, never pictures, so they are never flipped. On WebGL three.js adds a
  // flip check per texture (a uniform it declares as it builds), and inside a shader function of its own that uniform
  // is given the texture's name (three r187): the check is left out here.
  const at = (tex: DataTexture, i: N, w: N = W): N => {
    const node = textureLoad(tex, ivec2(int(i).mod(int(w)), int(i).div(int(w))));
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
    uDay.value = t.day - t.day0;
    uStorms.value = p.stormCount;
    sidesN.value = poleN?.polygon_sides ?? 0;
    sidesS.value = poleS?.polygon_sides ?? 0;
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
    bins.value = p.bins;
    listW.value = p.listW;
  };

  const unitOf = (lat: N, lon: N): N => {
    const a = sinCos(lat.div(DEG));
    const b = sinCos(lon.div(DEG));
    return vec3(a.y.mul(b.y), a.y.mul(b.x), a.x);
  };
  // Sine and cosine written out for the same reason: a quarter turn taken off (π/2 in two parts, so nothing is lost
  // taking it), then the series to the twelfth power, good to the float's grain over the quarter turn left.
  const sinCos: N = inline(Fn(([a]: [N]) => {
    const q = floor(a.mul(2 / Math.PI).add(0.5));
    const r = a.sub(q.mul(1.5707963705062866)).sub(q.mul(-4.371139000186243e-8));
    const r2 = r.mul(r);
    // Horner's rule on r²: sin r = r (1 − r²/3! + r⁴/5! − …), cos r = 1 − r²/2! + r⁴/4! − ….
    const series = (terms: number[]): N => terms.reduceRight((acc: N, c: number) => acc.mul(r2).add(c), float(0));
    const sn = r.mul(series([1, -1 / 6, 1 / 120, -1 / 5040, 1 / 362880, -1 / 39916800]));
    const cs = series([1, -1 / 2, 1 / 24, -1 / 720, 1 / 40320, -1 / 3628800, 1 / 479001600]);
    const m = q.sub(floor(q.div(4)).mul(4));
    // The quarter turns taken off: 0 (s, c), 1 (c, −s), 2 (−s, −c), 3 (−c, s).
    const odd = m.equal(1).or(m.equal(3));
    const sx = select(odd, cs, sn).mul(select(m.greaterThanEqual(2), float(-1), float(1)));
    const cx = select(odd, sn, cs).mul(select(m.equal(1).or(m.equal(2)), float(-1), float(1)));
    return vec2(sx, cx);
  }), { name: "ssSinCos", type: "vec2", inputs: [{ name: "a", type: "float" }] });
  // The arc tangent written out: some GPUs' own (SwiftShader's among them) are off by 1e-4 radians, kilometres on a
  // giant, where this is good to the float's own grain. Halved twice to under tan(π/8), then eight terms of the series.
  const atan2: N = inline(Fn(([y, x]: [N, N]) => {
    const ax = abs(x);
    const ay = abs(y);
    const big = max(ax, ay);
    const tt = min(ax, ay).div(max(big, 1e-30)).toVar();
    const far = tt.greaterThan(Math.SQRT2 - 1);
    tt.assign(select(far, tt.sub(1).div(tt.add(1)), tt));
    const t2 = tt.mul(tt);
    let series: N = float(-1 / 15);
    for (const k of [13, 11, 9, 7, 5, 3]) series = series.mul(t2).add((k % 4 === 1 ? 1 : -1) / k);
    series = series.mul(t2).add(1).mul(tt);
    const r = series.add(select(far, float(Math.PI / 4), float(0))).toVar();
    r.assign(select(ay.greaterThan(ax), float(Math.PI / 2).sub(r), r));
    r.assign(select(x.lessThan(0), float(Math.PI).sub(r), r));
    return select(y.lessThan(0), r.negate(), r);
  }), { name: "ssAtan2", type: "float", inputs: [{ name: "y", type: "float" }, { name: "x", type: "float" }] });
  const latOf = (q: N): N => atan2(q.z, length(q.xy)).mul(DEG);
  const lonOf = (q: N): N => atan2(q.y, q.x).mul(DEG);
  // A place's frame from the place itself, with no angles taken: east along the row, north up the meridian (at a pole,
  // east is taken as it is at longitude 0, as the processor's frame takes it).
  const eastOf = (q: N): N => {
    const l = length(q.xy);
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
    const c = length(a.sub(b));
    const c2 = c.mul(c);
    const near = c.mul(float(1).add(c2.mul(float(1 / 24).add(c2.mul(float(3 / 640).add(c2.mul(5 / 7168)))))));
    return select(c.lessThan(0.5), near, atan(length(cross(a, b)), dot(a, b)));
  };
  const wrapLon = (l: N): N => {
    const x = l.add(180).sub(floor(l.add(180).div(360)).mul(360));
    return x.sub(180);
  };
  const smooth5 = (x: N): N => x.mul(x).mul(x).mul(x.mul(x.mul(6).sub(15)).add(10));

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
      const k = rJet.mul(sinCos(float(Math.PI).div(sides)).y);
      out.assign(vec2(k.div(c) as N, k.mul(sc.x).div(c.mul(c)) as N));
    });
    return out;
  }), { name: "ssPolygon", type: "vec2", inputs: [{ name: "lat", type: "float" }, { name: "lon", type: "float" }] });

  /** The bands' and polar jet's wind, m/s [east, north] (stirred-carry.ts `bandWind`). */
  const bandWind: N = inline(Fn(([lat, lon]: [N, N]) => {
    const r = float(90).sub(abs(lat)).div(DEG).mul(aKm);
    const pe = polygon(lat, lon);
    const edge = pe.x;
    const slope = pe.y;
    const out = vec2(zonal(lat), 0).toVar();
    If(slope.notEqual(0).or(edge.notEqual(rJet)), () => {
      const h = select(lat.greaterThanEqual(0), float(1), float(-1));
      const inside = r.lessThan(edge);
      const x = r.div(edge);
      const q = float(1).sub(x.mul(x));
      const trIn = x.mul(4).mul(q).div(edge);
      const z = r.sub(edge).div(LN);
      const tOut = exp(z.mul(z).negate());
      const trOut = z.mul(-2).div(LN).mul(tOut);
      const tt = select(inside, float(1).sub(q.mul(q)), tOut);
      const tr = select(inside, trIn, trOut);
      const te = select(inside, x.negate().mul(trIn), trOut.negate());
      const off = rJet.sub(edge);
      const rho = r.add(off.mul(tt));
      const rhoR = float(1).add(off.mul(tr));
      const rhoL = slope.negate().mul(tt).add(off.mul(te).mul(slope));
      const latRho = h.mul(float(90).sub(clamp(rho.div(aKm).mul(DEG), 0, 180)));
      const u: N = zonal(latRho) as N;
      out.assign(vec2(u.mul(rhoR) as N, h.mul(u).mul(rhoL).div(aKm.mul(max(sinCos(lat.div(DEG)).y, 1e-9) as N) as N) as N));
    });
    return out;
  }), { name: "ssBandWind", type: "vec2", inputs: [{ name: "lat", type: "float" }, { name: "lon", type: "float" }] });

  /** The bands' stream function at a place, m²/s (stirred-carry.ts `bandPsi`). */
  const bandPsi: N = inline(Fn(([lat, lon]: [N, N]) => {
    const r = float(90).sub(abs(lat)).div(DEG).mul(aKm);
    const pe = polygon(lat, lon);
    const edge = pe.x;
    const rho = r.toVar();
    If(pe.y.notEqual(0).or(edge.notEqual(rJet)), () => {
      const x = r.div(edge);
      const q = float(1).sub(x.mul(x));
      const z = r.sub(edge).div(LN);
      const tt = select(r.lessThan(edge), float(1).sub(q.mul(q)), exp(z.mul(z).negate()));
      rho.assign(r.add(rJet.sub(edge).mul(tt)));
    });
    const x = clamp(rho.div(aKm).mul(DEG).div(psiStep), 0, psiCount.sub(1));
    const k = min(floor(x), psiCount.sub(2));
    const f = x.sub(k);
    const north = lat.greaterThanEqual(0);
    const a0 = select(north, at(textures.psiN, k).x, at(textures.psiS, k).x);
    const a1 = select(north, at(textures.psiN, k.add(1)).x, at(textures.psiS, k.add(1)).x);
    const psi = a0.add(a1.sub(a0).mul(f));
    return select(north, psi, psiSouth.sub(psi));
  }), { name: "ssBandPsi", type: "float", inputs: [{ name: "lat", type: "float" }, { name: "lon", type: "float" }] });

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
    const pe = dot(pp, S.e);
    const pn = dot(pp, S.n);
    const len = sqrt(pe.mul(pe).add(pn.mul(pn)));
    const d = angle(pp, S.c).mul(aKm);
    const x = select(len.lessThan(1e-15), float(0), d.mul(pe).div(len));
    const y = select(len.lessThan(1e-15), float(0), d.mul(pn).div(len));
    return sqrt(x.div(S.k).mul(x.div(S.k)).add(y.mul(S.k).mul(y.mul(S.k)))).div(S.rr);
  };

  /** The quintic taper of a vortex between 2.5 and 3 radii. */
  const taperOf = (x: N): N => smooth5(clamp(float(3).sub(x).div(0.5), 0, 1));
  const taperSlope = (x: N): N => {
    const tt = clamp(float(3).sub(x).div(0.5), 0, 1);
    return select(tt.greaterThan(0).and(tt.lessThan(1)), tt.mul(tt).mul(float(1).sub(tt)).mul(float(1).sub(tt)).mul(-60), float(0));
  };
  const shield = (r: N): N => smooth5(clamp(r.sub(1).div(0.5), 0, 1));

  /**
   * A storm's stream function at a place, m²/s: tapered between 3 and 4 radii, and screened past the jets that hold it
   * (JB8, stirred-carry.ts `stormScreen`; `held` is its holds' latitudes, widths and holds, `slat` its centre's).
   */
  const stormPhi = (pp: N, S: Storm, q: N, slat: N, held: [N, N, N]): N => {
    const x = stormR(pp, S);
    const [hLat, hW, hH] = held;
    const away = select(hLat.greaterThan(vec4(slat)), vec4(1, 1, 1, 1), vec4(-1, -1, -1, -1));
    const u = clamp(away.mul(latOf(pp).sub(hLat)).div(hW).add(1).div(2), 0, 1);
    const f = vec4(1, 1, 1, 1).sub(hH.mul(smooth5(u)));
    const screen = f.x.mul(f.y).mul(f.z).mul(f.w);
    return q.negate().mul(exp(float(0.5).mul(float(1).sub(x.mul(x))))).mul(smooth5(clamp(float(4).sub(x), 0, 1))).mul(screen);
  };

  /** The eddies' winds along the surface and their stream function at a place (vec4: wind, Ψ). */
  const eddySum: N = inline(Fn(([pp, day]: [N, N]) => {
    const lat = latOf(pp);
    const lon = lonOf(pp);
    const e = eastOf(pp);
    const n = northOf(pp, e);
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
        const sx = sinCos(float(Math.PI).mul(day.sub(born)).div(ends.sub(born))).x;
        const s = select(alive, e0.w.mul(sx).mul(sx), float(0));
        const r = e0.z.mul(500);
        const clon = e0.y.add(e1.w.mul(day.sub(born)).mul(DAY_S).div(A.mul(max(sinCos(e0.x.div(DEG)).y, 1e-6))).mul(DEG));
        const c = unitOf(e0.x, clon);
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
  }), { name: "ssEddies", type: "vec4", inputs: [{ name: "p", type: "vec3" }, { name: "day", type: "float" }] });

  const storm = (i: N, k: number): N => at(textures.storms, int(i).mul(STORM_TEXELS).add(k));
  /** A live storm's centre on a day. */
  const stormLon = (s0: N, s2: N, day: N): N => wrapLon(s0.y.add(s2.y.mul(day.sub(s2.x))));

  /** The wind at a place on a day, m/s along the surface (stirred-carry.ts `Carrier.wind`). */
  const wind: N = inline(Fn(([pp, day]: [N, N]) => {
    const lat = latOf(pp);
    const lon = lonOf(pp);
    const e = eastOf(pp);
    const n = northOf(pp, e);
    const cosLat = length(pp.xy);
    const own = vec2(0, 0).toVar();
    const near = int(0).toVar();
    Loop({ start: int(0), end: int(uStorms), type: "int", condition: "<" }, ({ i }: { i: N }) => {
      const s0 = storm(i, 0);
      const s1 = storm(i, 1);
      const s2 = storm(i, 2);
      If(day.greaterThanEqual(s1.z).and(day.lessThan(s1.w)), () => {
        const S = stormAt(s0.x, stormLon(s0, s2, day), s0.z, s0.w);
        const r = stormR(pp, S);
        If(r.lessThan(1.6), () => {
          near.addAssign(1);
        });
        If(r.lessThanEqual(4.01).and(cosLat.greaterThan(1e-6)), () => {
          const held: [N, N, N] = [storm(i, 3), storm(i, 4), storm(i, 5)];
          const h = select(s0.x.greaterThanEqual(0), float(1), float(-1));
          const q = s1.y.mul(h).mul(TURN).mul(s1.x).mul(S.rr).mul(1000);
          // The slopes across a hundredth of the storm's radius (dd in radians here, degrees in the processor's).
          const dd = S.rr.mul(10).div(A);
          const cp = cosLat;
          const dphi = stormPhi(upBy(pp, n, dd), S, q, s0.x, held).sub(stormPhi(upBy(pp, n, dd.negate()), S, q, s0.x, held)).div(dd.mul(2));
          const dlam = stormPhi(eastBy(pp, dd.div(cp)), S, q, s0.x, held).sub(stormPhi(eastBy(pp, dd.div(cp).negate()), S, q, s0.x, held)).div(dd.mul(2).div(cp));
          own.addAssign(vec2(dphi.negate().div(A), dlam.div(A.mul(cp))));
        });
      });
    });
    const ed = eddySum(pp, day);
    const bw = bandWind(lat, lon);
    const background = e.mul(bw.x).add(n.mul(bw.y)).add(ed.xyz);
    const out = e.mul(own.x).add(n.mul(own.y)).toVar();
    If(near.equal(0), () => {
      out.addAssign(background);
    }).Else(() => {
      // A storm turns as one body: Ψ' = Ψ + D (1 − G), D the near storms' drift against Ψ here, weighted by 1 − shield.
      const psi0 = bandPsi(lat, lon).add(ed.w);
      // A step, degrees, wider than the processor's 1e-4: the drift term is Ω a² times a difference of sin(lat) and the
      // shield a difference of storm distances, and in floats a 1e-3 step left a ten-thousandth of the wind in rounding,
      // enough to move a first read near a storm by hundreds of kilometres (Neptune's third storm on the field draws,
      // 12 Dec 2026). The fields change over hundreds of kilometres, so 1 km of step costs nothing in truncation.
      const dd = float(1e-2);
      // At the place and a step either way: [G, Σ x, Σ x δ] for north, south, east, west and here.
      const gN = float(1).toVar();
      const gS = float(1).toVar();
      const gE = float(1).toVar();
      const gW = float(1).toVar();
      const g0 = float(1).toVar();
      const wN = vec2(0, 0).toVar();
      const wS = vec2(0, 0).toVar();
      const wE = vec2(0, 0).toVar();
      const wW = vec2(0, 0).toVar();
      const cp = max(cosLat, 1e-6);
      // The four places a step either way, taken once for all the storms.
      const ddr = dd.div(DEG);
      const pN = upBy(pp, n, ddr);
      const pS = upBy(pp, n, ddr.negate());
      const pE = eastBy(pp, ddr);
      const pW = eastBy(pp, ddr.negate());
      Loop({ start: int(0), end: int(uStorms), type: "int", condition: "<" }, ({ i }: { i: N }) => {
        const s0 = storm(i, 0);
        const s1 = storm(i, 1);
        const s2 = storm(i, 2);
        If(day.greaterThanEqual(s1.z).and(day.lessThan(s1.w)), () => {
          const slon = stormLon(s0, s2, day);
          const S = stormAt(s0.x, slon, s0.z, s0.w);
          const r = stormR(pp, S);
          If(r.lessThan(1.6), () => {
            const psiC = bandPsi(s0.x, slon).add(eddySum(S.c, day).w);
            const om = s2.y.div(DEG).div(DAY_S);
            const base = psiC.sub(psi0);
            // The storm's drift against Ψ at a place: sin(lat) is the place's own z.
            const delta = (q: N) => base.sub(om.mul(A).mul(A).mul(q.z.sub(S.c.z)));
            const add = (g: N, wv: N, q: N) => {
              const sv: N = shield(stormR(q, S)) as N;
              const x: N = float(1).sub(sv) as N;
              g.mulAssign(sv);
              wv.addAssign(vec2(x, x.mul(delta(q)) as N));
            };
            add(gN, wN, pN);
            add(gS, wS, pS);
            add(gE, wE, pE);
            add(gW, wW, pW);
            g0.mulAssign(shield(r));
          });
        });
      });
      const chi = (g: N, wv: N): N => select(wv.x.greaterThan(0), wv.y.div(wv.x), float(0)).mul(float(1).sub(g));
      const step = dd.mul(2).div(DEG);
      const dPhi = chi(gN, wN).sub(chi(gS, wS)).div(step);
      const dLam = chi(gE, wE).sub(chi(gW, wW)).div(step);
      const ux = dPhi.negate().div(A);
      const vx = dLam.div(A.mul(cp));
      out.addAssign(background.mul(g0).add(e.mul(ux)).add(n.mul(vx)));
    });
    return out;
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
    const lat = latOf(x);
    const lon = lonOf(x);
    const then = day.sub(age);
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
    const j = jets;
    const k = min(floor(min(abs(lat).div(90), 1).mul(j)), j.sub(1));
    return at(textures.ages, select(lat.greaterThanEqual(0), k, j.add(k)));
  };
  /** Read age `k` (a uniform or a number) of a vec4 of ages, and the one before it (0 before the first). */
  const ageOf = (ages: N, k: N): N => select(k.equal(0), ages.x, select(k.equal(1), ages.y, select(k.equal(2), ages.z, ages.w)));
  const ageBefore = (ages: N, k: N): N => select(k.equal(0), float(0), ageOf(ages, k.sub(1)));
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
      const here: N = textureLoad(places, ij());
      const ages: N = agesAt(here.x);
      const was = ageBefore(ages, uLeg);
      const days: N = ageOf(ages, uLeg).sub(was);
      const dt = select(abs(here.x).greaterThanEqual(polyLat), dtPoly, dtS);
      const n = select(days.greaterThan(0), max(ceil(days.mul(DAY_S).div(dt)), 1), float(0));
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
        return vec4(dot(v, e), dot(v, northOf(pp, e)), bandWind(here.x, here.y));
      }
      const q = step(pp, uDay, float(-h));
      return vec4(latOf(q), lonOf(q), latOf(pp).sub(here.x), lonOf(pp).sub(here.y));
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
export async function carryOnGpu(renderer: WebGPURenderer, p: PackedCarry, places: Float32Array, width: number, height: number, opts: { budgetMs?: number; stats?: (s: CarryStats) => void; probe?: { kind: 0 | 1 | 2; h?: number } } = {}): Promise<Float32Array> {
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
