// The texture ladder (VP3, SSE4-visual-polish-design.md section 5.3): a world's face from space at the size the
// screen can show, from the kernel's own tiles. This is the fact rung of the detail ladder (ladder.ts): nothing here
// invents ground; it only reads the tiles, at whatever levels have been read, and its relief is the tiles' own
// heights at true scale.
//
// - `faceSize` picks the cube face's edge in texels so one texel is about one screen pixel (64 to 512 on the basic
//   tier, to 2048 on high, 4096 at rest).
// - `levelFor` and `tilesFacing` say which kernel tiles are worth reading for that size, nearest the viewer first.
// - `composeFaces` takes any mix of tile levels into one picture per cube face (the deepest read wins; coarser levels
//   fill the gaps), colour from the tiles (the survey colours, as the Body globe and V10a use) and height in metres.
//   The GPU lays it (lay-faces-gpu.ts); `layer` is its processor twin, for the flat map and the tests.
// - `sampleFaces` and `reliefNormal` are the processor twin of the GPU bake (texture-ladder-gpu.ts): bilinear inside
//   a face, and the surface normal tilted by the real slope between neighbouring texels (Horn 1981's idea, on the
//   sphere), so craters and ranges catch the light near the terminator where the sun grazes them.
import { channelsOf, dustOf, groundStains, stainTexel, type StainHue } from "./stain-look.ts";
import { cubeDirection, drain, edgeNoise, plantsLeave, ROUGHNESS, say, SURFACE_COVERS as COVERS, sampleColour, topHeight, type SurfaceTile, type Tier } from "../../ui-contract/src/index.ts";

/** The kernel's samples along a tile's edge (atlas settings `tile_samples`: 256 on the sample Sol; read `tile.samples` where a tile is at hand). */
export const TILE_SAMPLES = 256;
/** The smallest face baked. */
export const FACE_MIN = 64;
/** The largest face each tier bakes (design 8.5: B to 512, H to 2048, at rest to 4096). */
export const FACE_CAP: Readonly<Record<Tier | "gpu-ultra", number>> = { text: 0, canvas: 0, "gpu-basic": 512, "gpu-high": 2048, "gpu-ultra": 2048, still: 4096 };
/** PQ7: the edge noise's usual span (ui-contract `edgeNoise` seldom passes ±0.6): rough edges scale it to ±1 and clip, so an edge uses its whole roughness. */
export const EDGE_NOISE_SPAN = 0.6;
/** The deepest a composed face picture goes (texels along its edge): a picture finer than this is not held on the processor. */
export const COMPOSE_MAX = 1024;

/**
 * The cube face's edge in texels for a disc `disc_px` across: a quarter of the way round the globe spans one face,
 * so the face edge seen square-on covers about π/4 of the disc's width. Rounded up to a power of two and held inside
 * the tier's range; 0 when the tier bakes no faces.
 */
export function faceSize(disc_px: number, tier: Tier | "gpu-ultra"): number {
  const cap = FACE_CAP[tier] ?? 0;
  if (cap <= 0) return 0;
  const want = Math.max(1, (disc_px * Math.PI) / 4);
  const p = Math.pow(2, Math.ceil(Math.log2(want)));
  return Math.max(FACE_MIN, Math.min(cap, p));
}

/** The deepest tile level worth reading for a face of `face_px` texels: its samples then meet the texels. */
export function levelFor(face_px: number, samples = TILE_SAMPLES): number {
  if (!(face_px > samples)) return 0;
  return Math.max(0, Math.ceil(Math.log2(face_px / samples) - 1e-9));
}

type V3 = [number, number, number];
/** Normal, right and up of each cube face (atlas.rs FACES, as ui-contract's globe.ts). */
const FACES: readonly (readonly [V3, V3, V3])[] = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[-1, 0, 0], [0, -1, 0], [0, 0, 1]],
  [[0, 1, 0], [-1, 0, 0], [0, 0, 1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
  [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
];
const Q = Math.PI / 4;
/** The direction at cube coordinates (u, v) on a face (equiangular, as the kernel's atlas). */
export function faceDirection(face: number, u: number, v: number): V3 {
  const [n, r, t] = FACES[face]!;
  const a = Math.tan(u * Q);
  const b = Math.tan(v * Q);
  const x = n[0] + a * r[0] + b * t[0];
  const y = n[1] + a * r[1] + b * t[1];
  const z = n[2] + a * r[2] + b * t[2];
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}
/** The face and cube coordinates of a direction (the inverse of faceDirection). */
export function directionFace(d: readonly number[]): { face: number; u: number; v: number } {
  const ax = Math.abs(d[0]!);
  const ay = Math.abs(d[1]!);
  const az = Math.abs(d[2]!);
  const face = ax >= ay && ax >= az ? (d[0]! >= 0 ? 0 : 1) : ay >= az ? (d[1]! >= 0 ? 2 : 3) : d[2]! >= 0 ? 4 : 5;
  const [n, r, t] = FACES[face]!;
  const k = d[0]! * n[0] + d[1]! * n[1] + d[2]! * n[2];
  return { face, u: Math.atan((d[0]! * r[0] + d[1]! * r[1] + d[2]! * r[2]) / k) / Q, v: Math.atan((d[0]! * t[0] + d[1]! * t[1] + d[2]! * t[2]) / k) / Q };
}

/**
 * How much each face says at a direction, own face first: all of it, but for the half texel along its rim. Each face's
 * samples stop half a texel short of its edge, so there the reading goes over from one face's last to the next's
 * first. Held at the last until the edge instead, the whole step between them fell on the edge itself, and the ground's
 * slope there came out many times too steep: a hair-thin dark or bright line along every edge of the cube (30 Dec 2026).
 * `n` gives a face's texels across, 0 where it has no picture. Null: the direction's own face has none.
 */
export function facesAt(d: readonly number[], n: (face: number) => number): { face: number; u: number; v: number; w: number }[] | null {
  const own = directionFace(d);
  const n0 = n(own.face);
  if (!n0) return null;
  const inside = 1 - Math.max(Math.abs(own.u), Math.abs(own.v));
  const out = [{ ...own, w: Math.min(1, 0.5 + (inside * n0) / 2) }];
  let sum = out[0]!.w;
  for (let axis = 0; axis < 3; axis++) {
    if (axis === own.face >> 1 || Math.abs(d[axis]!) < 0.4) continue;
    const face = axis * 2 + (d[axis]! >= 0 ? 0 : 1);
    const m = n(face);
    // Where the direction stands on that face's grid, carried on past its edge.
    const [, r, t] = FACES[face]!;
    const k = Math.abs(d[axis]!);
    const u = Math.atan((d[0]! * r[0] + d[1]! * r[1] + d[2]! * r[2]) / k) / Q;
    const v = Math.atan((d[0]! * t[0] + d[1]! * t[1] + d[2]! * t[2]) / k) / Q;
    const w = 0.5 - ((Math.max(Math.abs(u), Math.abs(v)) - 1) * m) / 2;
    if (m && w > 0) (out.push({ face, u, v, w }), (sum += w));
  }
  if (out.length > 1) for (const f of out) f.w /= sum;
  else out[0]!.w = 1;
  return out;
}

export interface TileKey {
  face: number;
  level: number;
  x: number;
  y: number;
}

/**
 * The tiles at `level` whose centres face the viewer (`toward`: unit direction from the body's centre to the camera,
 * in the body's frame, pole on z), nearest the middle of the disc first, at most `max`. A tile just over the limb is
 * kept (its centre up to 0.2 behind the limb), so turning the globe a little shows no hole.
 */
export function tilesFacing(toward: readonly number[], level: number, max: number): TileKey[] {
  const n = 1 << level;
  const out: { k: TileKey; d: number }[] = [];
  for (let face = 0; face < 6; face++) {
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const c = faceDirection(face, -1 + (2 * (x + 0.5)) / n, -1 + (2 * (y + 0.5)) / n);
        const d = c[0] * toward[0]! + c[1] * toward[1]! + c[2] * toward[2]!;
        if (d > -0.2) out.push({ k: { face, level, x, y }, d });
      }
    }
  }
  out.sort((a, b) => b.d - a.d || a.k.face - b.k.face || a.k.y - b.k.y || a.k.x - b.k.x);
  return out.slice(0, Math.max(0, max)).map((o) => o.k);
}

/** One picture per cube face: sRGB colour and height in metres, `n` texels along the edge. */
export interface FacePicture {
  n: number;
  /** Colour, and in alpha the liquid cover (water, magma, hydrocarbon: a flat sea surface, no relief): 255 wet, 0 dry. Laid as the GPU takes it, so handing it over is a copy. */
  readonly rgba: Uint8Array;
  readonly height_m: Float32Array;
  /** Any of it is wet. */
  wet: boolean;
  /** The deepest tile level laid into it. */
  level: number;
  /** The tiles it is laid from, coarse first. With them the GPU lays it (lay-faces-gpu.ts), and the picture above is laid here only when it is read. */
  samples?: readonly TileSamples[];
  /** The picture with texel `o` laid, and perhaps no more, for a view that reads a few of them. */
  texel?(o: number): { rgba: Uint8Array; height_m: Float32Array };
}
/** What a composite remembers of a tile laid in it: where it lies and how finely, not the tile itself. */
export interface LaidTile {
  key: TileKey;
  /** Samples along its edge. */
  n: number;
  spacing_m: number;
  hash: string;
}
/** One tile's samples as they are laid: colour (stained) with the edge kind in alpha, and height. */
export interface TileSamples {
  key: TileKey;
  n: number;
  /** sRGB, and the kind: the sample's cover, or on bare ground `BARE` and its material. */
  rgbk: Uint8Array;
  height_m: Float32Array;
  /** The lowest and highest of them. */
  range_m: readonly [number, number];
  wet: boolean;
}
/** Kinds from here on are bare ground. */
export const BARE = 64;
const wetKind = (k: number) => k < BARE && (COVERS[k] ?? "none") !== "none" && COVERS[k] !== "ice";
export interface Composite {
  faces: (FacePicture | null)[];
  /** The tiles' signature: a new tile read changes it, so a bake can be kept until then. */
  signature: string;
  /** The body's radius from the tiles' own spacing (spacing × samples × 2^level = a quarter of the way round), 0 with no tiles. */
  radius_m: number;
  /**
   * The tiles it was composed from, so finer ones can be laid over it later (withFiner). Their samples as laid (8 bytes
   * each), or only what they are where finer ones hide them; never the kernel's tiles, whose every channel (some 40
   * bytes a sample) was once held here a second time for each world of the system (MEM1).
   */
  tiles: readonly (SampledTile | LaidTile)[];
  /** The stains laid on its bare ground (stain-look.ts, TRUE4), kept so finer tiles are stained alike. */
  stains?: readonly StainHue[];
}

/**
 * Lay the tiles read so far into one picture per face. Each face's picture is as fine as its deepest tile (up to
 * COMPOSE_MAX texels); coarser tiles are laid first and finer ones over them, so a part of the face read only at
 * level 0 still shows, at its own coarseness. A face with no tile is null (drawn plain, as today).
 */
export function composeFaces(tiles: readonly AnyTile[], stains: readonly StainHue[] = [], reuse?: Reuse): Composite {
  return drain(composeFacesSteps(tiles, stains, reuse));
}

/** A tile to compose: the kernel's, or one a composite already holds. */
export type AnyTile = SurfaceTile | SampledTile | LaidTile;
const isSamples = (t: AnyTile): t is SampledTile => "rgbk" in t;
const isRaw = (t: AnyTile): t is SurfaceTile => "samples" in t;

/** A tile's samples and what they came from. */
export type SampledTile = TileSamples & LaidTile;

/** What a composite is laid over: the pictures before it, and the tiles it adds to them. */
export interface Reuse {
  faces: readonly (FacePicture | null)[];
  added: ReadonlySet<AnyTile>;
}

/** What the tiles of a composite hold, bytes. */
export const laidBytes = (tiles: readonly (SampledTile | LaidTile)[]): number => tiles.reduce((a, t) => a + (isSamples(t) ? t.rgbk.byteLength + t.height_m.byteLength : 0), 0);

/** Whether tile `a` lies over part of the coarser tile `b`'s ground (one face). */
const over = (a: TileKey, b: TileKey) => a.level > b.level && a.x >> (a.level - b.level) === b.x && a.y >> (a.level - b.level) === b.y;

/** A tile's samples, coloured and stained, a row a step. */
function* samplesOf(t: SurfaceTile, ground: ReturnType<typeof groundStains>): Generator<void, SampledTile, void> {
  const n = t.samples;
  const rgbk = new Uint8Array(n * n * 4);
  const height_m = new Float32Array(n * n);
  let wet = false;
  let [low, high] = [Infinity, -Infinity];
  for (let k = 0; k < n * n; k++) {
    if (k % n === 0) yield;
    let c: readonly [number, number, number] = sampleColour(t, k, 1);
    if (ground.length && t.cover[k] === 0) {
      const one = new Uint8Array(c);
      stainTexel(one, 0, ground, dustOf(t, k), channelsOf(t, k), plantsLeave(t, k));
      c = [one[0]!, one[1]!, one[2]!];
    }
    // PQ7: each sample's edge kind (its cover, or bare ground of its material), for rough edges between kinds.
    const kind = t.cover[k]! !== 0 ? t.cover[k]! : BARE + t.material[k]!;
    rgbk.set([c[0], c[1], c[2], kind], k * 4);
    const h = (height_m[k] = topHeight(t, k));
    if (h < low) low = h;
    if (h > high) high = h;
    wet ||= wetKind(kind);
  }
  return { key: t.key, n, spacing_m: t.spacing_m, hash: t.hash, rgbk, height_m, range_m: [low, high], wet };
}

/** Whether finer tiles lie over the whole of a tile, so nothing of it shows. */
const hidden = (key: TileKey, all: readonly TileKey[]): boolean =>
  [0, 1, 2, 3].every((q) => {
    const part = { face: key.face, level: key.level + 1, x: key.x * 2 + (q & 1), y: key.y * 2 + (q >> 1) };
    const under = all.filter((x) => x.level > key.level && x.face === key.face);
    return under.some((x) => x.level === part.level && x.x === part.x && x.y === part.y) || (under.some((x) => x.level > part.level) && hidden(part, under));
  });

/** Whether any liquid sample of `t` shows, not all under finer tiles. */
function wetShows(t: TileSamples, all: readonly TileSamples[]): boolean {
  if (!t.wet) return false;
  const fine = all.filter((x) => over(x.key, t.key));
  const under = (k: number) =>
    fine.some(({ key }) => {
      const d = key.level - t.key.level;
      const part = (i: number, x: number, at: number) => Math.floor((i * (1 << d)) / t.n) === x - (at << d);
      return part(k % t.n, key.x, t.key.x) && part(Math.floor(k / t.n), key.y, t.key.y);
    });
  for (let k = 0; k < t.n * t.n; k++) if (wetKind(t.rgbk[k * 4 + 3]!) && !under(k)) return true;
  return false;
}

/** The edge noise's cell, radians, for a tile one sample across a whole face, and its seed's step from one kind to the next. */
export const EDGE_CELL = (Math.PI / 2) * 0.72;
export const EDGE_SEED = 101;

/** Lays texels of a face `n` across from one tile: which texels it covers, and one of them laid at `at`. */
function layer(t: TileSamples, n: number) {
  const { n: ts, rgbk, height_m: th } = t;
  const tk = (k: number) => rgbk[k * 4 + 3]!;
  const scale = n / (ts * (1 << t.key.level));
  const x0 = t.key.x * ts * scale;
  const y0 = t.key.y * ts * scale;
  // A coarse tile is spread over its texels bilinearly between sample centres, not in blocks, so a level-0 tile under
  // finer ones has no stair-stepped edges (MATCH1, 25 Nov: hard pixel edges on basin discs).
  const texel = (col: number, row: number, rgba: Uint8Array, height_m: Float32Array, at: number): void => {
    const y = Math.min(ts - 1, Math.max(0, (row + 0.5 - y0) / scale - 0.5));
    const j = Math.max(0, Math.min(ts - 2, Math.floor(y)));
    const fy = ts > 1 ? y - j : 0;
    const x = Math.min(ts - 1, Math.max(0, (col + 0.5 - x0) / scale - 0.5));
    const i = Math.max(0, Math.min(ts - 2, Math.floor(x)));
    const fx = ts > 1 ? x - i : 0;
    const i1 = Math.min(ts - 1, i + 1);
    const j1 = Math.min(ts - 1, j + 1);
    const a = j * ts + i;
    const b = j * ts + i1;
    const cc = j1 * ts + i;
    const d = j1 * ts + i1;
    const w00 = (1 - fx) * (1 - fy);
    const w10 = fx * (1 - fy);
    const w01 = (1 - fx) * fy;
    const w11 = fx * fy;
    if (tk(a) === tk(b) && tk(a) === tk(cc) && tk(a) === tk(d)) {
      for (let ch = 0; ch < 3; ch++) rgba[at * 4 + ch] = Math.round(rgbk[a * 4 + ch]! * w00 + rgbk[b * 4 + ch]! * w10 + rgbk[cc * 4 + ch]! * w01 + rgbk[d * 4 + ch]! * w11);
    } else {
      // Rough edges (natural outlines, ui-contract globe.ts): each kind's blended share plus the edge noise at
      // its roughness; the largest wins and the texel takes that kind's corners only, so an edge is a crisp
      // noise-shaped contour, not a blur, and a sample's centre always shows its own kind.
      const ks = [a, b, cc, d];
      const ws = [w00, w10, w01, w11];
      const wet = ks.some((k) => wetKind(tk(k)));
      const bare = ks.every((k) => tk(k) >= BARE);
      const rough = bare ? ROUGHNESS.ground : wet ? ROUGHNESS.coast : ROUGHNESS.ice;
      const dir = cubeDirection(t.key.face, -1 + (2 * (col + 0.5)) / n, -1 + (2 * (row + 0.5)) / n);
      const cell = (Math.PI / 2 / (ts * (1 << t.key.level))) * 0.72;
      let best = tk(a);
      let top = -Infinity;
      for (let q = 0; q < 4; q++) {
        const kind = tk(ks[q]!);
        if (ks.findIndex((k) => tk(k) === kind) !== q) continue;
        let share = 0;
        for (let r = 0; r < 4; r++) if (tk(ks[r]!) === kind) share += ws[r]!;
        const v = share + rough * Math.max(-1, Math.min(1, edgeNoise(dir, cell, EDGE_SEED * (kind + 1)) / EDGE_NOISE_SPAN));
        if (v > top) ((top = v), (best = kind));
      }
      let sw = 0;
      const sum = [0, 0, 0];
      for (let q = 0; q < 4; q++) {
        if (tk(ks[q]!) !== best) continue;
        const w = Math.max(ws[q]!, 1e-6);
        sw += w;
        for (let ch = 0; ch < 3; ch++) sum[ch] = sum[ch]! + rgbk[ks[q]! * 4 + ch]! * w;
      }
      for (let ch = 0; ch < 3; ch++) rgba[at * 4 + ch] = Math.round(sum[ch]! / sw);
    }
    height_m[at] = th[a]! * w00 + th[b]! * w10 + th[cc]! * w01 + th[d]! * w11;
    // Sea or not is the nearest sample's (a shore is not half wet).
    rgba[at * 4 + 3] = wetKind(tk((fy < 0.5 ? j : j1) * ts + (fx < 0.5 ? i : i1))) ? 255 : 0;
  };
  const [c0, r0, c1, r1] = [Math.round(x0), Math.round(y0), Math.round(x0 + ts * scale), Math.round(y0 + ts * scale)];
  return { covers: (col: number, row: number) => col >= c0 && col < c1 && row >= r0 && row < r1, texel };
}

/** A face from its tiles' samples: its picture is laid as it is read. Its own fields are plain, so it can be posted to another thread and made again there. */
export function faceFrom(f: Pick<FacePicture, "n" | "wet" | "level" | "samples">): FacePicture {
  const { n, wet, level } = f;
  const samples = f.samples!;
  let p: { rgba: Uint8Array; height_m: Float32Array; laid: Uint8Array; layers: ReturnType<typeof layer>[] } | null = null;
  let whole = false;
  const texel = (o: number) => {
    p ??= { rgba: new Uint8Array(n * n * 4), height_m: new Float32Array(n * n), laid: new Uint8Array(n * n), layers: samples.map((t) => layer(t, n)) };
    if (!p.laid[o]) {
      const col = o % n;
      const row = (o - col) / n;
      // The finest tile there: the last that covers it. Grey and dry where none does.
      let k = p.layers.length - 1;
      while (k >= 0 && !p.layers[k]!.covers(col, row)) k--;
      if (k >= 0) p.layers[k]!.texel(col, row, p.rgba, p.height_m, o);
      else p.rgba.fill(128, o * 4, o * 4 + 3);
      p.laid[o] = 1;
    }
    return p;
  };
  const read = () => {
    if (!whole) for (let o = 0; o < n * n; o++) texel(o);
    whole = true;
    return p!;
  };
  return Object.defineProperties({ n, wet, level, samples } as FacePicture, { rgba: { get: () => read().rgba }, height_m: { get: () => read().height_m }, texel: { value: texel } });
}

/** `composeFaces` a row of samples a step, so a page can take in a world's finer ground between its frames. */
export function* composeFacesSteps(tiles: readonly AnyTile[], stains: readonly StainHue[] = [], reuse?: Reuse): Generator<void, Composite, void> {
  const ground = groundStains(stains);
  const byFace: AnyTile[][] = [[], [], [], [], [], []];
  const across = (t: AnyTile) => (isRaw(t) ? t.samples : t.n);
  for (const t of tiles) if (t && t.key.face >= 0 && t.key.face < 6) byFace[t.key.face]!.push(t);
  const sig: string[] = [];
  let radius_m = 0;
  for (const t of tiles) if (t && t.spacing_m > 0 && !radius_m) radius_m = (t.spacing_m * across(t) * (1 << t.key.level)) / (Math.PI / 2);
  const faces: (FacePicture | null)[] = [];
  const laid: (SampledTile | LaidTile)[] = [];
  for (const [face, list] of byFace.entries()) {
    if (!list.length) {
      faces.push(null);
      continue;
    }
    list.sort((a, b) => a.key.level - b.key.level || a.key.y - b.key.y || a.key.x - b.key.x);
    const s = across(list[0]!);
    let level = 0;
    for (const t of list) if (across(t) * (1 << t.key.level) <= COMPOSE_MAX) level = Math.max(level, t.key.level);
    for (const t of list) if (t.key.level <= level) sig.push(`${t.key.face}/${t.key.level}/${t.key.x}/${t.key.y}:${t.hash}`);
    // PQ0, OB8: a face keeps its picture where no new tile touches it, and takes only the new tiles where one does (and
    // the finer ones lying on them). Laying a face of 1024 by 1024 texels again from all its tiles, for every four
    // that came, held the page for up to a second, some twenty times as a world came into view. The GPU lays them now
    // (DL12); here each new tile's samples are coloured once and kept with its face.
    const kept = reuse?.faces[face]?.level === level ? reuse.faces[face]! : null;
    if (kept && !list.some((t) => t.key.level <= level && reuse!.added.has(t))) {
      faces.push(kept);
      for (const t of list) laid.push(isRaw(t) ? { key: t.key, n: t.samples, spacing_m: t.spacing_m, hash: t.hash } : t);
      continue;
    }
    const samples: TileSamples[] = [];
    const keys = list.map((t) => t.key).filter((k) => k.level <= level);
    for (const t of list) {
      const shows = t.key.level <= level && !hidden(t.key, keys);
      // A level-0 tile is sampled even where it is hidden: a face that gives its finer ground up goes back to it.
      const laidNow = isSamples(t) ? t : isRaw(t) && (shows || t.key.level === 0) ? yield* samplesOf(t, ground) : isRaw(t) ? { key: t.key, n: t.samples, spacing_m: t.spacing_m, hash: t.hash } : t;
      laid.push(shows || t.key.level === 0 ? laidNow : { key: laidNow.key, n: laidNow.n, spacing_m: laidNow.spacing_m, hash: laidNow.hash });
      if (shows && isSamples(laidNow)) samples.push(laidNow);
    }
    faces.push(faceFrom({ n: s * (1 << level), wet: samples.some((t) => wetShows(t, samples)), level, samples }));
  }
  return { faces, signature: sig.join("|"), radius_m, tiles: laid, ...(ground.length ? { stains } : {}) };
}

/**
 * Finer tiles laid over a composed surface (VP3 part 2): the same faces recomposed with them, deepest first; tiles
 * already in it are not doubled. A surface with no composed faces (a giant's cloud decks, or ground with clouds
 * painted over it) is returned as it is, since its picture is not the ground's alone.
 */
export function withFiner<T extends { faces?: Composite }>(tex: T, fine: readonly AnyTile[]): T {
  return drain(withFinerSteps(tex, fine));
}

/** `withFiner` a row a step. */
export function* withFinerSteps<T extends { faces?: Composite }>(tex: T, fine: readonly AnyTile[]): Generator<void, T, void> {
  if (!tex.faces || !fine.length) return tex;
  const k = (t: AnyTile) => `${t.key.face}/${t.key.level}/${t.key.x}/${t.key.y}`;
  const have = new Set(tex.faces.tiles.map(k));
  const more = fine.filter((t) => !have.has(k(t)));
  if (!more.length) return tex;
  return { ...tex, faces: yield* composeFacesSteps([...tex.faces.tiles, ...more], tex.faces.stains, { faces: tex.faces.faces, added: new Set(more) }) };
}

/** The four texels round cube coordinates (u, v) of a face `n` across, and how far between them, held at its last samples past them (`facesAt` carries on to the next face). */
function corners(n: number, u: number, v: number): { o: [number, number, number, number]; fx: number; fy: number } {
  const x = Math.min(n - 1, Math.max(0, ((u + 1) / 2) * n - 0.5));
  const y = Math.min(n - 1, Math.max(0, ((v + 1) / 2) * n - 0.5));
  const i = Math.floor(x);
  const j = Math.floor(y);
  const i1 = Math.min(n - 1, i + 1);
  const j1 = Math.min(n - 1, j + 1);
  return { o: [j * n + i, j * n + i1, j1 * n + i, j1 * n + i1], fx: x - i, fy: y - j };
}

/** The composed surface at a direction: sRGB colour 0..255 and height in metres, or null where no tile was read. */
export function sampleFaces(c: Composite, d: readonly number[]): { rgb: V3; height_m: number } | null {
  const at = facesAt(d, (face) => c.faces[face]?.n ?? 0);
  if (!at) return null;
  const sum = [0, 0, 0, 0];
  for (const p of at) {
    const f = c.faces[p.face]!;
    const { o, fx, fy } = corners(f.n, p.u, p.v);
    // Only the texels round it are laid, not the whole face.
    const [a, b, a1, b1] = o.map((q) => f.texel?.(q) ?? f) as [FacePicture, FacePicture, FacePicture, FacePicture];
    const mix = (read: (t: Pick<FacePicture, "rgba" | "height_m">, q: number) => number) => p.w * ((read(a, o[0]) * (1 - fx) + read(b, o[1]) * fx) * (1 - fy) + (read(a1, o[2]) * (1 - fx) + read(b1, o[3]) * fx) * fy);
    for (let ch = 0; ch < 3; ch++) sum[ch]! += mix((t, q) => t.rgba[q * 4 + ch]!);
    sum[3]! += mix((t, q) => t.height_m[q]!);
  }
  return { rgb: [sum[0]!, sum[1]!, sum[2]!], height_m: sum[3]! };
}

/**
 * The composed surface laid flat, equirectangular, in True's texture order (true-look.ts `equirect`: row 0 at the south
 * pole, longitude 0 at the left edge): the very ground the GPU wears, finer tiles and all, for a flat map. Where no
 * tile was read it stays mid grey, shown, not invented.
 */
export function facesEquirect(c: Composite, width: number, height: number): { width: number; height: number; data: Uint8Array; mean: [number, number, number] } {
  const data = new Uint8Array(width * height * 4);
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let j = 0; j < height; j++) {
    const theta = Math.PI * (1 - (j + 0.5) / height);
    const sn = Math.sin(theta);
    const z = Math.cos(theta);
    for (let i = 0; i < width; i++) {
      const u = (i + 0.5) / width;
      const at = sampleFaces(c, [-Math.cos(2 * Math.PI * u) * sn, -Math.sin(2 * Math.PI * u) * sn, z]);
      const o = (j * width + i) * 4;
      const [c0, c1, c2] = at ? at.rgb.map((v) => Math.max(0, Math.min(255, Math.round(v)))) : [128, 128, 128];
      data[o] = c0!;
      data[o + 1] = c1!;
      data[o + 2] = c2!;
      data[o + 3] = 255;
      if (at) (r += c0!, g += c1!, b += c2!, n++);
    }
  }
  return { width, height, data, mean: n ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : [128, 128, 128] };
}

/**
 * The surface normal at a direction from the composed heights at true scale: the radial direction tilted against
 * the slope measured between points `step` radians either side (east and north along the surface), on a body of
 * radius `radius_m`. `exaggeration` 1 is the world as it is; any other value is a look and must be said so.
 */
export function reliefNormal(c: Composite, d: readonly number[], radius_m: number, step: number, exaggeration = 1): V3 {
  const r: V3 = [d[0]!, d[1]!, d[2]!];
  // Two tangents: east (round the pole, z) and north; near a pole east is taken round x instead.
  let e: V3 = [-r[1], r[0], 0];
  if (Math.hypot(e[0], e[1]) < 1e-6) e = [0, -r[2], r[1]];
  const el = Math.hypot(e[0], e[1], e[2]);
  e = [e[0] / el, e[1] / el, e[2] / el];
  const nth: V3 = [r[1] * e[2] - r[2] * e[1], r[2] * e[0] - r[0] * e[2], r[0] * e[1] - r[1] * e[0]];
  const at = (a: number, b: number) => {
    const p: V3 = [r[0] + e[0] * a + nth[0] * b, r[1] + e[1] * a + nth[1] * b, r[2] + e[2] * a + nth[2] * b];
    return sampleFaces(c, p)?.height_m ?? 0;
  };
  const span = 2 * step * radius_m;
  const ge = ((at(step, 0) - at(-step, 0)) / span) * exaggeration;
  const gn = ((at(0, step) - at(0, -step)) / span) * exaggeration;
  const n: V3 = [r[0] - ge * e[0] - gn * nth[0], r[1] - ge * e[1] - gn * nth[1], r[2] - ge * e[2] - gn * nth[2]];
  const l = Math.hypot(n[0], n[1], n[2]);
  return [n[0] / l, n[1] / l, n[2] / l];
}

/** The angle one texel of a face `n` texels across spans at the face's middle, radians (the normal's step). */
export const texelAngle = (n: number) => (Math.PI / 2) / n;

/** Bytes a baked cube takes on the GPU: colour and normal, four bytes a texel each, six faces, plus a third for mips. */
export const cubeBytes = (n: number) => Math.round(6 * n * n * 8 * (4 / 3));

/** How much the bakes of one view may hold on the GPU (an LRU evicts beyond it, but never one the frame draws): 48 MB on basic; above, one world at its largest (403 MB) and a few small ones beside it, or two views that take turns would each throw out the other's. */
export const BAKE_BUDGET: Readonly<Record<Tier | "gpu-ultra", number>> = { text: 0, canvas: 0, "gpu-basic": 48e6, "gpu-high": 448e6, "gpu-ultra": 448e6, still: 448e6 };

/** The largest face whose bake fits in `bytes` (colour and normal, as `Baked.bytes` counts it). */
export function faceWithin(bytes: number): number {
  let n = FACE_CAP.still;
  while (n > FACE_MIN && cubeBytes(n) * 1.5 > bytes) n /= 2;
  return n;
}

/** The HUD's words for the face drawn: the finest ground read, in the body's own units. */
export function faceWords(c: Composite, radius_m: number): string {
  let best = Infinity;
  for (const f of c.faces) if (f) best = Math.min(best, (radius_m * (Math.PI / 2)) / f.n);
  if (!Number.isFinite(best)) return "";
  return `Ground read to ${say(best, "length").text}.`;
}

// ------------------------------------------------------------------ the deep patch under a close camera (VP3 part 4)

/** At most this many deep tiles round the point under the camera (3 × 3: about 2 s of kernel time). */
export const PATCH_TILES = 9;
/** A sample to every this many screen pixels at the point under the camera (bilinear between them). */
export const PATCH_PX_PER_SAMPLE = 2;

/** What the camera looks down on (the renderer's close-up GroundView): the body-frame direction and metres a pixel. */
export interface GroundAsk {
  toward: readonly number[];
  m_per_px: number;
}

/**
 * The level the ground under the camera needs: the coarsest whose sample spacing is at or below a sample every
 * PATCH_PX_PER_SAMPLE pixels, from level 0's spacing (a quarter of the way round over `samples`), never past
 * `floor_level` (the kernel's fact floor: below it the detail ladder draws, not the tiles). 0 when the globe's own
 * faces are already fine enough.
 */
export function patchLevel(m_per_px: number, radius_m: number, samples = TILE_SAMPLES, floor_level = 30): number {
  if (!(m_per_px > 0) || !(radius_m > 0)) return 0;
  const spacing0 = (radius_m * (Math.PI / 2)) / samples;
  const want = m_per_px * PATCH_PX_PER_SAMPLE;
  let l = 0;
  while (l < floor_level && spacing0 / 2 ** l > want) l++;
  return l;
}

/**
 * The tiles at `level` nearest a direction, nearest first: found by looking round the point (so a patch that runs
 * over a cube edge takes the neighbour face's tiles), never by walking a whole level.
 */
export function tilesNear(toward: readonly number[], level: number, max = PATCH_TILES): TileKey[] {
  const { t, e, n: nn } = frameAt(toward);
  // One tile's angular span at this level.
  const span = Math.PI / 2 / (1 << level);
  const found = new Map<string, { k: TileKey; d: number }>();
  const N = 6;
  for (let j = -N; j <= N; j++) {
    for (let i = -N; i <= N; i++) {
      const s = ((1.6 * span) / N);
      const d = norm([t[0] + i * s * e[0] + j * s * nn[0], t[1] + i * s * e[1] + j * s * nn[1], t[2] + i * s * e[2] + j * s * nn[2]]);
      const f = directionFace(d);
      const n = 1 << level;
      const x = Math.min(n - 1, Math.max(0, Math.floor(((f.u + 1) / 2) * n)));
      const y = Math.min(n - 1, Math.max(0, Math.floor(((f.v + 1) / 2) * n)));
      const id = `${f.face}/${x}/${y}`;
      if (found.has(id)) continue;
      const c = faceDirection(f.face, -1 + (2 * (x + 0.5)) / n, -1 + (2 * (y + 0.5)) / n);
      found.set(id, { k: { face: f.face, level, x, y }, d: c[0] * t[0] + c[1] * t[1] + c[2] * t[2] });
    }
  }
  return [...found.values()]
    .sort((p, q) => q.d - p.d || p.k.face - q.k.face || p.k.y - q.k.y || p.k.x - q.k.x)
    .slice(0, Math.max(0, max))
    .map((o) => o.k);
}

/** The deep patch to read for what the camera looks down on: its level and tiles, or none when level 2 will do. */
export function patchFor(g: GroundAsk, radius_m: number, samples = TILE_SAMPLES, floor_level = 30): { level: number; keys: TileKey[] } {
  const level = patchLevel(g.m_per_px, radius_m, samples, floor_level);
  return level <= 2 ? { level, keys: [] } : { level, keys: tilesNear(g.toward, level) };
}

/** A frame on the sphere at a direction: the point, a sideways direction and a third at right angles to both. */
export function frameAt(toward: readonly number[]): { t: V3; e: V3; n: V3 } {
  const t = norm([toward[0]!, toward[1]!, toward[2]!]);
  const a: V3 = Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e = norm([a[1] * t[2] - a[2] * t[1], a[2] * t[0] - a[0] * t[2], a[0] * t[1] - a[1] * t[0]]);
  const n: V3 = [t[1] * e[2] - t[2] * e[1], t[2] * e[0] - t[0] * e[2], t[0] * e[1] - t[1] * e[0]];
  return { t, e, n };
}

/** Texels along the deep patch's edge. */
export const PATCH_N = 512;

/**
 * The deep patch as a picture (VP3 part 4): a square on the sphere about `centre`, laid out gnomonically (texel (i, j)
 * looks along centre + a·east + b·north with a, b from -half to +half, row 0 at b = -half), read from tiles of one
 * level. `rgba` is the sRGB colour with alpha 255 where a tile was read and 0 where none was; `normal` is the relief
 * normal in the body's frame, xyz a texel (seas flat), from the true slopes between neighbouring texels; kept in
 * floats because a byte a component would band gentle slopes (its steps are about half a degree).
 */
export interface PatchPicture {
  n: number;
  rgba: Uint8Array;
  normal: Float32Array;
  centre: V3;
  east: V3;
  north: V3;
  half: number;
  level: number;
  signature: string;
  /** OB2: `normal` as the GPU keeps it (half floats, four a texel), made beside the picture a few rows a frame; absent, made as it is laid. */
  normal16?: Uint16Array;
}

/** The direction a patch texel looks along (a, b in the gnomonic plane, -half to +half). */
export function patchDirection(p: Pick<PatchPicture, "centre" | "east" | "north">, a: number, b: number): V3 {
  return norm([p.centre[0] + a * p.east[0] + b * p.north[0], p.centre[1] + a * p.east[1] + b * p.north[1], p.centre[2] + a * p.east[2] + b * p.north[2]]);
}

/** A reader of one level's tiles at any direction: bilinear across tile edges on a face, null where a tile is missing. */
function levelReader(tiles: readonly SurfaceTile[], level: number) {
  const n = 1 << level;
  const byKey = new Map<number, SurfaceTile>();
  let S = 0;
  for (const t of tiles) if (t.key.level === level) (byKey.set((t.key.face * n + t.key.y) * n + t.key.x, t), (S = t.samples));
  // Each tile's samples unpacked once, on first touch: r, g, b, height (`topHeight`: seas 0), wet.
  const unpacked = new Map<number, Float32Array>();
  const unpack = (id: number, t: SurfaceTile) => {
    const a = new Float32Array(S * S * 5);
    for (let k = 0; k < S * S; k++) {
      const c = sampleColour(t, k, 1);
      const cov = COVERS[t.cover[k]!] ?? "none";
      const wet = cov !== "none" && cov !== "ice";
      a.set([c[0], c[1], c[2], topHeight(t, k), wet ? 1 : 0], k * 5);
    }
    unpacked.set(id, a);
    return a;
  };
  const N = n * S;
  const sample = (face: number, gx: number, gy: number): number => {
    const ix = Math.min(N - 1, Math.max(0, gx));
    const iy = Math.min(N - 1, Math.max(0, gy));
    const id = (face * n + Math.floor(iy / S)) * n + Math.floor(ix / S);
    let a = unpacked.get(id);
    if (!a) {
      const t = byKey.get(id);
      if (!t) return -1;
      a = unpack(id, t);
    }
    cur = a;
    return ((iy % S) * S + (ix % S)) * 5;
  };
  let cur: Float32Array = new Float32Array(0);
  const readFace = (f: { face: number; u: number; v: number }) => {
    const gx = ((f.u + 1) / 2) * n * S - 0.5;
    const gy = ((f.v + 1) / 2) * n * S - 0.5;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = gx - x0;
    const fy = gy - y0;
    const o00 = sample(f.face, x0, y0);
    const a00 = cur;
    const o10 = sample(f.face, x0 + 1, y0);
    const a10 = cur;
    const o01 = sample(f.face, x0, y0 + 1);
    const a01 = cur;
    const o11 = sample(f.face, x0 + 1, y0 + 1);
    const a11 = cur;
    if (o00 < 0 || o10 < 0 || o01 < 0 || o11 < 0) return null;
    const mix = (k: number) => (a00[o00 + k]! * (1 - fx) + a10[o10 + k]! * fx) * (1 - fy) + (a01[o01 + k]! * (1 - fx) + a11[o11 + k]! * fx) * fy;
    return { rgb: [mix(0), mix(1), mix(2)] as V3, h: mix(3), wet: a00[o00 + 4]! + a10[o10 + 4]! + a01[o01 + 4]! + a11[o11 + 4]! === 4 };
  };
  return (d: readonly number[]) => {
    if (!S) return null;
    const at = facesAt(d, () => N);
    const own = at && readFace(at[0]!);
    if (!own || at.length === 1) return own;
    // Over the edge. Where the next face was not read there, this one ends half a sample short, as it does beside a
    // tile not read: held level to the edge instead, its last strip lay flat and showed as a line.
    const o = { rgb: [0, 0, 0] as V3, h: 0, wet: true };
    for (const f of at) {
      const r = f === at[0] ? own : readFace(f);
      if (!r) return null;
      for (let k = 0; k < 3; k++) o.rgb[k]! += r.rgb[k]! * f.w;
      o.h += r.h * f.w;
      o.wet &&= r.wet;
    }
    return o;
  };
}

/**
 * The deep patch from its tiles (all one level, the deepest given is used), about `centre`, `n` texels a side. It
 * spans the tiles read round the centre (a tile and a half each way at that level); texels no tile covers keep
 * alpha 0, so the globe's own faces show there. Null with no tiles.
 */
export function composePatch(tiles: readonly SurfaceTile[], centre: readonly number[], radius_m: number, n = PATCH_N, halfSpan?: number, axes?: { east: V3; north: V3 }): PatchPicture | null {
  const steps = composePatchSteps(tiles, centre, radius_m, n, halfSpan, axes);
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

/**
 * composePatch in steps (DN1): the same picture, laid a few rows at a time, so a caller can spread it over frames
 * and never hold the page (one 256 square costs tens of milliseconds on the processor). Yields after every row of
 * colour and every row of normals; returns the picture. `halfSpan` is the half-width in tiles of that level (1.5 by
 * default, the deep patch's), measured in the gnomonic plane about `centre`. `axes` turns the square to lie along a
 * face's own grid (the stack's levels, so a square of tiles covers it); by default frameAt's.
 */
export function* composePatchSteps(tiles: readonly SurfaceTile[], centre: readonly number[], radius_m: number, n = PATCH_N, halfSpan = 1.5, axes?: { east: V3; north: V3 }): Generator<void, PatchPicture | null, void> {
  if (!tiles.length) return null;
  const level = Math.max(...tiles.map((t) => t.key.level));
  const read = levelReader(tiles, level);
  const fr = frameAt(centre);
  const t = fr.t;
  const e = axes?.east ?? fr.e;
  const nn = axes?.north ?? fr.n;
  const half = Math.tan((halfSpan * Math.PI) / 2 / (1 << level));
  const frame = { centre: t, east: e, north: nn };
  const step = (2 * half) / n;
  // Heights on a grid one texel wider each way, for the slopes at the patch's edge.
  const W = n + 2;
  const hs = new Float64Array(W * W).fill(NaN);
  const rgba = new Uint8Array(n * n * 4);
  const normal = new Float32Array(n * n * 3);
  const wetAt = new Uint8Array(n * n);
  const dirs = new Float64Array(W * W * 3);
  for (let j = -1; j <= n; j++) {
    for (let i = -1; i <= n; i++) {
      const d = patchDirection(frame, -half + (i + 0.5) * step, -half + (j + 0.5) * step);
      dirs.set(d, ((j + 1) * W + (i + 1)) * 3);
      const r = read(d);
      if (!r) continue;
      hs[(j + 1) * W + (i + 1)] = r.h;
      if (i < 0 || j < 0 || i >= n || j >= n) continue;
      const o = (j * n + i) * 4;
      rgba[o] = Math.round(r.rgb[0]);
      rgba[o + 1] = Math.round(r.rgb[1]);
      rgba[o + 2] = Math.round(r.rgb[2]);
      rgba[o + 3] = 255;
      wetAt[j * n + i] = r.wet ? 1 : 0;
    }
    yield;
  }
  for (let j = 0; j < n; j++) {
    if (j > 0) yield;
    for (let i = 0; i < n; i++) {
      const o = (j * n + i) * 4;
      const at = (di: number, dj: number) => ((j + 1 + dj) * W + (i + 1 + di)) * 3;
      const c = at(0, 0);
      let o0 = dirs[c]!;
      let o1 = dirs[c + 1]!;
      let o2 = dirs[c + 2]!;
      const h = (di: number, dj: number) => hs[(j + 1 + dj) * W + (i + 1 + di)]!;
      if (rgba[o + 3] && !wetAt[j * n + i]) {
        const pa = at(1, 0);
        const ma = at(-1, 0);
        const pb = at(0, 1);
        const mb = at(0, -1);
        const ta0 = dirs[pa]! - dirs[ma]!;
        const ta1 = dirs[pa + 1]! - dirs[ma + 1]!;
        const ta2 = dirs[pa + 2]! - dirs[ma + 2]!;
        const tb0 = dirs[pb]! - dirs[mb]!;
        const tb1 = dirs[pb + 1]! - dirs[mb + 1]!;
        const tb2 = dirs[pb + 2]! - dirs[mb + 2]!;
        const la = Math.hypot(ta0, ta1, ta2);
        const lb = Math.hypot(tb0, tb1, tb2);
        // One-sided at the edge of what was read.
        const ga = slope(h(1, 0), h(0, 0), h(-1, 0), la * radius_m) / la;
        const gb = slope(h(0, 1), h(0, 0), h(0, -1), lb * radius_m) / lb;
        o0 -= ta0 * ga + tb0 * gb;
        o1 -= ta1 * ga + tb1 * gb;
        o2 -= ta2 * ga + tb2 * gb;
        const l = Math.hypot(o0, o1, o2);
        o0 /= l;
        o1 /= l;
        o2 /= l;
      }
      const out: V3 = [o0, o1, o2];
      const q = (j * n + i) * 3;
      normal[q] = out[0];
      normal[q + 1] = out[1];
      normal[q + 2] = out[2];
    }
  }
  const signature = tiles.filter((x) => x.key.level === level).map((x) => `${x.key.face}/${x.key.x}/${x.key.y}:${x.hash}`).sort().join("|") + `@${t.map((x) => Math.round(x * 1e6)).join(",")}`;
  return { n, rgba, normal, ...frame, half, level, signature };
}

/** Slope across a texel either side (a span `l` metres), one-sided where a neighbour was not read. */
function slope(p: number, c: number, m: number, l: number): number {
  if (Number.isFinite(p) && Number.isFinite(m)) return (p - m) / l;
  if (Number.isFinite(p)) return (2 * (p - c)) / l;
  if (Number.isFinite(m)) return (2 * (c - m)) / l;
  return 0;
}

/** The processor twin of the GPU's patch read: the texel a direction falls on (nearest), or null outside it. */
export function samplePatch(p: PatchPicture, d: readonly number[]): { rgba: [number, number, number, number]; normal: V3 } | null {
  const k = p.centre[0] * d[0]! + p.centre[1] * d[1]! + p.centre[2] * d[2]!;
  if (k <= 0) return null;
  const a = (p.east[0] * d[0]! + p.east[1] * d[1]! + p.east[2] * d[2]!) / k;
  const b = (p.north[0] * d[0]! + p.north[1] * d[1]! + p.north[2] * d[2]!) / k;
  const i = Math.floor(((a / p.half + 1) / 2) * p.n);
  const j = Math.floor(((b / p.half + 1) / 2) * p.n);
  if (i < 0 || j < 0 || i >= p.n || j >= p.n) return null;
  const o = (j * p.n + i) * 4;
  const q = (j * p.n + i) * 3;
  return { rgba: [p.rgba[o]!, p.rgba[o + 1]!, p.rgba[o + 2]!, p.rgba[o + 3]!], normal: [p.normal[q]!, p.normal[q + 1]!, p.normal[q + 2]!] };
}

function norm(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
