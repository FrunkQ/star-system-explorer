// Light clouds: many soft emitters and point sources added as light, in real units (Alex, 18 Dec 2026: "unify our
// render engine... Nebula and Galactic Glow being the same thing mechanically in the renderer"). One primitive for
// any glow made of many parts: the cosmic web's matter first (web-light.ts), and in time a galaxy's star clouds, a
// nebula's knots, a coma. Each emitter is a Gaussian of light, round or (with `shape`) stretched and squeezed along
// any three axes and seen in projection, its brightness given in cd/m² (linear r g b); each point source is drawn
// over one pixel at its flux there. The one Light mechanism of the one render engine design (UR1). Both add into the finish's half-float picture, so
// the camera's meter and exposure apply as to any True view. Buffers are built once per cloud's key; each frame only
// moves the origin (the eye) and the scale.
//
// Why not the other ways light is added: a `glow` is one textured sprite per object, a `sheet` a textured plane, and
// a point source a square one point of the page across (screen-dots.ts).
import { turnedBy } from "./turned.ts";
import { CustomBlending, OneFactor, SrcColorFactor, ZeroFactor, Vector3, Matrix4, Quaternion, BufferGeometry, Data3DTexture, DynamicDrawUsage, Float32BufferAttribute, InstancedInterleavedBuffer, InterleavedBufferAttribute, DataTexture, LinearFilter, LinearMipmapLinearFilter, Object3D, RedFormat, RepeatWrapping, Sprite, UnsignedByteType } from "three";
import { ADDED } from "./added-light.ts";
import { dotSprite, roundDots } from "./screen-dots.ts";
import { PointsNodeMaterial, SpriteNodeMaterial, type Node } from "three/webgpu";
import { atan, attribute, clamp, dot, exp, float, length, log, log2, max, min, mix, modelViewMatrix, positionView, select, sin, sqrt, smoothstep, tanh, texture, texture3D, uniform, uv, varying, vec2, vec3, vec4 } from "three/tsl";
import type { Vec3 } from "./frames.ts";
import { GIVEN, LEVEL } from "./soft-volumes.ts";

const rows = new Matrix4();
/** A turn told as three rows, for a thing drawn. */
export const liesAs = (q: Quaternion, m: readonly (readonly number[])[]): Quaternion => q.setFromRotationMatrix(rows.set(m[0]![0]!, m[0]![1]!, m[0]![2]!, 0, m[1]![0]!, m[1]![1]!, m[1]![2]!, 0, m[2]![0]!, m[2]![1]!, m[2]![2]!, 0, 0, 0, 0, 1));

/** How far off the picture's middle a cloud is still seen along its own line of sight, as a slope (63°): past any frame's
 * corner, and it keeps what is level with the eye from being drawn out without end. */
const LEAN_MOST = 2;
/** From what size, over its distance, a cloud is seen less and less so, and from what size as from the picture's middle.
 * Summed exactly along 60 lines of sight from inside our galaxy, no line then gives over 1% too much light; with no such
 * limit they gave up to 2.9 times what they should, a brown haze over half the sky (30 Dec 2026). */
const LEAN_NEAR = [0.15, 0.5] as const;

/**
 * How far out each emitter is drawn, in its own widths (sigma). The Gaussian is eased to nothing there (its value at
 * the edge taken off and the rest scaled so the whole light is kept), so the square never shows. 2.5 holds 96% of a
 * Gaussian's light and draws 30% fewer pixels than 3: the many overlapping emitters cost fill, not vertices.
 */
export const CLOUD_REACH = 2.5;
/** The eased Gaussian's middle over a plain one of the same whole light (1 / (1 − e^(−R²/2) (1 + R²/2))). */
const EDGE = Math.exp(-(CLOUD_REACH * CLOUD_REACH) / 2);
const KEEP = 1 / (1 - EDGE * (1 + (CLOUD_REACH * CLOUD_REACH) / 2));

/**
 * How many steps the light is put in from back to front when dark clouds lie among it (UR3): the light's layers, with
 * one of the dark clouds' between each two. Even, so light and dust at one place share a boundary and half the light
 * lies behind; enough of them that a disc seen edge on hides its own middle. Each emitter is shared between the two layers it lies between, so nothing jumps as the camera turns.
 */
export const DUST_LAYERS = 10;
/** The share of the way between two layers over which a volume passes from one to the other. */
const HANDED = 0.25;

/**
 * Dark clouds among the light (UR3; one render engine design section 5: "an absorbing kind, optical depth, for dust"):
 * each a Gaussian of dust that takes light away from whatever is behind it, e^(-depth) in each channel, so blue goes
 * before red. The same shapes and projection as the emitters.
 */
export interface DustCloud {
  at: Float32Array;
  sigma: Float32Array;
  /** Covariance per cloud (xx yy zz xy xz yz), the light cloud's units². */
  shape: Float32Array;
  /** Optical depth in r, g and b through the middle of a round cloud of width sigma. */
  depth: Float32Array;
  /** Optional share per cloud of its depth, 0..1 (a parent's and its children's cross-dissolve). */
  weight?: Float32Array;
  /** Clouds that give way to smaller ones near the eye (soft-volumes.ts). */
  gives?: GivesWay | null;
  /** Detail inside each cloud, as `LightCloud.detail`: its place in the tile per cloud (x y z, and tiles to a unit). */
  phase?: Float32Array;
  /** Fine threads inside the clouds, far smaller than they are; none: each cloud smooth. */
  grain?: DustGrain | null;
}

/**
 * Detail inside dark clouds, by shader (one render engine design 28.8, 28.9): one small tile that repeats, shared by
 * every cloud, multiplies their depth dot by dot, and is laid again finer as the camera nears. Its mean is 1, so dust
 * only moves. It is laid flat round the cloud's own z axis: `round` tiles to a turn, `across` between one turn of a
 * spiral of this pitch (d ln r / d angle) and the next. All numbers are the caller's.
 */
export interface DustGrain {
  /** A square of one byte a dot, `size` on a side, 255 standing for `top` times the mean. One object is one texture. */
  tile: { bytes: Uint8Array; size: number; top: number };
  round: number;
  across: number;
  pitch: number;
  /** Each finer laying is this many times smaller (whole), and how many there are. */
  finer: number;
  layings: number;
}

/** Near the eye these give way to smaller ones drawn from another cloud (soft-volumes.ts `keptShare`, the same rule):
 * how near the eye comes before each one starts to (0: never). */
export interface GivesWay {
  within: Float32Array;
  /** They wait until they are this many times larger (1: they do not), this frame. */
  ease: number;
}

/** The turns of the slow waves a volume's detail is bent by, radians to a tile: none a share of another, so they never line up.
 * With them a `bend` under 0.06 never folds the detail over itself. A drawing's choice. */
const BEND_TURNS = [7.3, 4.1, 12.9, 6.7] as const;
/** Detail inside soft volumes: one small block that repeats in every direction, shared by every volume at every level.
 * It multiplies a volume's light or depth dot by dot; its mean is 1, so it only moves what is there. */
export interface VolumeDetail {
  tile: { bytes: Uint8Array; size: number; top: number };
  /** Each finer laying is this many times smaller, and how many there are. */
  finer: number;
  layings: number;
  /**
   * How far the detail is bent out of the tile's square rows before it is read, in tiles (0 or left out: not at all).
   * The noise is laid on flat planes; an eye among them sees those it nearly stands in edge on, as straight streaks
   * running to a point. Bent, a plane is a rolling sheet and no line of sight lies along it.
   */
  bend?: number;
}

export interface LightCloud {
  /** What the buffers are: a new key rebuilds them. */
  key: string;
  /**
   * Emitters: centres (x y z, the cloud's units), widths (sigma, the same units), and the luminance (r g b, cd/m²) at
   * the middle of a round emitter of that width. That fixes each emitter's whole light (rgb × 8π²σ², in lumens when
   * the units are metres), whatever its shape.
   */
  at: Float32Array;
  sigma: Float32Array;
  rgb: Float32Array;
  /**
   * Optional shape per emitter, its covariance in the cloud's units² (xx yy zz xy xz yz): a filament a needle, a sheet a
   * disc. Seen from any side it is drawn as its projection (the 3D Gaussian integrated along the line of sight, which
   * is a 2D Gaussian), with the same whole light: looking down a needle's length it is a bright small spot, from the
   * side a long faint streak. Left out: round, of width sigma.
   */
  shape?: Float32Array;
  /** Point sources: places, and r g b of the illuminance each gives at one unit's distance (lux). */
  points?: Float32Array;
  points_rgb?: Float32Array;
  /** How near a point stops growing brighter (the cloud's units; 0 by default): its light falls as 1/(d² + near²). */
  points_near?: number;
  /** The brightest a point's pixel may be, in the scene's linear units (none by default): one the eye is nearly on would
   * otherwise fill the picture with its glare. Its colour is kept. */
  points_most?: number;
  /** What a point must be brighter than to be drawn, in the same units (0 by default): it comes up from nothing there, and the
   * fainter ones are the smooth light's. */
  points_least?: number;
  /** The brightest the middle of any one Gaussian may be, in the scene's linear units (none by default): as `points_most`. */
  most?: number;
  /** Where the eye is, in the cloud's units (the scene's origin is the eye). */
  origin: Vec3;
  /** How far the cloud is turned about its own z axis, radians (0 by default): a disc turns whole, with nothing written
   * again. The origin, the order and all else given with it stay in the cloud's own axes, turned with it. */
  turn?: number;
  /** How the cloud's axes (after `turn`) lie in the scene's, as three rows, where they are not the same: a level told in
   * other axes than the one in front (stage/shared.ts). */
  lies?: readonly (readonly number[])[];
  /** It lies behind every cloud here that has dust in it: drawn first, so that dust dims it (a wider level's, stage/shared.ts). */
  behind?: boolean;
  /** Light and dark clouds on their way to being drawn elsewhere: the share of each that goes, for three causes (three
   * numbers each emitter, 0..1, part of what `key` names), and how far along each cause is now. A share told below nought is
   * of a second kind of light (a galaxy's young stars), each cause as far along with those as `young` says. */
  goes?: { light: Float32Array; dark?: Float32Array | null; now: readonly [number, number, number]; young?: readonly [number, number, number] } | null;
  /** Display units per cloud unit (1 by default): a small glow built once at unit size follows a zooming view's scale. */
  size?: number;
  /** cd/m² to the scene's linear units (the view's meter: 0.18 / the metered luminance). */
  scale: number;
  /** A bright disc in front of its point sources, and how much dimmer they are seen over it: a composite photograph's
   * sky is exposed for long and the galaxy before it briefly, so what shines through the disc is seen at the disc's own
   * exposure (stage/shared.ts). `eye` and `normal` in the cloud's axes, `eye` and `radius` in the disc's units, from its middle. */
  veil?: { eye: Vec3; normal: Vec3; radius: number; to: number } | null;
  /** This cloud is a disc, flat about its own z axis through its middle, this far across from there (its scale length). */
  disc?: number;
  /** One pixel's solid angle, steradians, at one pixel a point of the page whatever it is drawn at (point sources' light is spread over it). */
  pixel_sr: number;
  /** A share of the light drawn, 0..1 (a level fading out; 1 by default). */
  alpha?: number;
  /** A sphere (the cloud's units) inside which the light is drawn at `inside` of itself (a level below taking it over). */
  fade?: { centre: Vec3; radius: number; inside: number } | null;
  /** A soft slice: the emitters are drawn by a bell across `toward` (a unit direction, the cloud's units) about `at`, `sigma`
   * deep, and the ones far off it cost no pixels. Given or left out for a key's whole life. */
  slab?: { at: Vec3; toward: Vec3; sigma: number } | null;
  /** Optional weight per emitter (0..1, default 1), so a parent's summary and its children cross-dissolve one by one. */
  weight?: Float32Array;
  /** Dark clouds among the emitters (part of what `key` names; needs `shape` and, each frame, `order`). */
  dust?: DustCloud | null;
  /** Which way is nearer (a unit direction, the cloud's axes) and over how far about the cloud's middle the light and
   * the dark clouds are put in order. Any direction every line of sight runs against will do. */
  order?: { toward: Vec3; half: number };
  /** Optional stable ids, emitters then points (a galaxy's halo address), so a level below can take the same one over. */
  ids?: readonly string[];
  gives?: GivesWay | null;
  detail?: VolumeDetail | null;
  /** With `detail`: each emitter's place in the tile (x y z) and tiles to a unit. */
  phase?: Float32Array;
  /**
   * A cloud whose volumes change as the eye moves: its arrays are kept, as long as the most it ever draws, and written
   * again each time `stamp` moves; only the first `count` emitters and `dark` dust clouds are drawn.
   */
  live?: { stamp: number; count: number; dark: number };
}

/** A disc outshines the sky behind it out to the first of these, in its scale lengths, and the sky is whole again past the
 * second; it is taken as this much flatter than it is wide (fudge UR6-sky-over-a-disc). */
export const VEIL = { within: 5, past: 8, flat: 10 } as const;
/** The place stretched along the disc's axis, so that the disc is a ball and a line of sight's nearest place to its middle says how deep in it goes. */
const stretched = (v: Vec3, n: Vec3): Vec3 => {
  const k = (v[0] * n[0] + v[1] * n[1] + v[2] * n[2]) * (VEIL.flat - 1);
  return [v[0] + k * n[0], v[1] + k * n[1], v[2] + k * n[2]];
};
/** What is left of a point's light seen along `d` past a veil: the shader's own sum, for checks. */
export function veiled(v: NonNullable<LightCloud["veil"]>, d: Vec3): number {
  const e = stretched(v.eye, v.normal);
  const q = stretched(d, v.normal);
  const t = Math.max(0, -(e[0] * q[0] + e[1] * q[1] + e[2] * q[2]) / (q[0] ** 2 + q[1] ** 2 + q[2] ** 2));
  const k = Math.max(0, Math.min(1, (Math.hypot(e[0] + t * q[0], e[1] + t * q[1], e[2] + t * q[2]) / v.radius - VEIL.within) / (VEIL.past - VEIL.within)));
  return v.to ** (1 - k * k * (3 - 2 * k));
}

interface Built {
  key: string;
  /** The light, one a layer (one only with no dust), and the dark clouds between the layers. */
  glow: Sprite[];
  dust: Sprite[];
  stars: Sprite | null;
  starDots: ReturnType<typeof roundDots> | null;
  uScale: { value: number };
  uPoint: { value: number };
  uNear2: { value: number };
  uMost: { value: number };
  uLeast: { value: number };
  uTop: { value: number };
  uPix: { value: number };
  uFadeAt: { value: Vector3 };
  uFadeR: { value: number };
  uFadeIn: { value: number };
  uSize: { value: number };
  uToward: { value: Vector3 };
  uHalf: { value: number };
  uAlpha: { value: number };
  uSlabAt: { value: Vector3 };
  uSlabTo: { value: Vector3 };
  uSlabS: { value: number };
  uEye: { value: Vector3 };
  uVeilEye: { value: Vector3 };
  uVeilUp: { value: Vector3 };
  uVeilR: { value: number };
  uVeilTo: { value: number };
  uGone: { value: Vector3 };
  uGoneYoung: { value: Vector3 };
  uEase: { value: number };
  uEaseDark: { value: number };
  /** A live cloud's buffers, and the stamp they were last written at. */
  stamp: number;
  rewrite: ((live: NonNullable<LightCloud["live"]>) => void) | null;
}

export interface LightClouds {
  /** The objects for this frame's clouds, built or reused. */
  /** `dot_px`: drawn pixels across a point source (screen-dots.ts `dotPx`). */
  objects(clouds: readonly LightCloud[], dot_px?: number): Object3D[];
  dispose(): void;
}

export function makeLightClouds(): LightClouds {
  const built = new Map<string, Built>();
  let leaving: Built[] = [];
  const way = new Quaternion();
  // One texture a tile, however many clouds share it.
  const tiles = new Map<Uint8Array, DataTexture>();
  const tileOf = (t: DustGrain["tile"]) => {
    let x = tiles.get(t.bytes);
    if (!x) {
      x = new DataTexture(t.bytes as Uint8Array<ArrayBuffer>, t.size, t.size, RedFormat, UnsignedByteType);
      x.wrapS = x.wrapT = RepeatWrapping;
      x.magFilter = LinearFilter;
      x.minFilter = LinearMipmapLinearFilter;
      x.generateMipmaps = true;
      x.unpackAlignment = 1;
      x.needsUpdate = true;
      tiles.set(t.bytes, x);
    }
    return x;
  };
  const blocks = new Map<Uint8Array, Data3DTexture>();
  const blockOf = (t: VolumeDetail["tile"]) => {
    let x = blocks.get(t.bytes);
    if (!x) {
      x = new Data3DTexture(t.bytes as Uint8Array<ArrayBuffer>, t.size, t.size, t.size);
      x.format = RedFormat;
      x.type = UnsignedByteType;
      x.wrapS = x.wrapT = x.wrapR = RepeatWrapping;
      x.magFilter = x.minFilter = LinearFilter;
      x.unpackAlignment = 1;
      x.needsUpdate = true;
      blocks.set(t.bytes, x);
    }
    return x;
  };
  const build = (c: LightCloud): Built => {
    const rewrites: ((live: NonNullable<LightCloud["live"]>) => void)[] = [];
    /**
     * Everything an emitter carries rides in ONE interleaved buffer: WebGPU allows 8 vertex buffers a pipeline, and one
     * buffer an attribute made 9 with the clouds that give way, so the pipeline failed and the galaxy was black on a
     * real card (found on the RTX 4070, 22 Dec 2026; WebGL2 allows 16 and never minded). `add` names a part (of rows
     * `every` floats long, from `from`); `lay` packs them once all are named. A live cloud's is packed and sent again
     * whenever it is written.
     */
    const packer = () => {
      const parts: { name: string; size: number; src: Float32Array; every: number; from: number }[] = [];
      return {
        add(name: string, src: Float32Array, size: number, every = size, from = 0) {
          if (parts.some((p) => p.name === name)) return;
          parts.push({ name, size, src, every, from });
        },
        lay(geo: BufferGeometry, n: number, shown: (live: NonNullable<LightCloud["live"]>) => number) {
          const stride = parts.reduce((a, p) => a + p.size, 0);
          const all = new Float32Array(n * stride);
          const pack = (n: number) => {
            let off = 0;
            for (const { size, src, every, from } of parts) {
              for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) all[i * stride + off + k] = src[i * every + from + k]!;
              off += size;
            }
          };
          pack(n);
          const b = new InstancedInterleavedBuffer(all, stride);
          let off = 0;
          for (const p of parts) {
            geo.setAttribute(p.name, new InterleavedBufferAttribute(b, p.size, off));
            off += p.size;
          }
          if (!c.live) return;
          b.setUsage(DynamicDrawUsage);
          // Only what shows is written and sent.
          rewrites.push((live) => {
            const m = Math.max(1, Math.min(n, shown(live)));
            pack(m);
            b.clearUpdateRanges();
            b.addUpdateRange(0, m * stride);
            b.needsUpdate = true;
          });
        },
      };
    };
    type Packer = ReturnType<typeof packer>;
    const uScale = uniform(1);
    const uPoint = uniform(1);
    const uNear2 = uniform(0);
    const uMost = uniform(1e30);
    const uLeast = uniform(0);
    const uTop = uniform(1e30);
    // One pixel's angle, radians: an emitter narrower than about a pixel is drawn a pixel wide with the same whole
    // light (its middle dimmed by the square of the widening), so a glow and a point are the same object at any size.
    const uPix = uniform(1e-3);
    // The fade sphere, in the cloud's units (a radius of 0: none).
    const uFadeAt = uniform(new Vector3());
    const uFadeR = uniform(0);
    const uFadeIn = uniform(1);
    // The cloud's size (display units per cloud unit): the pixel floor is a pixel in display units, so in the
    // cloud's own units it is that over the size.
    const uSize = uniform(1);

    // Back to front, 0 to 1, along `order.toward` (dust among the light only).
    const uToward = uniform(new Vector3(0, 0, 1));
    const uHalf = uniform(1);
    const uAlpha = uniform(1);
    const uSlabAt = uniform(new Vector3());
    const uSlabTo = uniform(new Vector3(0, 0, 1));
    const uSlabS = uniform(1);
    const uEye = uniform(new Vector3());
    const uVeilEye = uniform(new Vector3());
    const uVeilUp = uniform(new Vector3(0, 0, 1));
    const uVeilR = uniform(1);
    const uVeilTo = uniform(1);
    const uGone = uniform(new Vector3());
    const uGoneYoung = uniform(new Vector3());
    /** What is left of a cloud that is going (`goes`). */
    const stays = (rows: Packer, share: Float32Array | null | undefined, n: number): Node<"float"> => {
      if (!share || share.length !== 3 * n) return float(1);
      rows.add("cloudGoes", share, 3);
      const s = attribute("cloudGoes", "vec3");
      return max(float(1).sub(dot(max(s, vec3(0, 0, 0)), uGone)).sub(dot(max(s.negate(), vec3(0, 0, 0)), uGoneYoung)), float(0));
    };
    const uEase = uniform(1);
    const uEaseDark = uniform(1);
    // The layer this sprite draws: each sprite its own, one material between them.
    const uLayer = uniform(0).onObjectUpdate(({ object }) => (object?.userData as { layer?: number } | undefined)?.layer ?? 0);
    const along = (at: Node<"vec3">) => tanh(dot(at, uToward).div(uHalf)).mul(0.5).add(0.5).mul(DUST_LAYERS - 1);

    /**
     * How much of a volume this layer draws: whole in its own, handed to the next over the last `HANDED` of the way
     * between them. Shared evenly all the way, every volume was drawn twice, and drawing them is nearly all the cost.
     */
    const handed = (place: Node<"float">) => clamp(float(0.5).sub(place.sub(uLayer).abs()).div(HANDED).add(0.5), float(0), float(1));

    /** Sprites of one kind, sharing one geometry and one material, one for each of `layers`. */
    const sprites = (geo: BufferGeometry, m: SpriteNodeMaterial, count: number, layers: readonly number[]) =>
      layers.map((layer) => {
        const s = new Sprite(m as unknown as ConstructorParameters<typeof Sprite>[0]);
        s.geometry = geo;
        s.count = count;
        s.frustumCulled = false;
        s.userData.layer = layer;
        // Every layer before anything else drawn see-through, back to front.
        s.userData.layered = layers.length > 1;
        return s;
      });
    const square = () => {
      const geo = new BufferGeometry();
      geo.setAttribute("position", new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
      geo.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      return geo;
    };
    /**
     * A shaped Gaussian seen on the picture: its two widths there (a pixel at least) and its turn, and `lean`, how much
     * longer its line of sight is than the picture's middle one. It is seen along its own line of sight, not the middle
     * one: near the edge of a wide picture the two are far apart, and a tilted disc's flat cells, flattened for the
     * middle, all stood edge on as needles across its arms.
     */
    const seen = (rows: Packer, shape: Float32Array, at: Node<"vec3">, pix: Node<"float">, leans = true) => {
      rows.add("cloudDiag", shape, 3, 6, 0);
      rows.add("cloudOff", shape, 3, 6, 3);
      const dg = attribute("cloudDiag", "vec3");
      const of = attribute("cloudOff", "vec3");
      // The covariance seen on the picture: its parts along the view's right and up (the rows of the view's turn), each
      // with what a step in depth moves its place on the picture.
      const mv = modelViewMatrix as unknown as { [i: number]: { x: Node<"float">; y: Node<"float">; z: Node<"float"> } };
      const eye = modelViewMatrix.mul(vec4(at, 1)).xyz;
      // A flat picture of a cloud holds while it is small for its distance: a near, wide one would be smeared over the view.
      const near = sqrt(max(dg.x.add(dg.y).add(dg.z), float(0))).mul(uSize).div(max(length(eye), float(1e-9)));
      const off = eye.xy.div(max(eye.z.negate(), length(eye.xy).div(LEAN_MOST)).max(float(1e-9))).mul(float(1).sub(smoothstep(float(LEAN_NEAR[0]), float(LEAN_NEAR[1]), near))).mul(leans ? 1 : 0);
      const back = vec3(mv[0]!.z, mv[1]!.z, mv[2]!.z);
      const r = vec3(mv[0]!.x, mv[1]!.x, mv[2]!.x).add(back.mul(off.x));
      const u = vec3(mv[0]!.y, mv[1]!.y, mv[2]!.y).add(back.mul(off.y));
      const times = (v: Node<"vec3">) =>
        vec3(dg.x.mul(v.x).add(of.x.mul(v.y)).add(of.y.mul(v.z)), of.x.mul(v.x).add(dg.y.mul(v.y)).add(of.z.mul(v.z)), of.y.mul(v.x).add(of.z.mul(v.y)).add(dg.z.mul(v.z)));
      const a = dot(r, times(r));
      const b = dot(r, times(u));
      const cc = dot(u, times(u));
      const half = a.add(cc).mul(0.5);
      const spread = sqrt(a.sub(cc).mul(0.5).pow(2).add(b.mul(b)));
      const major = max(sqrt(max(half.add(spread), float(0))), pix);
      const minor = max(sqrt(max(half.sub(spread), float(0))), pix);
      return { major, minor, turn: atan(b.mul(2), a.sub(cc)).mul(0.5), lean: sqrt(dot(off, off).add(1)) };
    };
    // The eased Gaussian over the square (1 at its middle, before the easing's lift).
    const bell = () => {
      const q = uv().sub(0.5).mul(2 * CLOUD_REACH);
      return max(exp(dot(q, q).mul(-0.5)).sub(EDGE), float(0)).mul(KEEP);
    };
    const pixAt = (at: Node<"vec3">) =>
      // A pixel's width at this depth: narrower axes are drawn this wide, their light (or dust) kept.
      max(modelViewMatrix.mul(vec4(at, 1)).z.negate(), float(1e-9)).mul(uPix).mul(0.7).div(uSize);

    /**
     * A Gaussian is drawn at its middle's depth, so as that comes level with the eye its flat square would lie over the
     * whole picture as a veil, and go in one frame once it is behind. It thins out over the last of the way instead.
     */
    const ahead = (at: Node<"vec3">, wide: Node<"float">, rows: Packer, phase: Float32Array | undefined): Node<"float"> => {
      const share = smoothstep(float(0), float(LEVEL), modelViewMatrix.mul(vec4(at, 1)).z.negate().div(uSize).div(max(wide, float(1e-9))));
      if (!phase) return share;
      rows.add("cloudPhase", phase, 4);
      // The fog the eye is inside has no place of its own to be level with (near-volumes.ts FOG).
      return select(attribute("cloudPhase", "vec4").w.lessThan(0), float(1), share);
    };

    /** What a volume keeps for itself this near the eye: none left, its square is folded away. */
    const kept = (rows: Packer, g: GivesWay | null | undefined, ease: Node<"float">, at: Node<"vec3">): Node<"float"> => {
      if (!g) return float(1);
      rows.add("cloudWithin", g.within, 1);
      return float(1).sub(smoothstep(float(1), float(GIVEN), attribute("cloudWithin", "float").div(ease).div(max(length(at.sub(uEye)), float(1e-9)))));
    };
    /** Which way, and how much of `bend`, a place in the tile is moved: two slow waves along each axis, set by the others. */
    const bent = (p: Node<"vec3">): Node<"vec3"> => {
      const wave = (a: Node<"float">, b: Node<"float">, k: number) => sin(a.mul(BEND_TURNS[0]).add(b.mul(BEND_TURNS[1])).add(k)).add(sin(b.mul(BEND_TURNS[2]).sub(a.mul(BEND_TURNS[3])).add(2.1 * k)).mul(0.5));
      return vec3(wave(p.y, p.z, 1), wave(p.z, p.x, 2.7), wave(p.x, p.y, 4.4));
    };
    /** The detail inside a volume at this dot: the tile, fixed in the volume's own space, laid finer and finer. */
    const detailed = (rows: Packer, phase: Float32Array | undefined, at: Node<"vec3">): Node<"float"> => {
      const d = c.detail;
      if (!d || !phase) return float(1);
      rows.add("cloudPhase", phase, 4);
      const ph = varying(attribute("cloudPhase", "vec4"));
      const mv = modelViewMatrix as unknown as { [i: number]: { xyz: Node<"vec3"> } };
      const ray = vec3(dot(mv[0]!.xyz, positionView), dot(mv[1]!.xyz, positionView), dot(mv[2]!.xyz, positionView)).div(uSize.mul(uSize));
      // From its middle to where this line of sight crosses the plane through it.
      const flat = ph.xyz.add(ray.sub(varying(at.sub(uEye))).mul(ph.w)).toVar();
      const p = (d.bend ? flat.add(bent(flat).mul(d.bend)) : flat).toVar();
      const block = blockOf(d.tile);
      let out: Node<"float"> = float(1);
      // Each laying is turned from the last, so the tile's own rows never lie along each other: they made a weave.
      let q: Node<"vec3"> = p;
      for (let k = 0; k < d.layings; k++) {
        if (k) q = vec3(q.y.mul(0.8).add(q.z.mul(0.6)), q.x.mul(-0.8).add(q.y.mul(0.36)).sub(q.z.mul(0.48)), q.x.mul(-0.6).sub(q.y.mul(0.48)).add(q.z.mul(0.64))).toVar();
        out = out.mul(texture3D(block, q.mul(d.finer ** k).add(0.37 * k)).level(float(0)).r.mul(d.tile.top));
      }
      // No size in the tile: a smooth volume (a fog the eye is inside).
      return select(ph.w.greaterThan(0), out, float(1));
    };

    /** How thick the threads are here over the mean: where this line of sight crosses the cloud's own flat middle. */
    const threads = (g: DustGrain, height: Node<"float">, wide: Node<"float">): Node<"float"> => {
      const mv = modelViewMatrix as unknown as { [i: number]: { xyz: Node<"vec3"> } };
      // From the eye to this dot of the sprite, in the cloud's own axes and units.
      const ray = vec3(dot(mv[0]!.xyz, positionView), dot(mv[1]!.xyz, positionView), dot(mv[2]!.xyz, positionView)).div(uSize.mul(uSize)).toVar();
      const far = length(ray).toVar();
      const dz = select(ray.z.lessThan(0), ray.z.min(-1e-9), ray.z.max(1e-9));
      const slack = wide.div(max(far, float(1e-9)));
      const t = float(1).add(clamp(height.sub(uEye.z).div(dz).sub(1), slack.negate(), slack));
      const p = uEye.add(ray.mul(t)).toVar();
      const r = max(length(p.xy), float(1e-6)).toVar();
      const TURN = 2 * Math.PI;
      const phi = atan(p.y, p.x).div(TURN);
      const spiral = log(r).div(TURN * g.pitch);
      // Off the flat middle (seen edge on) the height counts too, so the threads stand up out of the plane.
      const up = p.z.sub(height).div(r.mul(TURN)).mul(2);
      const at = vec2(phi.add(up).mul(g.round), spiral.sub(phi).add(up).mul(g.across)).toVar();
      // The tile's dots to a pixel, worked out (not differenced: the angle jumps where it comes round).
      const steep = Math.max(g.round, g.across / Math.abs(g.pitch));
      // Seen slantwise a pixel covers more dots one way than the other: read coarser by most of that stretch, or the far
      // threads break into scratches.
      const slant = max(ray.z.abs().div(max(far, float(1e-9))), float(0.02)).toVar();
      const level = log2(max(far.mul(t).mul(uPix).div(uSize).mul(steep * g.tile.size).div(r.mul(TURN)), float(1e-6))).sub(log2(slant).mul(0.7)).toVar();
      const tex = tileOf(g.tile);
      let out: Node<"float"> = float(1);
      for (let k = 0; k < g.layings; k++) {
        const f = g.finer ** k;
        out = out.mul(texture(tex, at.mul(f).add(0.37 * k)).level(max(level.add(Math.log2(f)), float(0))).r.mul(g.tile.top));
      }
      // Seen along the plane a line of sight crosses many threads, so they even out (drawn whole, they stood up as fur).
      return mix(float(1), out, smoothstep(float(0.04), float(0.35), slant).mul(0.75).add(0.25));
    };

    let glow: Sprite[] = [];
    let dust: Sprite[] = [];
    const n = c.sigma.length;
    const shaped = !!c.shape && c.shape.length === 6 * n;
    const dark = shaped && c.dust && c.dust.sigma.length > 0 ? c.dust : null;
    if (n > 0) {
      const geo = square();
      const rows = packer();
      rows.add("cloudAt", c.at, 3);
      rows.add("cloudSigma", c.sigma, 1);
      rows.add("cloudRgb", c.rgb, 3);
      rows.add("cloudWeight", c.weight && c.weight.length === n ? c.weight : new Float32Array(n).fill(1), 1);
      const m = new SpriteNodeMaterial({ transparent: true, ...ADDED, depthWrite: false });
      const at = attribute("cloudAt", "vec3");
      const sig = attribute("cloudSigma", "float");
      const pix = pixAt(at);
      let fade = select(length(at.sub(uFadeAt)).lessThan(uFadeR), uFadeIn, float(1)).mul(attribute("cloudWeight", "float")).mul(kept(rows, c.gives, uEase, at)).mul(stays(rows, c.goes?.light, n));
      if (c.slab) {
        const off = dot(at.sub(uSlabAt), uSlabTo).div(uSlabS);
        // Past three widths there is a ninetieth left: let go, smoothly.
        fade = fade.mul(exp(off.mul(off).mul(-0.5))).mul(smoothstep(float(3), float(2.5), off.abs()));
      }
      m.positionNode = at;
      if (shaped) {
        const { major, minor, turn, lean } = seen(rows, c.shape!, at, pix);
        let size = vec2(major, minor).mul(2 * CLOUD_REACH);
        fade = fade.mul(ahead(at, major.div(lean), rows, c.phase));
        if (dark) {
          // Its share in this layer; none: the square is folded away and costs no pixels.
          const share = handed(along(at));
          fade = fade.mul(share);
        }
        if (dark || c.gives || c.slab) size = select(fade.greaterThan(0), size, vec2(0, 0));
        // Its middle: the whole light over 2π √(det) of the seen covariance across its line of sight (a round one gives back rgb).
        m.scaleNode = size;
        m.rotationNode = turn;
        const spread = sig.mul(sig).div(major.mul(minor)).mul(lean);
        const own = attribute("cloudRgb", "vec3").mul(spread).mul(uScale);
        const keep = varying(spread.mul(fade).mul(min(float(1), uTop.div(max(max(own.x, own.y), max(own.z, float(1e-20)))))));
        m.colorNode = vec4(attribute("cloudRgb", "vec3").mul(bell()).mul(keep).mul(detailed(rows, c.phase, at)).mul(uScale), float(1));
      } else {
        const wide = max(sig, pix);
        const keep = varying(sig.div(wide).pow(2).mul(fade));
        const across = vec2(wide.mul(2 * CLOUD_REACH));
        m.scaleNode = c.slab ? select(fade.greaterThan(0), across, vec2(0, 0)) : across;
        m.colorNode = vec4(attribute("cloudRgb", "vec3").mul(bell()).mul(keep).mul(uScale), float(1));
      }
      rows.lay(geo, n, (l) => l.count);
      glow = sprites(geo, m, n, dark ? Array.from({ length: DUST_LAYERS }, (_, k) => k) : [0]);
    }
    if (dark) {
      const nd = dark.sigma.length;
      const geo = square();
      const rows = packer();
      rows.add("cloudAt", dark.at, 3);
      rows.add("cloudSigma", dark.sigma, 1);
      if (dark.weight) rows.add("cloudWeight", dark.weight, 1);
      rows.add("cloudDepth", dark.depth, 3);
      const m = new SpriteNodeMaterial({ transparent: true, depthWrite: false });
      // What is already drawn, times what gets through.
      m.blending = CustomBlending;
      m.blendSrc = ZeroFactor;
      m.blendDst = SrcColorFactor;
      m.blendSrcAlpha = ZeroFactor;
      m.blendDstAlpha = OneFactor;
      const at = attribute("cloudAt", "vec3");
      const sig = attribute("cloudSigma", "float");
      // A galaxy's threaded dust is not leaned: it is looked at from among it, and its thin sheets then stood edge on as dark
      // straight lines, like wood grain (seen in a film, 31 Dec 2026).
      const { major, minor, turn, lean } = seen(rows, dark.shape, at, pixAt(at), !dark.grain);
      const place = max(float(0.5), along(at)).min(DUST_LAYERS - 1.5);
      const share = handed(place).mul(kept(rows, dark.gives, uEaseDark, at)).mul(ahead(at, major.div(lean), rows, dark.phase));
      m.positionNode = at;
      m.scaleNode = select(share.greaterThan(0), vec2(major, minor).mul(2 * CLOUD_REACH), vec2(0, 0));
      m.rotationNode = turn;
      const inside = select(length(at.sub(uFadeAt)).lessThan(uFadeR), uFadeIn, float(1));
      const keep = varying(sig.mul(sig).div(major.mul(minor)).mul(lean).mul(share).mul(inside).mul(dark.weight ? attribute("cloudWeight", "float") : float(1)).mul(stays(rows, c.goes?.dark, nd)));
      // A cloud of light fading out takes its dust's hold on what is behind with it.
      const grain = dark.grain ? threads(dark.grain, varying(at.z), varying(major)) : detailed(rows, dark.phase, at);
      const through = exp(attribute("cloudDepth", "vec3").mul(bell()).mul(keep).mul(grain).negate());
      m.colorNode = vec4(mix(vec3(1, 1, 1), through, uAlpha), float(1));
      rows.lay(geo, nd, (l) => l.dark);
      dust = sprites(geo, m, nd, Array.from({ length: DUST_LAYERS - 1 }, (_, k) => k + 0.5));
    }
    let stars: Sprite | null = null;
    let starDots: ReturnType<typeof roundDots> | null = null;
    if (c.points && c.points_rgb && c.points.length) {
      const m = new PointsNodeMaterial({ size: 1, transparent: true, ...ADDED, depthWrite: false, sizeAttenuation: false });
      const at = attribute("dotAt", "vec3");
      m.positionNode = at;
      starDots = roundDots(m);
      // Illuminance falls as the square of the distance; spread over one pixel it is that pixel's luminance.
      const keep = varying(select(length(at.sub(uFadeAt)).lessThan(uFadeR), uFadeIn, float(1)));
      const off = modelViewMatrix.mul(vec4(at, 1)).xyz;
      // How deep in the disc before it this line of sight goes (`veiled`, in words of its own).
      const out = at.sub(uEye);
      const ray = out.add(uVeilUp.mul(dot(out, uVeilUp).mul(VEIL.flat - 1)));
      const near = length(uVeilEye.add(ray.mul(max(float(0), dot(uVeilEye, ray).negate().div(max(dot(ray, ray), float(1e-30)))))));
      const veil = exp(log(uVeilTo).mul(float(1).sub(smoothstep(float(VEIL.within), float(VEIL.past), near.div(uVeilR)))));
      const seen = varying(attribute("cloudLux", "vec3").div(dot(off, off).add(uNear2)).mul(keep).mul(veil).mul(uPoint));
      const top = max(max(seen.x, seen.y), max(seen.z, float(1e-20)));
      m.colorNode = vec4(seen.mul(min(float(1), uMost.div(top))).mul(max(float(0), float(1).sub(uLeast.div(top)))).mul(starDots.fall), float(1));
      stars = dotSprite({ dotAt: Float32Array.from(c.points), cloudLux: Float32Array.from(c.points_rgb) }, m);
    }
    return { key: c.key, glow, dust, stars, starDots, uScale, uPoint, uNear2, uMost, uLeast, uTop, uPix, uFadeAt, uFadeR, uFadeIn, uSize, uToward, uHalf, uAlpha, uSlabAt, uSlabTo, uSlabS, uEye, uVeilEye, uVeilUp, uVeilR, uVeilTo, uGone, uGoneYoung, uEase, uEaseDark, stamp: c.live?.stamp ?? 0, rewrite: rewrites.length ? (live) => rewrites.forEach((f) => f(live)) : null };
  };
  const drop = (b: Built) => {
    for (const o of [b.glow[0], b.dust[0], b.stars]) {
      if (!o) continue;
      o.geometry.dispose();
      (o.material as { dispose(): void }).dispose();
    }
  };
  return {
    objects(clouds, dot_px = 1) {
      const out: Object3D[] = [];
      const seen = new Set<string>();
      for (const [turn, c] of clouds.entries()) {
        let b = built.get(c.key);
        if (!b) built.set(c.key, (b = build(c)));
        seen.add(c.key);
        const a = Math.max(0, Math.min(1, c.alpha ?? 1));
        b.starDots?.size(dot_px);
        b.uScale.value = c.scale * a;
        b.uPoint.value = (c.scale * a) / Math.max(1e-30, c.pixel_sr);
        b.uNear2.value = ((c.points_near ?? 0) * (c.size ?? 1)) ** 2;
        b.uMost.value = c.points_most ?? 1e30;
        b.uLeast.value = c.points_least ?? 0;
        b.uTop.value = c.most ?? 1e30;
        b.uPix.value = Math.sqrt(Math.max(0, c.pixel_sr));
        b.uFadeAt.value.set(c.fade?.centre[0] ?? 0, c.fade?.centre[1] ?? 0, c.fade?.centre[2] ?? 0);
        b.uFadeR.value = c.fade ? c.fade.radius : 0;
        b.uFadeIn.value = c.fade ? Math.max(0, Math.min(1, c.fade.inside)) : 1;
        b.uSize.value = Math.max(1e-30, c.size ?? 1);
        if (c.order) (b.uToward.value.set(...c.order.toward), (b.uHalf.value = Math.max(1e-30, c.order.half)));
        b.uAlpha.value = a;
        if (c.slab) (b.uSlabAt.value.set(...c.slab.at), b.uSlabTo.value.set(...c.slab.toward), (b.uSlabS.value = Math.max(1e-30, c.slab.sigma)));
        b.uEye.value.set(...c.origin);
        b.uVeilTo.value = c.veil ? Math.max(1e-12, Math.min(1, c.veil.to)) : 1;
        if (c.veil) (b.uVeilEye.value.set(...stretched(c.veil.eye, c.veil.normal)), b.uVeilUp.value.set(...c.veil.normal), (b.uVeilR.value = Math.max(1e-30, c.veil.radius)));
        b.uGone.value.set(...(c.goes?.now ?? [0, 0, 0]));
        b.uGoneYoung.value.set(...(c.goes?.young ?? [0, 0, 0]));
        b.uEase.value = c.gives?.ease ?? 1;
        b.uEaseDark.value = c.dust?.gives?.ease ?? 1;
        if (c.live) {
          if (b.stamp !== c.live.stamp) (b.rewrite?.(c.live), (b.stamp = c.live.stamp));
          for (const s of b.glow) (s.count = Math.max(1, c.live.count)), (s.visible = c.live.count > 0);
          for (const s of b.dust) (s.count = Math.max(1, c.live.dark)), (s.visible = c.live.dark > 0);
        }
        for (const o of [...b.glow, ...b.dust, b.stars]) {
          if (!o) continue;
          // Layered clouds before anything else drawn see-through, one cloud after another as they are listed.
          if (o.userData.layered) o.renderOrder = -1 + 0.12 * Math.min(turn, 7) + ((o.userData.layer as number) + 1) / 100;
          // After the sky's dome, before the first layer of any dust.
          else o.renderOrder = c.behind ? -1.5 : 0;
          const [x, y] = turnedBy(c.origin, c.turn ?? 0);
          o.position.set(-x, -y, -c.origin[2]);
          o.rotation.set(0, 0, c.turn ?? 0);
          if (c.lies) (liesAs(way, c.lies), o.position.applyQuaternion(way), o.quaternion.premultiply(way));
          o.scale.setScalar(c.size ?? 1);
          o.userData.lightCloud = true;
          out.push(o);
        }
      }
      // Clouds not drawn this frame are let go (a level left, a new cube read), one frame late: a cloud built in one's
      // place wears the same shaders, and let go first they would be built again, with nothing to show meanwhile (the
      // galaxy went black for a frame each time its disc was grown anew as time played).
      leaving.forEach(drop);
      leaving = [];
      for (const [k, b] of built) if (!seen.has(k)) (leaving.push(b), built.delete(k));
      return out;
    },
    dispose() {
      built.forEach(drop);
      built.clear();
      leaving.forEach(drop);
      leaving = [];
      for (const t of tiles.values()) t.dispose();
      tiles.clear();
      for (const t of blocks.values()) t.dispose();
      blocks.clear();
    },
  };
}
