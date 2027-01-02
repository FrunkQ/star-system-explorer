// Cloud with depth (CD1; Alex, 1 Jan 2027: "Clouds do need to be 'cloudier'... you notice the clouds being uniform at
// the top"). The deck over a landing was one slab between one base and one top: its gaps were the weather's, but every
// head stood to the same height. Here the same deck, in the same place, with the same share of sky and the same depth,
// is given heads that stand to their own heights and billows on them, and each look is marched through it.
//
// It is drawn once a frame, smaller than the picture, before the picture: for every look, the light the cloud sends, what
// it lets by, and between which distances it stands. Whatever is drawn afterwards reads that (gpu-weather.ts `through`),
// so no surface's own shader marches, and a ship, a hill or the ground takes its share of the cloud before it.
//
// Where cloud stands, how much, how deep and between which heights is the kernel's; the shapes are the picture's own
// (fudge register, CD1-heads, CD1-billows). Nothing reads them back.
import { ClampToEdgeWrapping, Data3DTexture, DataTexture, LinearMipmapLinearFilter, RGBAFormat, HalfFloatType, LinearFilter, Matrix4, NoBlending, PerspectiveCamera, RedFormat, RenderTarget, RepeatWrapping, UnsignedByteType, Vector2, type Texture } from "three";
import { MeshBasicNodeMaterial, QuadMesh, type Node } from "three/webgpu";
import { Break, Fn, If, Loop, clamp, cos, dot, exp, float, floor, fract, int, ivec2, max, min, mix, normalize, outputStruct, pow, property, screenCoordinate, screenUV, select, smoothstep, sin, sqrt, step, texture, textureLoad, texture3D, uniform, vec2, vec3, vec4 } from "three/tsl";
import type { WebGPURenderer } from "three/webgpu";
import { inSlices } from "../../ui-contract/src/index.ts";
import { buildsOf } from "./stage/builds.ts";
import { BELL_TOP, DECK_CELLS, DECK_MIX, DECK_N, deckTable, laidAt } from "./ground-weather.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The block of billows: dots a side. */
export const BILLOW_N = 64;
/** The heads stand to these shares of the deck's own thickness, lowest and highest: as many over the kernel's top as the gaps take from under it (fudge register, CD1-heads). */
export const HEADS = [0.45, 1.25] as const;
/** Distances are kept in these, metres: half floats end at 65,504. */
const UNIT_M = 100;

/** The picture's share of the view's width this frame: all of it at rest, held to the tier's most while things move. */
export const volumeScale = (t: VolumeTier, width: number, height: number, look: number | undefined): number => t.scale * (look !== undefined ? 1 : Math.min(1, Math.sqrt(t.most / Math.max(1, width * height * t.scale * t.scale))));

/** What each step up costs: looks marched at most, looks toward the star from each, and the picture's share of the view's width. */
export interface VolumeTier {
  steps: number;
  sunward: number;
  scale: number;
  /** The most pixels drawn while the view moves; at rest the whole share is. */
  most: number;
}
export const VOLUME_TIERS = {
  /** A film's pictures, taken one by one: every dot of its own. */
  film: { steps: 256, sunward: 4, scale: 1, most: Infinity },
  full: { steps: 96, sunward: 4, scale: 0.5, most: 5.2e5 },
  some: { steps: 48, sunward: 3, scale: 1 / 3, most: 2.3e5 },
} as const satisfies Record<string, VolumeTier>;

const hash = (x: number, y: number, z: number, s: number): number => {
  let h = (Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1) ^ Math.imul(s + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/**
 * Billows: rounded heads on rounded heads (the distance to the nearest of scattered points, Worley 1996,
 * doi:10.1145/237170.237267), three sizes, repeating every way. One slice at a time, so the page can breathe.
 */
export function* billowBlock(n = BILLOW_N): Generator<void, Uint8Array, void> {
  const sum = new Float32Array(n ** 3);
  const layers = [[4, 1], [8, 0.5], [16, 0.25]] as const;
  const points = layers.map(([c], o) => Float32Array.from({ length: c ** 3 * 3 }, (_, i) => hash(Math.floor(i / 3) % c, Math.floor(i / 3 / c) % c, Math.floor(i / 3 / c / c), o * 3 + (i % 3))));
  for (let z = 0; z < n; z++) {
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        let v = 0;
        layers.forEach(([c, a], o) => {
          const [fx, fy, fz] = [(x / n) * c, (y / n) * c, (z / n) * c];
          const [ix, iy, iz] = [Math.floor(fx), Math.floor(fy), Math.floor(fz)];
          let near = 9;
          for (let k = -1; k <= 1; k++)
            for (let j = -1; j <= 1; j++)
              for (let i = -1; i <= 1; i++) {
                const at = (((iz + k + c) % c) * c * c + ((iy + j + c) % c) * c + ((ix + i + c) % c)) * 3;
                const d = (ix + i + points[o]![at]! - fx) ** 2 + (iy + j + points[o]![at + 1]! - fy) ** 2 + (iz + k + points[o]![at + 2]! - fz) ** 2;
                if (d < near) near = d;
              }
          v += a * (1 - Math.min(1, near));
        });
        sum[(z * n + y) * n + x] = v;
      }
    yield;
  }
  let [lo, hi] = [Infinity, -Infinity];
  for (const v of sum) ((lo = Math.min(lo, v)), (hi = Math.max(hi, v)));
  return Uint8Array.from(sum, (v) => Math.round((255 * (v - lo)) / (hi - lo)));
}

/** What the volume takes from the deck it gives depth to (gpu-weather.ts). */
export interface DeckParts {
  uEyeZ: N;
  uEyeXY: N;
  uSun: N;
  /** The world's radius, metres. */
  uWorldR: N;
  uBase: N;
  uTop: N;
  /** The light on level ground under a clear sky at a point of the site's plane. */
  dayAt(xy: N): N;
  uBelow: N;
  /** Repeats a metre of the deck's pattern, and its drift. */
  uPer: N;
  uDrift: N;
  /** How fast a cloud's light falls with its depth. */
  soak: number;
  roundAt(xy: N): N;
  scattered(at: N, lod: N): N;
  plain(at: N, lod: N): N;
  between(dz: N, dist: N, lo: N, hi: N): { len: N; from: N; steep: N };
  flashOn(p: N): N;
  /** The flat deck along a look, for what is too far or too level to march: its light as seen, what it lets by, and where it begins. */
  flat(d: N): { light: N; keep: N; from: N; len: N };
  /** Light leaving the cloud at a distance, as it reaches the eye through the air. */
  aired(light: N, d: N, dist: N, hides: N): N;
}

export interface CloudVolume {
  /** Light `c` from `dist` along the picture's own look, through the cloud before it. */
  through(c: N, dist: N): N;
  /** The share of a light from `dist` along that look which it lets by. */
  lets(dist: N): N;
  /** 1 while the volume is drawn this frame. */
  readonly on: N;
  /** Draws it for this camera (at the origin), `width` by `height` being the picture it is for; `look` counts the looks a resting picture is averaged from. False while its shaders are on their way: the flat deck stands in. */
  draw(renderer: WebGPURenderer, camera: PerspectiveCamera, width: number, height: number, pixel: number, look?: number): boolean;
  show(tier: VolumeTier | null): void;
  dispose(): void;
}

/** The deck's pattern as a texture, and its two reads: laid so that no repeat shows, and as it is. */
export function deckPatternNodes(): { tex: DataTexture; scattered(at: N, lod: N): N; plain(at: N, lod: N): N } {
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
  return { tex: deckTex, scattered, plain: (at, lod) => (texture(deckTex, at) as N).level(lod).x };
}

/** The block, worked out once a page whatever draws with it. */
let made: Promise<Uint8Array> | null = null;
export const billows = (): Promise<Uint8Array> => (made ??= inSlices(billowBlock()));

/** The block of billows as a texture; grey until it is `put`. */
export function billowTexture(): { tex: Data3DTexture; put(bytes: Uint8Array): void } {
  const tex = new Data3DTexture(new Uint8Array(BILLOW_N ** 3).fill(128) as Uint8Array<ArrayBuffer>, BILLOW_N, BILLOW_N, BILLOW_N);
  tex.format = RedFormat;
  tex.type = UnsignedByteType;
  tex.wrapS = tex.wrapT = tex.wrapR = RepeatWrapping;
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return {
    tex,
    put(bytes) {
      (tex.image as { data: Uint8Array }).data.set(bytes);
      tex.needsUpdate = true;
    },
  };
}

/** A loop whose counter has its own name: Direct3D's older compiler (WebGL2 on Windows) takes two nested counters of one name for the same. */
export const hops = (end: number, name: string, body: (i: N) => void): void => void Loop({ start: int(0), end: int(end), type: "int", condition: "<", name } as never, (got: N) => body(got[name]));

/** One deck as a look is marched through it. Heights are over its own base, metres. */
export interface MarchedDeck {
  /** The look, a unit vector (z up), and toward the star. */
  d: N;
  sun: N;
  /** Its thickness. */
  thick: N;
  /** Where the look enters the room its heads may take, and how far it goes there. */
  start: N;
  path: N;
  /** A point's place on the level, and its height over the base, `t` along the look. */
  place(t: N): { xy: N; up: N };
  /** The share of cloud round a place and its depth straight up. */
  roundAt(xy: N): N;
  /** The pattern's repeats at a place. */
  laid(xy: N): N;
  /** Repeats a metre. */
  per: N;
  /** One pixel's angle, the most looks along the way, and the most toward the star. */
  pixel: N;
  steps: N;
  sunward: N;
  /** 0 to 1, elsewhere for each look of a resting picture. */
  turn: N;
  /** The light a place in the cloud sends along the look, were it solid there. */
  light(at: { t: N; up: N; head: N; shade: N; over: N; shadeM: N; overM: N; bumps: N }): N;
  /** What the clear air does over a step: optional (giants, whose air is deep). */
  air?(t: N, ds: N): { lets: N; light: N };
}

/** What a march brings back: light sent, what is let by (each colour its own where the air takes some), and where the cloud stood. */
interface Marched {
  light: N;
  keep: N;
  first: N;
  last: N;
  seenAt: N;
  /** 1 where the looks ran out with more to come, and how far along they had got. */
  rest: N;
  at: N;
}

/** The one march through a deck's heads and billows, for a landing and for the inside of a giant. */
export function marchDeck(block: Data3DTexture, pattern: { scattered(at: N, lod: N): N; plain(at: N, lod: N): N }, p: MarchedDeck): Marched {
  const thick = p.thick;
  /** Billows at a place (the level's plane and height), so many metres to a block. */
  const billow = (at: N, wide: N): N => texture3D(block, fract(at.div(wide))).level(float(0)).r;
  /**
   * How high the cloud stands over its base at a point of the site's plane (0 in a gap), and its depth straight up. The
   * gaps are the flat deck's own: the same pattern, the same share.
   */
  const headAt = (xy: N, lod: N): { high: N; tau: N; x: N } => {
    const round: N = p.roundAt(xy).toVar();
    const at: N = p.laid(xy).toVar();
    const x: N = pattern.scattered(at, lod).toVar();
    const inward: N = clamp(x.sub(float(1).sub(round.x)).div(max(round.x, float(0.02))), 0, 1).toVar();
    // Heads on heads: two finer layings of the one pattern, turned so that their rows never line up with it.
    const finer: N = pattern.plain(vec2(at.x.mul(2.4).sub(at.y.mul(1.8)), at.x.mul(1.8).add(at.y.mul(2.4))), lod.add(1.58));
    const stands: N = mix(float(HEADS[0]), float(HEADS[1]), inward.mul(0.55).add(finer.mul(0.45)));
    // A cloud's edge is rounded, not cut: it climbs to its height over the first part of the way in. Under a closed sky nothing ends.
    const inner: N = clamp(inward.mul(3.2).add(smoothstep(float(0.85), float(1), round.x)), 0, 1).toVar();
    const edge: N = sqrt(inner.mul(float(2).sub(inner)));
    return { high: stands.mul(edge).mul(thick), tau: round.y, x };
  };

  const light: N = vec3(0, 0, 0).toVar();
  const keep: N = vec3(1, 1, 1).toVar();
  const first: N = float(-1).toVar();
  const last: N = float(0).toVar();
  const seenAt: N = float(0).toVar();
  // Each look starts a different share of a step in, in an order that evens out over its neighbours (interleaved
  // gradient noise, Jimenez 2014), so steps show as fine grain and not as shells.
  const sc: N = floor(screenCoordinate as N);
  const shake: N = fract(fract(dot(sc, vec2(0.06711056, 0.00583715))).mul(52.9829189).add(p.turn)).toVar();
  const least: N = thick.div(36).toVar();
  const t: N = p.start.add(least.mul(shake)).toVar();
  const end: N = p.start.add(p.path).toVar();
  // How long the last step was: a look that lands in cloud after a long one goes back and comes on again carefully.
  const long: N = float(0).toVar();
  const careful: N = float(-1).toVar();
  // Where a look first meets cloud is halved down to, for the looks beside it take the same long steps and would stop at
  // the same shells, drawn on a far slope as ledges. What is left to halve, metres; below 0 until cloud is met.
  const halves: N = float(-1).toVar();
  // The cloud toward the star from the last place that was asked, metres, and how much of the light it has stood for since.
  const before: N = float(0).toVar();
  const spent: N = float(1).toVar();
  hops(256, "hop", (hop) => {
    If(float(hop).greaterThan(p.steps).or(t.greaterThan(end)).or(keep.y.lessThan(0.015)), () => {
      Break();
    });
    const stood = p.place(t);
    const xy: N = stood.xy.toVar();
    const up: N = stood.up.toVar();
    const wide: N = t.mul(p.pixel).toVar();
    const lod: N = max(float(0), wide.mul(p.per).mul(256).log2()).toVar();
    // Heads lean and overhang: where the pattern is read wanders with height.
    const lean: N = billow(vec3(xy, up.mul(1.6)).add(vec3(911, 377, 0)), thick.mul(2.6)).sub(0.5).toVar();
    const { high, tau, x } = headAt(xy.add(vec2(lean, lean.mul(-0.7)).mul(thick.mul(0.75))), lod);
    const head: N = high.toVar();
    const gap: N = max(up.sub(head), up.negate()).toVar();
    // Near by the steps are as short as the eye would see; far off they lengthen, so that a level look reaches the horizon's own heads.
    const fine: N = max(max(min(least, t.mul(0.035)), thick.div(400)), max(wide.mul(1.5), t.mul(float(4).div(max(p.steps, float(96)))).sub(thick.mul(0.05)))).toVar();
    const step: N = select(t.lessThan(careful), fine, clamp(gap.mul(0.5), fine, thick.mul(0.18).add(t.mul(0.02)))).toVar();
    const shell: N = thick.mul(0.17);
    const back: N = gap.lessThan(shell.mul(0.9)).and(long.greaterThan(fine.mul(1.5))).and(halves.lessThan(0)).toVar();
    const enough: N = max(least, wide).toVar();
    const met: N = float(0).toVar();
    If(back, () => {
      careful.assign(t);
      step.assign(long.sub(fine).negate());
      long.assign(0);
    });
    If(back.not().and(gap.lessThan(shell)), () => {
      // The block repeats; the deck's own pattern does not. Turned, and pushed about by it, no row of billows shows far off.
      const aside: N = x.mul(thick.mul(0.9)).toVar();
      const at: N = vec3(xy.x.mul(0.829).sub(xy.y.mul(0.559)).add(aside), xy.x.mul(0.559).add(xy.y.mul(0.829)).sub(aside.mul(0.6)), up.mul(1.15)).toVar();
      const broad: N = billow(at, thick.mul(1.7)).mul(0.5).add(billow(at.add(vec3(311, 127, 74)), thick.mul(0.53)).mul(0.28)).toVar();
      // The finest go as the eye stops making them out: each block holds heads a sixteenth of itself across.
      const small = (share: number): N => float(1).sub(smoothstep(float(0.03), float(0.12), wide.div(thick.mul(share))));
      const bumps: N = broad.add(mix(float(0.5), billow(at, thick.mul(0.19)), small(0.19)).mul(0.15)).add(mix(float(0.5), billow(at, thick.mul(0.061)), small(0.061)).mul(0.07)).toVar();
      // Billows stand out of the head's own surface and are cut into it; the base stays nearly level.
      const into: N = min(head.sub(up).div(shell), up.div(shell).mul(2.5)).add(bumps.sub(0.55).mul(2.4)).toVar();
      const there: N = clamp(into.mul(2.2), 0, 1).mul(smoothstep(float(0), thick.mul(0.02), head)).toVar();
      met.assign(select(there.greaterThan(0.003), float(1), float(0)));
      // (Air that is added up along the way, a giant's, is not gone over twice.)
      if (!p.air) halves.assign(select(met.greaterThan(0.5).and(first.lessThan(0)).and(halves.lessThan(0)), max(long, float(0)), halves));
      If(there.greaterThan(0.003).and(halves.lessThanEqual(enough).or(first.greaterThanEqual(0))), () => {
        const sigma: N = tau.div(thick).toVar();
        // Toward the star: how much cloud lies before it, a few looks each reaching farther. The dearest part of a look, so it is
        // asked again only once what it last told has been seen for a share of the light.
        If(spent.greaterThan(0.05), () => {
        before.assign(0);
        spent.assign(0);
        const reach: N = thick.mul(0.05).toVar();
        const gone: N = float(0).toVar();
        hops(4, "sunHop", (k) => {
          If(float(k).greaterThanEqual(p.sunward), () => {
            Break();
          });
          const s: N = gone.add(reach.mul(0.5)).toVar();
          const sun: N = vec3(p.sun.x, p.sun.y, max(p.sun.z, float(0.03)));
          const sz: N = up.add(sun.z.mul(s));
          const h: N = headAt(xy.add(vec2(sun.x, sun.y).mul(s)), max(lod, float(1)));
          // The billow next to this one shades it; farther off only the heads do.
          const beside: N = bumps.toVar();
          If(float(k).lessThan(2), () => {
            const q: N = at.add(vec3(sun.x.mul(0.829).sub(sun.y.mul(0.559)), sun.x.mul(0.559).add(sun.y.mul(0.829)), sun.z.mul(1.15)).mul(s));
            beside.assign(billow(q, thick.mul(1.7)).mul(0.5).add(billow(q.add(vec3(311, 127, 74)), thick.mul(0.53)).mul(0.28)).add(bumps.sub(broad)));
          });
          before.addAssign(clamp(h.high.sub(sz).div(shell).add(beside.sub(0.55).mul(2.4)).mul(1.4), 0, 1).mul(reach));
          gone.addAssign(reach);
          reach.mulAssign(2.4);
        });
        });
        const shade: N = before.mul(sigma).toVar();
        const over: N = max(head.sub(up), float(0)).mul(sigma).toVar();
        const glow: N = p.light({ t, up, head, shade, over, shadeM: before, overM: max(head.sub(up), float(0)), bumps });
        const ds: N = min(step, max(float(0.7).div(max(sigma, float(1e-6))), least)).toVar();
        step.assign(ds);
        const lets: N = exp(sigma.mul(there).mul(ds).negate()).toVar();
        const got: N = keep.mul(float(1).sub(lets)).toVar();
        light.addAssign(glow.mul(got));
        spent.addAssign(got.y);
        seenAt.addAssign(t.mul(got.y));
        keep.mulAssign(lets);
        first.assign(select(first.lessThan(0), t, first));
        last.assign(t.add(ds));
      }).Else(() => {
        step.assign(fine);
        spent.assign(1);
      });
    });
    If(halves.greaterThanEqual(0).and(first.lessThan(0)), () => {
      If(halves.greaterThan(enough), () => {
        halves.mulAssign(0.5);
        step.assign(select(met.greaterThan(0.5), halves.negate(), halves));
      }).Else(() => {
        // Just short of it: on by what is left, and the look goes on as any.
        step.assign(enough);
        halves.assign(-1);
      });
    });
    if (p.air) {
      const air = p.air(t, max(step, float(0)));
      light.addAssign((air.light as N).mul(keep));
      keep.mulAssign(air.lets);
    }
    long.assign(select(back, float(0), step));
    t.addAssign(step);
  });
  const rest: N = select(t.lessThan(end).and(keep.y.greaterThanEqual(0.015)), float(1), float(0)).toVar();
  return { light, keep, first, last, seenAt, rest, at: t };
}

/** A small picture read larger: four looks round each place, so the grain of the steps' starts goes. `dot` is its pixel's share of the whole. */
export const smoothed = (tex: Texture | N, dot: N): N => [[-0.9, -0.4], [0.4, -0.9], [0.9, 0.4], [-0.4, 0.9]].reduce((sum: N, [x, y]) => sum.add((tex.isTexture ? texture(tex) : tex).sample((screenUV as N).add(dot.mul(vec2(x!, y!))))), vec4(0, 0, 0, 0)).mul(0.25);

/** Forward through thin edges: the silver lining (two Henyey-Greenstein lobes, as a share of an even glow). */
const silverOf = (toward: N): N => {
  const lobe = (g: number): N => float(1 - g * g).div(pow(float(1 + g * g).sub(toward.mul(2 * g)), 1.5));
  return clamp(lobe(0.75).mul(0.35).add(lobe(-0.15).mul(0.65)), 0, 4);
};

export function createCloudVolume(p: DeckParts): CloudVolume {
  const block = billowTexture();
  let blocks: "none" | "asked" | "here" = "none";
  const target = new RenderTarget(4, 4, { count: 2, type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, depthBuffer: false });
  target.textures[0]!.name = "cloud";
  target.textures[1]!.name = "stands";
  const uOn = uniform(0);
  const uInverse = uniform(new Matrix4());
  const uPixel = uniform(1e-3);
  const uSteps = uniform(96);
  const uSunward = uniform(4);
  const uTurn = uniform(0);

  const thick: N = max(p.uTop.sub(p.uBase), float(1));
  const standsOut: N = property("vec4", "cloudStands");
  const marched = Fn(() => {
    const ndc: N = vec2((screenUV as N).x.mul(2).sub(1), float(1).sub((screenUV as N).y.mul(2)));
    const far: N = uInverse.mul(vec4(ndc, 0.5, 1));
    const d: N = normalize(far.xyz.div(far.w)).toVar();
    const flat = p.flat(d);
    const flatLight: N = flat.light.toVar();
    const flatKeep: N = flat.keep.toVar();
    const ceiling: N = p.uBase.add(thick.mul(HEADS[1] + 0.1));
    const { from, len, steep } = p.between(d.z, float(1e7), p.uBase, ceiling);
    const start: N = (from as N).toVar();
    const path: N = (len as N).toVar();
    // A look too level to make a head out takes the flat deck, whose lumps run together there. From within nothing is level.
    const among: N = p.uEyeZ.greaterThan(p.uBase).and(p.uEyeZ.lessThan(ceiling));
    const marchs: N = select(among, float(1), smoothstep(float(0.015), float(0.05), steep)).mul(float(1).sub(smoothstep(thick.mul(60), thick.mul(150), start))).toVar();
    const light: N = vec3(0, 0, 0).toVar();
    const keep: N = float(1).toVar();
    const first: N = float(-1).toVar();
    const last: N = float(0).toVar();
    const seenAt: N = float(0).toVar();
    const rest: N = float(0).toVar();
    If(path.greaterThan(0).and(marchs.greaterThan(0)), () => {
      const sunUp: N = smoothstep(float(-0.05), float(0.2), p.uSun.z);
      const steeply: N = pow(max(p.uSun.z, float(0.07)), -0.7).mul(sunUp).toVar();
      // The star's own share of the light on level ground; the rest comes from the whole sky.
      const direct: N = mix(float(0.15), float(0.78), smoothstep(float(0), float(0.35), p.uSun.z)).mul(sunUp).toVar();
      const toward: N = dot(d, p.uSun).toVar();
      const R: N = float(1).sub(float(1).div(p.roundAt(p.uEyeXY.add(vec2(d.x, d.y).mul(start))).y.mul(p.soak).add(1))).toVar();
      const S: N = p.dayAt(p.uEyeXY.add(vec2(d.x, d.y).mul(start))).div(Math.PI).toVar();
      const silver: N = silverOf(toward).toVar();
      const got = marchDeck(block.tex, p, {
        d,
        sun: p.uSun,
        thick,
        start,
        path,
        // Height over the round ground.
        place: (at) => ({ xy: p.uEyeXY.add(vec2(d.x, d.y).mul(at)), up: p.uEyeZ.add(d.z.mul(at)).add(dot(vec2(d.x, d.y), vec2(d.x, d.y)).mul(at).mul(at).div(p.uWorldR.mul(2))).sub(p.uBase) }),
        roundAt: (xy) => p.roundAt(xy),
        laid: (xy) => xy.mul(p.uPer).add(p.uDrift),
        per: p.uPer,
        pixel: uPixel,
        steps: uSteps,
        sunward: uSunward,
        turn: uTurn,
        light: ({ t, up, head, shade, over, bumps }) => {
          // Light deep in a cloud falls slowly, as one over its depth and not by the power (the two-stream answer the
          // flat deck uses); what has met no drop yet goes by the power and keeps its way.
          const soaks = (x: N): N => float(1).div(x.mul(p.soak * 2.2).add(1));
          const beam: N = soaks(shade).mul(0.72).add(exp(shade.mul(-0.6)).mul(silver).mul(0.34));
          // Crevices, and heads lower than those round them, see less of the sky.
          const open: N = soaks(over).mul(mix(float(0.45), float(1), smoothstep(float(0.2), float(0.75), bumps))).mul(mix(float(0.55), float(1.15), clamp(up.div(thick), 0, 1)));
          const below: N = p.uBelow.mul(float(1).sub(soaks(over))).mul(mix(float(1.35), float(0.6), clamp(head.div(thick).mul(0.7).add(bumps.mul(0.5)).sub(0.2), 0, 1)));
          // Light that has wandered from head to head fills a crevice less than a crest: what gives a cloud its shape under a high sun.
          const crest: N = mix(float(0.5), float(1), smoothstep(float(0.25), float(0.8), bumps));
          return S.mul(R.mul(beam.mul(crest).mul(direct).mul(steeply).add(open.mul(float(1).sub(direct)).mul(1.1)))).add(S.mul(below)).add(p.flashOn(d.mul(min(t, float(4e5)))).div(Math.PI));
        },
      });
      light.assign(got.light);
      keep.assign(got.keep.y);
      first.assign(got.first);
      last.assign(got.last);
      seenAt.assign(got.seenAt);
      rest.assign(got.rest);
    });
    // Out of looks with more to come: the flat deck stands for the rest.
    const hides: N = float(1).sub(keep).toVar();
    // What is left past a hundredth is as good as nothing, and the eye would see the sun's disc through it.
    const shut: N = select(keep.lessThan(0.02), float(0), keep);
    const at: N = seenAt.div(max(hides, float(1e-4)));
    const aired: N = p.aired(light.div(max(hides, float(1e-4))), d, at, hides).mul(hides);
    const on: N = marchs.mul(select(path.greaterThan(0), float(1), float(0))).toVar();
    const colour = vec4(mix(flatLight, aired.add(flatLight.mul(keep).mul(rest)), on) as unknown as Node<"vec3">, mix(flatKeep, mix(shut, keep.mul(flatKeep), rest), on) as unknown as Node<"float">);
    const near: N = mix(flat.from, select(first.lessThan(0), start, first), on);
    const end: N = mix(flat.from.add(flat.len), select(first.lessThan(0), start.add(path), last), on);
    standsOut.assign(vec4(near.div(UNIT_M), end.div(UNIT_M), 0, 1));
    return colour;
  });

  const material = new MeshBasicNodeMaterial({ blending: NoBlending, depthTest: false, depthWrite: false });
  material.fragmentNode = outputStruct(marched() as Node, standsOut as Node) as unknown as Node<"vec4">;
  const quad = new QuadMesh(material);
  const uDot = uniform(new Vector2(0, 0));
  const seen: N = smoothed(target.textures[0]!, uDot);
  const standing = texture(target.textures[1]!, screenUV as N);

  /** The cloud along this pixel's look, and what it lets by of a light `dist` off. */
  const before = (dist: N): { s: N; lets: N } => {
    const s: N = (seen as N).toVar();
    const at: N = (standing as N).xy.mul(UNIT_M).toVar();
    // A thing among the cloud has only the cloud before it: that share of its depth.
    const share: N = clamp((dist as N).sub(at.x).div(max(at.y.sub(at.x), float(1))), 0, 1).toVar();
    const keep: N = pow(max(s.w, float(1e-3)), share).toVar();
    return { s, lets: select(share.greaterThan(0.999), s.w, keep) };
  };

  let tier: VolumeTier | null = null;
  const held = new Vector2();
  return {
    on: uOn,
    lets: (dist) => before(dist).lets,
    through(c, dist) {
      const { s, lets } = before(dist);
      return (c as N).mul(lets).add(s.xyz.mul(float(1).sub(lets).div(max(float(1).sub(s.w), float(1e-3)))));
    },
    show(t) {
      tier = t;
      uOn.value = t ? 1 : 0;
      if (t) ((uSteps.value = t.steps), (uSunward.value = t.sunward));
    },
    draw(renderer, camera, width, height, pixel, look) {
      if (!tier) return true;
      const builds = buildsOf(renderer);
      if (blocks === "none") {
        blocks = "asked";
        builds.awaits(billows().then((b) => (block.put(b), (blocks = "here"))));
      } else if (blocks === "asked") return false; // Drawn once, which set its shaders building; not again until the block is here.
      const scale = volumeScale(tier, width, height, look);
      const [w, h] = [Math.max(4, Math.round(width * scale)), Math.max(4, Math.round(height * scale))];
      if (held.x !== w || held.y !== h) (target.setSize(w, h), held.set(w, h), uDot.value.set(1 / w, 1 / h));
      camera.updateMatrixWorld();
      uInverse.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      uPixel.value = pixel / scale;
      // At rest each look starts its steps elsewhere, and their mean is smooth.
      uTurn.value = ((look ?? 0) * 0.6180339887) % 1;
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      builds.begin();
      quad.render(renderer as never);
      const ready = !builds.end().size && blocks === "here";
      renderer.setRenderTarget(was);
      uOn.value = ready ? 1 : 0;
      return ready;
    },
    dispose() {
      target.dispose();
      block.tex.dispose();
      material.dispose();
    },
  };
}
