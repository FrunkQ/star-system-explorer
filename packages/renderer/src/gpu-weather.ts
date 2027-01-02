// The weather over the ground on the GPU (WX1): the cloud deck overhead and its shade, the murk of falling drops, wet
// ground, and the drops themselves, near the eye, as streaks and splashes. Alex, 25 Dec 2026: rain "is not necessarily
// water", behaves "as it would do at the speed/liquid", and is drawn "as a shader". So nothing is simulated: the
// kernel's few numbers for this liquid in this air (ground-weather.ts) are uniforms, and each streak's place is worked
// out in its own vertex from a hash and the time. A Titan rain falls slowly in fat drops because its numbers say so.
//
// One TSL source for WebGPU and WebGL2. Everything is camera-relative, as in gpu-surface.ts.
import { ClampToEdgeWrapping, DataTexture, DataUtils, DoubleSide, Group, HalfFloatType, InstancedBufferGeometry, BufferAttribute, LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector2, Vector3, type BufferGeometry } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { Fn, If, Loop, abs, clamp, cos, cross, dFdx, dFdy, dot, exp, float, floor, fract, hash, instanceIndex, int, ivec2, length, log2, max, min, mix, normalize, pow, select, sin, smoothstep, sqrt, step, texture, textureLoad, uniform, uv, varying, vec2, vec3, vec4, positionLocal } from "three/tsl";
import type { FlashAsk } from "../../ui-contract/src/index.ts";
import { tableUv, type AirTables } from "./air-tables.ts";
import type { AuroraSky } from "./aurora.ts";
import { makeAuroraGround } from "./gpu-aurora-ground.ts";
import { createFlash } from "./gpu-flash.ts";
import { fresnelNode } from "./sea-node.ts";
import { PATCH_N, type CloudPatch } from "./ground-cloud-patch.ts";
import { LUMP_HAIR, cloudLetsThrough, deepest, SOAK_PER_DEPTH, BELL_TOP, laidAt, DECK_CELLS, DECK_EDGE, DECK_MIX, DECK_N, UNDER_N, deckDrift, deckRepeats, deckTable, FILM_INDEX_UNKNOWN, fallsRound, landing, shellsAt, SHELLS, splashLasts, STREAK_S, wetness, type GroundWeather, type UnderDeck } from "./ground-weather.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The heads of a deck seen from above are this many times finer than its gaps. A whole number, so its drift still wraps. */
const TOPS_FINER = 3;
/** And finer still, each this many times finer than the last, down to lumps of about `SMOOTHED_M`. Whole numbers again. */
const TOPS_FINEST = [4, 16] as const;
/**
 * Sunlight wanders this far through a deck before it comes out, so nothing finer shows on it; from there up its light
 * varies as its scale to the third (Davis, Marshak, Cahalan and Wiscombe 1997, doi 10.1175/1520-0469(1997)054<0241:TLSBIS>2.0.CO;2:
 * a k^-5/3 spectrum above 200 to 400 m, steeper than k^-3 below).
 */
const SMOOTHED_M = [200, 400] as const;
/** The broad pattern of the tops: this share of the gaps' repeats a metre, turned by this cosine and sine. */
const TOPS_BROADER = 0.27;
const ASKEW = [Math.cos(0.65), Math.sin(0.65)] as const;
/** About this many lumps cross one repeat of it (`deckPattern`). */
const LUMPS_PER_REPEAT = 5;
/** The most light a flash throws on the ground, in the picture's own white times π (fudge register, WX2-flash). */
const DAZZLE = 5;
/** And the lumps of its underside over this many of its height above the ground. */
const UNDERSIDE_REPEATS = 9;
/** The deck is read no further along a ray than this, metres. */
const FARTHEST_M = 2e6;
/** How far under the deck's top its far edge is ragged, as a share of its thickness (fudge register, WX1-deck). */
const RAGGED = 0.12;
/** How strongly a streak shows where the eye resolves it (fudge register, WX1-streaks). */
const STREAK_SHOWS = 0.32;
const FLAKE_SHOWS = 0.85;
/** How wide the opening is that the picture is taken through, metres: a film camera's 28 mm lens at f/2.8 (fudge register, WX1-streaks). */
const LENS_OPEN_M = 0.01;
/** The share of the wet film smooth enough to mirror the sky (fudge register, WX1-falling). */
const FILM_MIRRORS = 0.55;
/** Splashes are drawn this far round the eye, metres, from the drawn ground's height at this many points a side. */
const SPLASH_REACH_M = 9;
const SPLASH_N = 24;

/** Shafts of rain or snow are felt for in this many rings round the eye, each so many times wider than the last, out to this many repeats of the deck's pattern; beyond, their mean. */
const SHAFT_STEPS = 12;
const SHAFT_WIDER = 1.45;
const SHAFTS_TO = 1.5;
/** The streaks within a shaft: this many times finer than the deck's lumps, and how far each way from the mean their thickness goes (fudge register, WX7-shafts). */
const SHAFT_FINER = 9;
const SHAFT_STREAKS = 0.9;

/** What each tier draws at most: streaks and splashes. */
export const DROPS_DRAWN = { streaks: 9000, splashes: 500 };

export interface WeatherFrame {
  weather: GroundWeather | null;
  look: "true" | "3d" | "wireframe";
  eye: readonly [number, number, number];
  /** Where the eye stands over the ground from the site, metres along it (absent: the eye's own east and north). */
  over?: readonly [number, number];
  /** How fast the eye itself moves, m/s; absent: at rest. */
  eye_m_s?: readonly [number, number, number];
  gravity_m_s2: number;
  /** The world's radius, m. */
  radius_m: number;
  time_s: number;
  /** One pixel's angle, radians. */
  pixel: number;
  exposure: number;
  /** What the air under the deck does to its light (ground-weather.ts `airUnderDeck`); absent: nothing. */
  under?: UnderDeck | null;
  /** The light on level ground under a clear sky here, red, green, blue (the drawing's units). */
  daylight: readonly [number, number, number];
  /** The aurora over the site and the way to the star: what it throws on the cloud, its light at the site being in `daylight` already. */
  aurora?: { sky: AuroraSky; sun: readonly [number, number, number] } | null;
  ground_albedo: number;
  /** The ground's own light where it is hot enough to glow, in the drawing's units: it lights the deck from below. */
  ground_glow?: readonly [number, number, number] | null;
  /** Lightning here, and what drawing it takes (gpu-flash.ts); absent: none. */
  lightning?: { ask: FlashAsk; site_z: number; lux_per_unit: number; colour: readonly [number, number, number]; calm: boolean; time_s: number };
  /** The drawn ground's height (the site's frame), for the splashes; NaN where none is drawn. */
  ground_z?: (x: number, y: number) => number;
}

export interface WeatherGpu {
  readonly group: Group;
  /** The share of direct sunlight the deck lets onto a camera-relative point. */
  sunShare(p: Node<"vec3">): Node<"float">;
  /** The sky's light on level ground at height z (camera-relative) given the clear sky's: under a deck, what soaks through it. */
  skyUnder(clear: Node<"vec3">, z: Node<"float">): Node<"vec3">;
  /** The air's glow before a thing `trans` of whose light comes through, given the clear air's: under the deck, lit by what soaks through. */
  airGlow(clear: Node<"vec3">, trans: Node<"vec3">): Node<"vec3">;
  /** Light `c` from distance `dist` along the unit direction `d`, through the drops and the cloud between. */
  through(c: Node<"vec3">, d: Node<"vec3">, dist: Node<"float">): Node<"vec3">;
  /** How much of a wide glow beyond, along `d` from `dist`, goes on through the cloud and the drops between (the aurora). */
  lets(d: Node<"vec3">, dist: Node<"float">): Node<"float">;
  /** How much of a far thing along `d` the deck leaves to be seen (the stars). */
  clearAlong(d: Node<"vec3">): Node<"float">;
  /** How much of the glow of lamps on the ground, along `d` to `dist`, the deck between leaves to an eye in it or over it. */
  lampsClear(d: Node<"vec3">, dist: Node<"float">): Node<"float">;
  /** How much of a small light's own light, from `dist` along `d`, comes straight through the cloud and the drops between. */
  straight(d: Node<"vec3">, dist: Node<"float">): Node<"float">;
  /** `d`, or the deck's far edge where `d` passes under it beyond the last of the ground. */
  farEdge(d: N): N;
  /** The reflectance of wetted ground, and the light its film mirrors. */
  wetted(alb: Node<"vec3">): Node<"vec3">;
  /** How wet the ground lies, 0 to 1. */
  readonly wet: Node<"float">;
  sheen(n: Node<"vec3">, p: Node<"vec3">): Node<"vec3">;
  set(f: WeatherFrame, ink: Vector3): void;
  dispose(): void;
}

function quads(count: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = count;
  return g;
}

/** The air between the eye and a point `dist` along `d`: the light it sends to the eye, and what it lets through. */
export type AirTo = (d: Node<"vec3">, dist: Node<"float">) => { light: Node<"vec3">; trans: Node<"vec3"> };

export function createWeather(uEyeZ: Node<"float">, uSun: Node<"vec3">, tables: AirTables, airTo: AirTo): WeatherGpu {
  // The deck.
  // Red: the pattern. Green: the same as heights off a bell curve (`scattered`). Blue and alpha, in the first DECK_CELLS a
  // side and read a texel at a time: how each corner of the grid lays it, in DECK_CELLS-ths of a repeat (`laidAt`).
  const { levels, bell } = deckTable();
  const bytes = new Uint8Array(levels.length * 4);
  for (let i = 0; i < levels.length; i++) bytes.set([levels[i]!, Math.round((bell[i]! / BELL_TOP / 2 + 0.5) * 255)], i * 4);
  for (let j = 0; j < DECK_CELLS; j++) for (let i = 0; i < DECK_CELLS; i++) bytes.set(laidAt(i, j).slice(0, 2).map((v) => Math.round(v * DECK_CELLS)), (j * DECK_N + i) * 4 + 2);
  const deckTex = new DataTexture(bytes, DECK_N, DECK_N, RGBAFormat, UnsignedByteType);
  deckTex.wrapS = deckTex.wrapT = RepeatWrapping;
  deckTex.magFilter = LinearFilter;
  deckTex.minFilter = LinearMipmapLinearFilter;
  deckTex.generateMipmaps = true;
  deckTex.needsUpdate = true;
  const uCover = uniform(0);
  const uAround = uniform(0); // the share of sky covered toward the horizon, where the lumps run together
  const uEyeXY = uniform(new Vector2(0, 0)); // the eye over the ground, metres from the site
  // FE3: the orbit view's cloud round the site (ground-cloud-patch.ts), share and optical depth.
  const patchTex = new DataTexture(new Uint16Array(PATCH_N * PATCH_N * 4), PATCH_N, PATCH_N, RGBAFormat, HalfFloatType);
  patchTex.minFilter = patchTex.magFilter = LinearFilter;
  patchTex.wrapS = patchTex.wrapT = ClampToEdgeWrapping;
  patchTex.needsUpdate = true;
  let patchLaid: CloudPatch | null = null;
  const uPatched = uniform(0);
  const uReach = uniform(1);
  const uWorldR = uniform(6e6); // the world's radius: a layer of cloud goes round it and sets at its own horizon
  const uBase = uniform(1e3);
  const uTop = uniform(2e3);
  const uDepth = uniform(0); // optical depth straight up through the deck
  const uSoaks = uniform(1); // the share of light that comes out below it
  // The air under it (ground-weather.ts `airUnderDeck`), each per unit of uDay.
  const uBelow = uniform(new Vector3(1, 1, 1)); // light down out of the deck's underside
  const uGround = uniform(new Vector3(1, 1, 1)); // light on level ground
  const uHere = uniform(new Vector3(0, 0, 0)); // the air's glow at the eye
  // For looks up, by sqrt(d.z): what the air lets through of the deck (row 0), and its own glow (row 1).
  const underRows = new Float32Array(UNDER_N * 2 * 4);
  const underUv = tableUv("under");
  const uPer = uniform(1e-4); // pattern repeats a metre
  const uDrift = uniform(new Vector2(0, 0));
  const uFine = uniform(new Vector3(1e-3, 0, 0)); // the underside's own lumps: repeats a metre, and their drift
  const uBroad = uniform(new Vector3(1e-5, 0, 0)); // the tops' broad pattern: repeats a metre, and its drift
  const uDay = uniform(new Vector3(0, 0, 0)); // light on level ground under a clear sky
  const aurora = makeAuroraGround();
  /** That light at a point of the site's plane: an aurora lights the cloud under it more than the rest. */
  const dayAt = (xy: N): N => max(uDay.add(aurora.lean(xy as Node<"vec2">)), vec3(0, 0, 0));
  const uHot = uniform(new Vector3(0, 0, 0)); // the light of ground hot enough to glow
  // What falls: the light it takes out a metre leaving the cloud, at uFalls.x and at uFalls.y (heights) and under it;
  // uFalls.z the share of the cloud it falls from in shafts, or below 0 where it falls all round.
  const uRain = uniform(new Vector3(0, 0, 0));
  const uFalls = uniform(new Vector3(500, 0, -1));
  const uMurk = uniform(new Vector3(0, 0, 0)); // the light the drops scatter to the eye
  const uWet = uniform(0);
  const uFilm = uniform(FILM_INDEX_UNKNOWN);

  // Lightning's light this frame: where it is (camera-relative) and its strength (gpu-flash.ts).
  const uFlashAt = uniform(new Vector3(0, 0, 1e6));
  const uFlashPower = uniform(new Vector3(0, 0, 0));
  /** What the flash throws on a point `p`, spread by the cloud it shines through (never nearer than its own channel is long). */
  const flashOn = (p: N): N => {
    const v: N = p.sub(uFlashAt);
    return uFlashPower.div(dot(v, v).add(2.5e5).mul(4 * Math.PI));
  };

  /** The share of cloud round a point of the site's plane and its optical depth: the orbit view's where it is laid (`patchUv`), else the cell's. */
  const roundAt = (xy: N): N => {
    const at = xy.mul(float(0.5).div(sqrt(max(length(xy), float(1)).mul(uReach)))).add(0.5);
    return mix(vec2(uCover, uDepth), texture(patchTex, at).level(float(0)).xy, uPatched);
  };
  /** The size of a pixel on the site's plane, as a power of two metres. */
  const pixelOn = (xy: N): N => {
    const [gx, gy]: [N, N] = [dFdx(xy).toVar(), dFdy(xy).toVar()];
    return log2(max(max(dot(gx, gx), dot(gy, gy)), float(1e-12))).mul(0.5).toVar();
  };
  /** The pattern's level for such a pixel, laid at so many repeats a metre. */
  const levelOf = (pixel: N, per: N): N => pixel.add(log2(per.mul(DECK_N)));
  /**
   * The pattern at a place, in repeats, laid so that no repeat shows (ground-weather.ts `deckAt`, the same sum). At a level
   * and never by slopes: a card reads by slopes several times slower, and a turn does not change the level.
   */
  const scattered = (at: N, lod: N): N => {
    const cell = floor(at).toVar();
    const f = at.sub(cell).toVar();
    const low = f.x.add(f.y).lessThan(1).toVar();
    const first = cell.sub(floor(cell.div(DECK_CELLS)).mul(DECK_CELLS)).toVar();
    let sum: N = float(0);
    let squares: N = float(0);
    const corners: [N, N][] = [
      [select(low, vec2(0, 0), vec2(1, 1)), select(low, float(1).sub(f.x).sub(f.y), f.x.add(f.y).sub(1))],
      [vec2(1, 0), select(low, f.x, float(1).sub(f.y))],
      [vec2(0, 1), select(low, f.y, float(1).sub(f.x))],
    ];
    for (const [corner, near] of corners) {
      const w = pow(max(near, float(0)), DECK_MIX).toVar();
      const n = first.add(corner).toVar();
      const there: N = ivec2((n as N).sub(step(float(DECK_CELLS), n).mul(DECK_CELLS)).add(0.5));
      const slid: N = floor((textureLoad(deckTex, there, int(0)) as N).zw.mul(255).add(0.5)).div(DECK_CELLS).toVar();
      const turn = slid.x.mul(7).add(slid.y.mul(3)).mul(2 * Math.PI).toVar();
      const [c, sn] = [cos(turn).toVar(), sin(turn).toVar()];
      const v: N = f.sub(corner).toVar();
      const bell: N = (texture(deckTex, vec2(v.x.mul(c).sub(v.y.mul(sn)), v.x.mul(sn).add(v.y.mul(c))).add(slid)).level(lod) as N).y;
      sum = sum.add(w.mul(bell.sub(0.5)));
      squares = squares.add(w.mul(w));
    }
    const g = sum.mul(2 * BELL_TOP).div(sqrt(squares)).toVar();
    return float(1).div(exp(g.negate().mul(g.mul(g).mul(0.07056).add(1.5976))).add(1));
  };
  /** The deck's pattern over a point of the site's plane, so many times finer. */
  const lumpsAt = (xy: N, finer: number): N => xy.mul(uPer.mul(finer)).add(uDrift.mul(finer));
  /** How much cloud stands over a point of the site's plane, 0 to 1, where `share` of the ground round it is covered. */
  const cloudAt = (xy: N, share: N, lod: N): N => {
    const x: N = scattered(lumpsAt(xy, 1), lod);
    // `lumpEdge` (ground-weather.ts): the edge no wider than leaves the share as given.
    const half = max(min(float(DECK_EDGE), min(share, float(1).sub(share))), float(LUMP_HAIR));
    const e = float(1 + LUMP_HAIR).sub(share.mul(1 + 2 * LUMP_HAIR));
    return smoothstep(e.sub(half), e.add(half), x);
  };
  /** 1 below the deck, falling to 0 at its top. */
  const under = (z: N): N => float(1).sub(smoothstep(uBase, uTop, z));

  const sunShare = (p: N): N => {
    const z = uEyeZ.add(p.z);
    const up = max(uSun.z, float(0.05));
    const reach = max(uBase.sub(z), float(0)).div(up);
    const xy = vec2(uEyeXY.x, uEyeXY.y).add(vec2(p.x, p.y)).add(vec2(uSun.x, uSun.y).mul(reach));
    const round = roundAt(xy).toVar();
    return float(1).sub(cloudAt(xy, round.x, float(2)).mul(under(z)).mul(float(1).sub(exp(round.y.negate().div(up)))));
  };
  const skyUnder = (clear: N, z: N): N => {
    const c = uCover.mul(under(z));
    return mix(clear, uDay.mul(uGround), c).add(flashOn(vec3(0, 0, z.sub(uEyeZ))));
  };
  const airGlow = (clear: N, trans: N): N => mix(clear, uDay.mul(uHere).mul(vec3(1, 1, 1).sub(trans)), uCover.mul(under(uEyeZ)));

  /** Where a ray from the eye crosses a height above the round ground (ground-weather.ts `shellPath`, the same sums). */
  const crossings = (dz: N, h: N): { near: N; far: N; meets: N; steep: N } => {
    const b: N = uWorldR.add(uEyeZ).mul(dz).toVar();
    const c: N = uEyeZ.sub(h).mul(uWorldR.mul(2).add(uEyeZ).add(h)).toVar();
    const disc: N = b.mul(b).sub(c).toVar();
    const root: N = sqrt(max(disc, float(0))).toVar();
    // The larger root first, the other from their product, so neither is the small difference of two great numbers.
    const q: N = select(b.greaterThan(0), b.add(root).negate(), root.sub(b).add(1e-3)).toVar();
    const other: N = c.div(q).toVar();
    return { near: min(q, other), far: max(q, other), meets: disc.greaterThan(0), steep: root.div(uWorldR.add(h)) };
  };
  /** The length of a ray from the eye, out to `dist`, that lies between two heights; where it enters, and how steeply (1 straight). */
  const between = (dz: N, dist: N, lo: N, hi: N): { len: N; from: N; steep: N; lands: N } => {
    const top = crossings(dz, hi);
    const low = crossings(dz, lo);
    const below: N = uEyeZ.lessThan(lo);
    const from: N = select(below, low.far, max(top.near, float(0))).toVar();
    /** From within or above, it goes on down past the lower one. */
    const lands: N = below.not().and(low.meets).and(low.near.greaterThan(0));
    const to = select(lands, low.near, top.far);
    const len = select(top.meets, max(min(to, dist).sub(from), float(0)), float(0));
    return { from, len, lands, steep: select(below, low.steep, select(uEyeZ.greaterThan(hi), top.steep, abs(dz))) };
  };
  /** As low as the ground goes, for what fills everything under the cloud. */
  const bottom = (): N => max(uWorldR.mul(-0.5), float(-1e6));
  /** What the cloud along a look hides of what lies behind it, its light, and how much of a point of light beyond comes straight through. */
  const deckOn = (d: N, dist: N): { hides: N; light: N; clear: N; on: N } => {
    const { from, len, steep, lands } = between(d.z, dist, uBase, uTop);
    const xy = vec2(uEyeXY.x, uEyeXY.y).add(vec2(d.x, d.y).mul(min(from, float(FARTHEST_M))));
    const round = roundAt(xy).toVar();
    const pixel = pixelOn(xy);
    const lump = cloudAt(xy, round.x, levelOf(pixel, uPer));
    // Toward the horizon the lumps run together: there the share of sky covered is all that shows.
    const m = mix(uAround, lump, smoothstep(float(0.01), float(0.09), steep));
    const thickness = max(uTop.sub(uBase), float(1));
    // From within the layer a long look passes lump after lump, and what one leaves open the next closes.
    const lid = thickness.mul(0.1);
    const within = smoothstep(uBase, uBase.add(lid), uEyeZ).mul(float(1).sub(smoothstep(uTop.sub(lid), uTop, uEyeZ)));
    const lumps = len.mul(sqrt(max(float(1).sub(d.z.mul(d.z)), float(0)))).mul(uPer).mul(LUMPS_PER_REPEAT).mul(within).add(1);
    // From above, the far edge is a line of heads, not a rim: a look that only grazes the tops passes between them. How far
    // under the tops it dips is its slope there squared, times half the world's radius.
    const dips = steep.mul(steep).mul(uWorldR.add(uTop)).mul(0.5);
    const crowd: N = texture(deckTex, xy.mul(uBroad.x.mul(5)).add(vec2(uBroad.y, uBroad.z))).level(float(2)).x;
    const edge = select(uEyeZ.greaterThan(uTop), smoothstep(float(0), thickness.mul(RAGGED).mul(mix(float(0.25), float(1.75), crowd)), dips), float(1)).toVar();
    const thin = round.y.negate().mul(len).div(thickness).toVar();
    const met = float(1).sub(pow(max(float(1).sub(m), float(1e-4)), lumps)).mul(edge).toVar();
    const hides = met.mul(float(1).sub(exp(thin)));
    const clear = exp(thin.mul(m).mul(edge));
    // Overcast skies are three times as bright overhead as at the horizon (Moon and Spencer 1942), whatever the cloud is
    // made of; from above, the deck returns what it does not let through.
    const thick: N = texture(deckTex, xy.mul(uFine.x).add(vec2(uFine.y, uFine.z))).x;
    const below = uDay.mul(uBelow).mul(9 / (7 * Math.PI)).mul(abs(d.z).mul(2).add(1).div(3)).mul(mix(float(1.3), float(0.66), mix(float(0.5), thick, smoothstep(float(0.02), float(0.2), abs(d.z)))));
    // Tops stand to different heights: the tall ones bright, the gaps between them in shade (fudge register, WX1-deck).
    // A broad pattern laid across the fine one at an angle, so no repeat shows from orbit; lost toward the horizon.
    // Worked out only for an eye over the deck's foot that can make them out: it is three quarters of what a look costs.
    const near = smoothstep(float(0.02), float(0.25), steep).mul(float(1).sub(smoothstep(float(1e5), float(3.5e5), from))).toVar();
    const tops: N = Fn(() => {
      const out: N = float(1).toVar();
      If(uEyeZ.greaterThan(uBase).and(len.greaterThan(0)).and(near.greaterThan(0)), () => {
        const finely = (n: number): N => scattered(lumpsAt(xy, n), levelOf(pixel, uPer.mul(n)));
        const askew = vec2(xy.x.mul(ASKEW[0]).sub(xy.y.mul(ASKEW[1])), xy.x.mul(ASKEW[1]).add(xy.y.mul(ASKEW[0])));
        const broad: N = scattered(askew.mul(uBroad.x).add(vec2(uBroad.y, uBroad.z)), levelOf(pixel, uBroad.x));
        const heads: N = smoothstep(float(0.25), float(0.75), finely(TOPS_FINER).mul(0.4).add(broad.mul(0.6)));
        // The lumps on the lumps, for an eye close over the tops: from farther off they are too small to see and even out.
        const finer: N = float(0).toVar();
        for (const k of TOPS_FINEST) {
          const n = TOPS_FINER * k;
          const shows: N = smoothstep(float(SMOOTHED_M[0]), float(SMOOTHED_M[1]), float(1).div(uPer.mul(n * LUMPS_PER_REPEAT))).toVar();
          If(shows.greaterThan(0), () => {
            // The finest are lost to the eye before their own repeat is.
            const x: N = k === TOPS_FINEST[0] ? finely(n) : texture(deckTex, lumpsAt(xy, n)).level(levelOf(pixel, uPer.mul(n))).x;
            finer.addAssign(x.sub(0.5).mul(k ** (-1 / 3)).mul(shows));
          });
        }
        out.assign(mix(float(1), mix(float(0.65), float(1.25), heads.add(finer)), near));
      });
      return out;
    })().toVar();
    // Along a slant it sends back what the longer way through it does: a thin edge of cloud seen level hides the sky, and
    // by its depth straight down alone it stood there as a black line. What it neither sends back nor lets by untouched
    // goes on, turned a little: a look that passes out over the far side has the same sky round it, so its light stays.
    const lets = mix(uSoaks, float(1).div(round.y.mul(SOAK_PER_DEPTH).add(1)), uPatched);
    const slant = float(1).div(lets).sub(1).mul(max(len.div(thickness), float(1)));
    const on = select(lands.or(uEyeZ.lessThan(uTop)), float(0), max(float(1).div(slant.add(1)).sub(exp(thin)), float(0)).mul(met));
    const above = dayAt(xy).mul(slant.div(slant.add(1))).div(Math.PI).mul(tops);
    const lit = flashOn(d.mul(min(from, float(4e5)))).div(Math.PI);
    // Seen from over it through the air above it, hundreds of kilometres of it by the horizon. What lies beyond carries the
    // air's light already, so the part of that which goes on through the cloud (`on`) is not counted again.
    const topped: N = Fn(() => {
      const seen: N = above.add(lit).toVar();
      If(uEyeZ.greaterThan(uTop).and(len.greaterThan(0)), () => {
        const air = airTo(d as Node<"vec3">, from as Node<"float">);
        seen.assign(seen.mul(air.trans).add(air.light.mul(float(1).sub(clamp(on.div(max(hides, float(1e-4))), 0, 1)))));
      });
      return seen;
    })();
    // Seen through the air under it, which glows with the same light.
    const u = sqrt(clamp(d.z, 0, 1)).mul(underUv.scale[0]).add(underUv.offset[0]);
    const air: N = texture(tables.texture, vec2(u, underUv.offset[1])).level(float(0)).xyz;
    const glow: N = texture(tables.texture, vec2(u, underUv.offset[1] + underUv.scale[1])).level(float(0)).xyz;
    const risen = smoothstep(uBase, uTop, uEyeZ);
    const among = smoothstep(uBase, uBase.add(lid.mul(0.2)), uEyeZ).mul(float(1).sub(smoothstep(uTop.sub(lid), uTop, uEyeZ)));
    // Inside the cloud its light comes from all round, more of it the higher one is and from above than from below: no
    // horizon shows in it.
    const inside = uDay.div(Math.PI).mul(mix(uBelow.mul(9 / 7), vec3(1, 1, 1).mul(float(1).sub(uSoaks)), risen)).mul(d.z.mul(0.25).add(0.8)).add(lit);
    return { hides, light: mix(below.add(uHot.mul(float(1).sub(uSoaks)).mul(mix(float(0.75), float(0.35), smoothstep(float(0.02), float(0.2), abs(d.z)).mul(thick)))).add(lit).mul(air).add(uDay.mul(glow)), topped, risen).mul(among.oneMinus()).add(inside.mul(among)), clear, on };
  };
  /** The light the drops take out a metre at a height. */
  const thickAt = (z: N): N =>
    select(z.greaterThan(uFalls.x), mix(uRain.y, uRain.x, clamp(z.sub(uFalls.x).div(max(uBase.sub(uFalls.x), float(1))), 0, 1)), mix(uRain.z, uRain.y, clamp(z.sub(uFalls.y).div(max(uFalls.x.sub(uFalls.y), float(1))), 0, 1)));
  /** What falls between the eye and a point: its optical depth, and about how far off it is where it is in shafts (0 all round). */
  const dropsOn = (d: N, dist: N): N =>
    Fn(() => {
      const out: N = vec2(0, 0).toVar();
      If(uRain.x.greaterThan(0), () => {
        const { from, len } = between(d.z, dist, select(uRain.z.greaterThan(0), bottom(), uFalls.y), uBase);
        const level: N = max(float(1).sub(d.z.mul(d.z)), float(0)).toVar();
        const high = (t: N): N => uEyeZ.add(d.z.mul(t)).add(t.mul(t).mul(level).div(uWorldR.mul(2)));
        If(uFalls.z.lessThan(0), () => {
          out.x.assign(thickAt(high(from)).add(thickAt(high(from.add(len.mul(0.5)))).mul(4)).add(thickAt(high(from.add(len)))).div(6).mul(len));
        }).ElseIf(len.greaterThan(0), () => {
          // Felt for in rings round the eye, each so many times wider than the last: a ring read whole is read at one place
          // whatever the look's height, so a shaft stands upright in the picture and its streaks with it.
          const flat: N = max(sqrt(level), float(1e-4)).toVar();
          const ring: N = float(SHAFTS_TO).div(uPer).mul(SHAFT_WIDER ** -SHAFT_STEPS).toVar();
          const end: N = from.add(len).toVar();
          // Looked up into, they are seen end on and run together.
          const streak: N = float(SHAFT_STREAKS).mul(float(1).sub(smoothstep(float(0.3), float(0.75), abs(d.z)))).toVar();
          const sum: N = vec2(0, 0).toVar();
          const done: N = from.toVar();
          Loop(SHAFT_STEPS, () => {
            ring.mulAssign(SHAFT_WIDER);
            const to: N = clamp(ring.div(flat), done, end).toVar();
            const stride: N = to.sub(done).toVar();
            const t: N = done.add(to).mul(0.5).toVar();
            done.assign(to);
            // Where a ring holds whole lumps, their mean is all there is to read.
            const blurred: N = smoothstep(float(0.7), float(2.5), stride.mul(flat).mul(uPer).mul(LUMPS_PER_REPEAT)).toVar();
            const xy: N = vec2(uEyeXY.x, uEyeXY.y).add(vec2(d.x, d.y).mul(t)).toVar();
            const share: N = (roundAt(xy) as N).x.mul(uFalls.z).toVar();
            const half = max(min(float(DECK_EDGE), min(share, float(1).sub(share))), float(LUMP_HAIR));
            const e = float(1 + LUMP_HAIR).sub(share.mul(1 + 2 * LUMP_HAIR));
            const lump: N = smoothstep(e.sub(half), e.add(half), scattered(lumpsAt(xy, 1), float(1)));
            const fine: N = (texture(deckTex, lumpsAt(xy, SHAFT_FINER)).level(float(1)) as N).x;
            const k: N = thickAt(high(t)).mul(mix(lump.mul(mix(streak.oneMinus(), streak.add(1), fine)), share, blurred)).mul(stride).toVar();
            sum.addAssign(vec2(k, k.mul(t)));
          });
          const rest: N = end.sub(done).toVar();
          const k: N = thickAt(high(done.add(rest.mul(0.5)))).mul(uCover).mul(uFalls.z).mul(rest).toVar();
          sum.addAssign(vec2(k, k.mul(done.add(rest.mul(0.5)))));
          out.assign(vec2(sum.x, sum.y.div(max(sum.x, float(1e-9)))));
        });
      });
      return out;
    })();
  const pastDrops = (d: N, dist: N): N => exp((dropsOn(d, dist) as N).x.negate());
  const through = (light: N, d: N, dist: N): N => {
    // Kept before the choice under it: three.js writes whatever a `select` is first to ask for into both of its branches,
    // and `light` is a surface's whole colour. Every True shader on the ground had its colour written out twice, and
    // WebGL2 took 32 s to build the land's (RTX 4070, 30 Dec 2026).
    const c: N = light.toVar();
    const { light: own, hides, on } = deckOn(d, dist);
    const deck = { light: own.toVar(), hides: hides.toVar(), on: on.toVar() };
    const drops: N = dropsOn(d, dist).toVar();
    const murk: N = float(1).sub(exp(drops.x.negate())).toVar();
    // The drops are below the deck: nearer than it to an eye on the ground, beyond it to one above.
    const glow: N = (Fn(() => {
      const lit: N = uMurk.add(flashOn(d.mul(min(dist, float(2e3)))).div(2 * Math.PI)).toVar();
      // Shafts stand off in the air, and are seen through it.
      If(drops.y.greaterThan(0), () => {
        const air = airTo(d as Node<"vec3">, drops.y as Node<"float">);
        lit.assign(lit.mul(air.trans).add(airGlow(air.light, air.trans)));
      });
      return lit;
    })() as N).toVar();
    const low = mix(mix(c, deck.light, deck.hides), glow, murk);
    const high = mix(mix(c, glow, murk), deck.light, deck.hides).add(c.mul(deck.on));
    return select(uEyeZ.lessThan(uBase), low, high);
  };
  const lets = (d: N, dist: N): N => {
    const { hides, on } = deckOn(d, dist);
    return float(1).sub(hides).add(on).mul(pastDrops(d, dist));
  };
  /** A look past the last of the drawn ground from under the deck, as the deck's own far edge: nothing clear shows between the two. */
  const farEdge = (d: N): N => select(uEyeZ.lessThan(uBase), vec3(d.x, d.y, max(d.z, float(2e-3))), d);
  const clearAlong = (d: N): N => {
    // A star is a point: what a thin edge of cloud lets through of it is its straight light alone, not the share of the sky left open.
    return deckOn(d, float(1e7)).clear.mul(pastDrops(d, float(1e7)));
  };
  /** What the deck alone leaves of light coming straight along `d` from `dist`. (At a fixed level, so it can be asked inside a branch.) */
  const pastDeck = (d: N, dist: N): N => {
    const { from, len } = between(d.z, dist, uBase, uTop);
    const xy = vec2(uEyeXY.x, uEyeXY.y).add(vec2(d.x, d.y).mul(min(from, float(FARTHEST_M))));
    const round = roundAt(xy).toVar();
    return exp(round.y.negate().mul(cloudAt(xy, round.x, float(0))).mul(len).div(max(uTop.sub(uBase), float(1))));
  };
  const lampsClear = (d: N, dist: N): N => select(uEyeZ.greaterThan(uBase), pastDeck(d, dist), float(1));
  const straight = (d: N, dist: N): N => pastDeck(d, dist).mul(pastDrops(d, dist));
  // Ångström 1925: light going into a film of index n is trapped by total reflection and meets the ground again, so a
  // wet surface is darker the higher its liquid's index (ground-weather.ts `wetAlbedo`).
  const wetted = (alb: N): N => mix(alb, alb.div(uFilm.mul(uFilm).mul(vec3(1, 1, 1).sub(alb)).add(alb)), uWet);
  const sheen = (n: N, p: N): N => {
    const v: N = normalize(p);
    const up: N = normalize(n.add(vec3(0, 0, 0.6)));
    const cosV = max(dot(v.negate(), up), float(0.02));
    const r: N = v.sub(up.mul(dot(v, up).mul(2)));
    const sky = uDay.mul(mix(vec3(1, 1, 1), uGround, uCover.mul(under(uEyeZ)))).mul(9 / (7 * Math.PI)).mul(max(r.z, float(0)).mul(2).add(1).div(3));
    return sky.mul(fresnelNode(uFilm, cosV)).mul(uWet).mul(FILM_MIRRORS).mul(smoothstep(float(0.2), float(0.8), n.z));
  };

  // The streaks: one instanced quad each, in three nested boxes round the eye that the drops fall through and wrap in.
  const group = new Group();
  const uBox = Array.from({ length: SHELLS }, () => uniform(1));
  const uOff = Array.from({ length: SHELLS }, () => uniform(new Vector3(0, 0, 0)));
  const uFor = Array.from({ length: SHELLS }, () => uniform(1));
  const uVel = uniform(new Vector3(0, 0, -1));
  const uSpeed = uniform(1);
  const uWidth = uniform(0.002);
  const uPixel = uniform(0.001);
  const uFlake = uniform(0);
  const uClock = uniform(0);
  const uExp = uniform(1);
  const dropLight = (): N => uMurk.mul(1.5).mul(uExp);

  const streakMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  const seen = varying(float(0), "vRainSeen") as N;
  streakMat.positionNode = Fn(() => {
    const i = float(instanceIndex);
    const shell = i.sub(floor(i.div(SHELLS)).mul(SHELLS));
    const pick = (a: N[]): N => select(shell.lessThan(0.5), a[0], select(shell.lessThan(1.5), a[1], a[2]));
    const box: N = pick(uBox);
    const h = vec3(hash(instanceIndex.mul(3)), hash(instanceIndex.mul(3).add(1)), hash(instanceIndex.mul(3).add(2)));
    const q: N = fract(h.add(pick(uOff))).sub(0.5);
    // A flake wanders as it falls; a drop does not.
    const sway: N = vec3(fract(h.x.add(uClock.mul(0.31))).sub(0.5).abs().sub(0.25), fract(h.y.add(uClock.mul(0.23))).sub(0.5).abs().sub(0.25), 0).mul(uFlake).mul(0.6);
    const at: N = q.mul(box).add(sway);
    const dist = max(length(at), float(0.05));
    const half = max(uSpeed.mul(STREAK_S * 0.5), uWidth.mul(0.5));
    // A drop nearer than half its own streak goes by the eye while the picture is taken, spread over the whole view.
    const close = max(half, float(0.15));
    const along: N = mix(normalize(uVel), normalize(cross(at as Node<"vec3">, vec3(1, 0.3, 0.1))), uFlake);
    const side: N = normalize(cross(at as Node<"vec3">, along as Node<"vec3">).add(vec3(1e-6, 0, 0)));
    const thin = uPixel.mul(dist).mul(0.75);
    // A lens focused far off spreads a near drop over its own opening, and a pixel is the least anything is drawn: fainter by as much.
    const soft = uWidth.add(LENS_OPEN_M).mul(0.5);
    const wide = max(soft, thin);
    // Too fine to make out, one streak stands for the real ones round it; near enough to be made out it is one drop.
    const each = mix(pick(uFor), float(1), smoothstep(float(0.75), float(1.5), soft.div(thin)));
    // Each box starts where the one inside it ends.
    const covers = min(uWidth.mul(0.5).div(wide).mul(each), float(1));
    const m: N = max(max(abs(q.x), abs(q.y)), abs(q.z));
    const inner = select(shell.lessThan(0.5), float(1), smoothstep(float(0.36), float(0.5), m.mul(box).div(pick([uBox[0]!, uBox[0]!, uBox[1]!]))));
    seen.assign(covers.mul(inner).mul(float(1).sub(smoothstep(float(0.36), float(0.5), m))).mul(smoothstep(close, close.mul(4), dist)));
    return at.add(along.mul(positionLocal.y.mul(mix(half, wide, uFlake)))).add(side.mul(positionLocal.x.mul(wide)));
  })();
  streakMat.colorNode = Fn(() => {
    const s = uv().mul(2).sub(1);
    const line = float(1).sub(s.x.mul(s.x)).mul(float(1).sub(s.y.mul(s.y)));
    const flake = float(1).sub(smoothstep(float(0.3), float(1), length(s)));
    const a = mix(line.mul(STREAK_SHOWS), flake.mul(FLAKE_SHOWS), uFlake).mul(seen);
    return vec4(dropLight(), a);
  })();
  const streakGeom = quads(DROPS_DRAWN.streaks);
  const streaks = new Mesh(streakGeom, streakMat);
  streaks.renderOrder = 1100;
  streaks.frustumCulled = false;
  group.add(streaks);

  // The splashes: where drops land hard enough to break, a crown up to the height this gravity lets it reach. The
  // drawn ground's height round the eye rides in a small picture, laid again when the eye has moved.
  const heights = new Uint16Array(SPLASH_N * SPLASH_N * 4);
  const heightTex = new DataTexture(heights, SPLASH_N, SPLASH_N, RGBAFormat, HalfFloatType);
  heightTex.magFilter = heightTex.minFilter = LinearFilter;
  heightTex.wrapS = heightTex.wrapT = ClampToEdgeWrapping;
  const uLaid = uniform(new Vector3(0, 0, 0)); // the height picture's middle, camera-relative
  const uHigh = uniform(0.01);
  const uLasts = uniform(0.1);
  const uSplashOff = uniform(new Vector2(0, 0));
  const uSplashFor = uniform(1);
  const splashMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  const splashSeen = varying(float(0), "vSplashSeen") as N;
  const splashAge = varying(float(0), "vSplashAge") as N;
  splashMat.positionNode = Fn(() => {
    const turn = uClock.div(uLasts).add(hash(instanceIndex.add(7)));
    const n = floor(turn);
    const age = fract(turn);
    const seed = float(instanceIndex).add(n.mul(37));
    const span = SPLASH_REACH_M * 2;
    const q = fract(vec2(hash(seed), hash(seed.add(0.5).mul(1.7))).add(uSplashOff)).sub(0.5).mul(span);
    const at = vec2(q.x, q.y);
    const rel = at.sub(vec2(uLaid.x, uLaid.y)).div(span * 1.25).add(0.5);
    const z = texture(heightTex, rel).level(float(0));
    const ground = vec3(at.x, at.y, z.x.add(uLaid.z));
    const dist = max(length(ground), float(0.1));
    const thin = uPixel.mul(dist);
    const high = max(uHigh.mul(age.mul(float(1).sub(age)).mul(4)), thin);
    const wide = max(uHigh.mul(0.35).add(uWidth).mul(age.mul(0.8).add(0.5)), thin);
    const side = normalize(vec3(ground.y.negate(), ground.x, 0).add(vec3(1e-6, 0, 0)));
    splashAge.assign(age);
    splashSeen.assign(min(uWidth.mul(3).div(wide).mul(uSplashFor), float(1)).mul(z.y).mul(float(1).sub(smoothstep(float(SPLASH_REACH_M * 0.6), float(SPLASH_REACH_M), length(at)))));
    return ground.add(side.mul(positionLocal.x.mul(wide))).add(vec3(0, 0, 1).mul(positionLocal.y.add(1).mul(0.5).mul(high)));
  })();
  splashMat.colorNode = Fn(() => {
    const x = uv().x.mul(2).sub(1).abs();
    const y = uv().y;
    // A crown seen from the side: a wall leaning out, open in the middle, falling to beads.
    const wall = float(1).sub(smoothstep(float(0.1), float(0.4), abs(x.sub(y.mul(0.6).add(0.3)))));
    const a = wall.mul(float(1).sub(splashAge.mul(0.7))).mul(splashSeen).mul(step(float(0), y));
    return vec4(dropLight(), a.mul(0.6));
  })();
  const splashGeom = quads(DROPS_DRAWN.splashes);
  const splashes = new Mesh(splashGeom, splashMat);
  splashes.renderOrder = 1101;
  splashes.frustumCulled = false;
  group.add(splashes);
  const all = new Group();
  const flash = createFlash(straight);
  all.add(group, flash.mesh);
  group.visible = false;

  let laidFor: ((x: number, y: number) => number) | null = null;
  let laid: [number, number, number, number] | null = null;
  const lay = (f: WeatherFrame) => {
    const [x, y, z] = f.eye;
    const g = f.ground_z!;
    const again = !laid || Math.hypot(x - laid[0], y - laid[1]) > SPLASH_REACH_M * 0.2 || Math.abs(z - laid[2]) > 30 || g !== laidFor || f.time_s - laid[3] > 2 || f.time_s < laid[3];
    if (again) {
      laid = [x, y, z, f.time_s];
      laidFor = g;
      const span = SPLASH_REACH_M * 2 * 1.25;
      for (let j = 0; j < SPLASH_N; j++)
        for (let i = 0; i < SPLASH_N; i++) {
          const v = g(x + ((i + 0.5) / SPLASH_N - 0.5) * span, y + ((j + 0.5) / SPLASH_N - 0.5) * span);
          const o = (j * SPLASH_N + i) * 4;
          heights[o] = DataUtils.toHalfFloat(Number.isFinite(v) ? Math.max(-6e4, Math.min(6e4, v - z)) : 0);
          heights[o + 1] = DataUtils.toHalfFloat(Number.isFinite(v) ? 1 : 0);
        }
      heightTex.needsUpdate = true;
    }
    uLaid.value.set(laid![0] - x, laid![1] - y, laid![2] - z);
  };

  return {
    group: all,
    sunShare,
    skyUnder,
    airGlow,
    through,
    lets,
    clearAlong,
    lampsClear,
    straight,
    farEdge,
    wetted,
    wet: uWet as unknown as Node<"float">,
    sheen,
    set(f, ink) {
      const w = f.weather;
      const isTrue = f.look === "true";
      const d = isTrue ? (w?.deck ?? null) : null;
      uCover.value = d?.cover ?? 0;
      uAround.value = d?.around ?? d?.cover ?? 0;
      const [ox, oy] = f.over ?? f.eye;
      uEyeXY.value.set(ox, oy);
      uPatched.value = d?.patch ? 1 : 0;
      if (d?.patch && d.patch !== patchLaid) {
        patchLaid = d.patch;
        uReach.value = d.patch.reach_m;
        const px = patchTex.image.data as unknown as Uint16Array;
        for (let i = 0; i < PATCH_N * PATCH_N; i++) for (let c = 0; c < 2; c++) px[i * 4 + c] = DataUtils.toHalfFloat(d.patch.data[i * 2 + c]!);
        patchTex.needsUpdate = true;
      }
      uDepth.value = d?.optical_depth ?? 0;
      uSoaks.value = d ? cloudLetsThrough(d.optical_depth) : 1;
      uWorldR.value = Math.max(1e3, f.radius_m);
      uBase.value = d?.base_m ?? 1e6;
      uTop.value = d?.top_m ?? 1.1e6;
      if (d) {
        const per = deckRepeats(d);
        uPer.value = per;
        const w1 = (v: number, k: number) => -v * f.time_s * k - Math.floor(-v * f.time_s * k);
        uDrift.value.set(...deckDrift(w!.wind, f.time_s, per, w!.from));
        const wide = per * TOPS_BROADER;
        const [wx, wy] = w!.wind;
        uBroad.value.set(wide, ...deckDrift([wx * ASKEW[0] - wy * ASKEW[1], wx * ASKEW[1] + wy * ASKEW[0]], f.time_s, wide));
        // Seen from under a low base only a few kilometres of the deck are overhead: its lumps there are a few of its height across.
        const fine = 1 / (UNDERSIDE_REPEATS * Math.max(200, d.lift_m));
        uFine.value.set(per * Math.max(1, Math.round(fine / per)), w1(w!.wind[0], fine), w1(w!.wind[1], fine));
      }
      uDay.value.set(...f.daylight);
      aurora.set(f.aurora?.sky ?? null, f.aurora?.sun ?? [0, 0, 1], f.radius_m, f.over);
      uHot.value.set(...((isTrue && f.ground_glow) || [0, 0, 0]));
      const lets = uSoaks.value;
      const ground: [number, number, number] = d && f.under ? f.under.ground : [lets, lets, lets];
      uBelow.value.set(...(d && f.under ? f.under.base : ([lets, lets, lets] as const)));
      uGround.value.set(...ground);
      const here: [number, number, number] = d && f.under ? f.under.here : [0, 0, 0];
      uHere.value.set(...here);
      for (let i = 0; i < UNDER_N; i++)
        for (let c = 0; c < 3; c++) {
          underRows[i * 4 + c] = d && f.under ? f.under.through[i * 3 + c]! : 1;
          underRows[(UNDER_N + i) * 4 + c] = d && f.under ? f.under.glow[i * 3 + c]! : 0;
        }
      tables.put("under", underRows);
      const drops = w?.falls ?? null;
      const falling = d ? w?.air : undefined;
      // No rain at all leaves the whole sum out.
      uRain.value.set(...(falling?.per_m ?? ([0, 0, 0] as const)));
      if (falling) uFalls.value.set(falling.mid_m, falling.foot_m, falling.shafts ?? -1);
      // Inside the murk light comes from every side: the sky's half over the ground's.
      const k = (1 + f.ground_albedo) / (2 * Math.PI);
      // A shaft seen from outside has that from its sides, and from above what its own deep cloud lets through.
      const shaft = d && falling && falling.shafts !== null ? cloudLetsThrough(deepest(falling.shafts) * d.optical_depth) / lets : null;
      const lit3 = f.daylight.map((v, c) => {
        const round = d ? 1 - d.cover * (1 - ground[c]!) : 1;
        return v * k * (shaft === null ? round : (round + ground[c]! * shaft) / 2);
      }) as [number, number, number];
      uMurk.value.set(...lit3);
      uWet.value = isTrue ? wetness(drops) : 0;
      uFilm.value = drops?.refractive_index ?? FILM_INDEX_UNKNOWN;
      const l = f.lightning;
      const lit = flash.set(l?.ask ?? null, { look: f.look, eye: f.eye, site_z: l?.site_z ?? 0, time_s: l?.time_s ?? 0, lux_per_unit: l?.lux_per_unit ?? 0, exposure: f.exposure, pixel: f.pixel, colour: l?.colour ?? [1, 1, 1], calm: l?.calm ?? false }, ink);
      // An eye opened for the night is dazzled, not blinded: the brightest a flash makes this place is held to a bright day's.
      const glare = lit ? (Math.max(...lit.power) * f.exposure) / lit.share / (4 * Math.PI * (lit.at[0] ** 2 + lit.at[1] ** 2 + lit.at[2] ** 2 + 2.5e5)) : 0;
      const held = 1 / (1 + glare / DAZZLE);
      // The bolt with the place it lights: left as bright as an eye opened for the night would find it, its glare was a fat white rope.
      if (isTrue && lit) flash.hold(held);
      uFlashPower.value.set(...((lit?.power.map((x) => x * held) ?? [0, 0, 0]) as [number, number, number]));
      if (lit) uFlashAt.value.set(...lit.at);
      // Nothing falls above the cloud it falls from. Only True draws it: the diagrams say it (the page's own word or sign).
      const near = isTrue ? fallsRound(w, [ox, oy, f.eye[2]], f.time_s) : null;
      group.visible = !!near;
      if (!near) return;
      uExp.value = f.exposure;
      uPixel.value = f.pixel;
      uFlake.value = near.flake;
      uClock.value = f.time_s % 4096;
      uWidth.value = near.width_m;
      // As a moving eye sees them pass (a craft under its parachute can overtake its own rain).
      const [ex, ey, ez] = f.eye_m_s ?? [0, 0, 0];
      uVel.value.set(w!.wind[0] - ex, w!.wind[1] - ey, -near.fall_m_s - ez);
      uSpeed.value = uVel.value.length();
      // No more streaks than there are drops: a drizzle of a few to the cubic metre is drawn drop for drop.
      const shells = shellsAt(near, w!.wind, f.eye, f.time_s, DROPS_DRAWN.streaks);
      shells.forEach((s, i) => (uBox[i]!.value = s.box_m, uOff[i]!.value.set(...s.offset), (uFor[i]!.value = s.stands_for)));
      const last = shells[SHELLS - 1]!;
      streakGeom.instanceCount = Math.max(SHELLS, Math.min(DROPS_DRAWN.streaks, Math.ceil(near.count_m3 * last.box_m ** 3) * SHELLS));
      splashes.visible = !!drops && drops.splash > 1 && drops.splash_height_m > 0 && !!f.ground_z;
      if (drops && splashes.visible) {
        lay(f);
        uHigh.value = drops.splash_height_m;
        uLasts.value = Math.max(0.05, splashLasts(drops.splash_height_m, f.gravity_m_s2));
        const span = SPLASH_REACH_M * 2;
        const off = (v: number) => -v / span - Math.floor(-v / span);
        uSplashOff.value.set(off(f.eye[0]), off(f.eye[1]));
        const real = landing(drops) * span * span * uLasts.value;
        splashGeom.instanceCount = Math.max(1, Math.min(DROPS_DRAWN.splashes, Math.ceil(real)));
        uSplashFor.value = Math.max(1, real / splashGeom.instanceCount);
      }
    },
    dispose() {
      flash.dispose();
      for (const g of [streakGeom, splashGeom] as BufferGeometry[]) g.dispose();
      for (const m of [streakMat, splashMat]) m.dispose();
      for (const t of [deckTex, heightTex, patchTex]) t.dispose();
    },
  };
}
