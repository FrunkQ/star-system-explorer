// A world's tiles laid into one atlas of its six face pictures on the GPU (DL12): the same sums as texture-ladder.ts
// `layer`, which is its processor twin (tests/ui/ladder-gpu.e2e.mjs holds the two together). Each tile is a square of the
// atlas, drawn coarse first, so finer ground lies over coarser. The tiles' samples are coloured and stained on the
// processor; what is done here is spreading them over the texels, with rough edges between kinds of ground. One shader
// source for WebGPU and WebGL2. Presentation only: the atlas is drawn from by the bake (texture-ladder-gpu.ts) and let go.
import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, FloatType, InterpolationSamplingMode, InterpolationSamplingType, Mesh, NearestFilter, NoBlending, NoColorSpace, OrthographicCamera, RedFormat, RenderTarget, RGBAFormat, Scene, UnsignedByteType, Vector3 } from "three";
import { MeshBasicNodeMaterial, type WebGPURenderer } from "three/webgpu";
import { attribute, clamp, float, floor, Fn, If, int, ivec2, max, min, normalize, round, screenCoordinate, select, tan, textureLoad, texture, uint, uniform, uniformArray, varying, vec3, vec4 } from "three/tsl";
import { smooth5 } from "./gpu-curves.ts";
import { cubeDirection, ROUGHNESS, SURFACE_COVERS as COVERS } from "../../ui-contract/src/index.ts";
import { BARE, EDGE_CELL, EDGE_NOISE_SPAN, EDGE_SEED, type Composite, type FacePicture, type TileSamples } from "./texture-ladder.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The sheet of samples is this wide; tiles lie in it one after another. */
const SHEET = 4096;
/** A height is kept as this many steps between the lowest and the highest, in three bytes: a millimetre on a world like Earth. */
const STEPS = 2 ** 24 - 1;

export interface Atlas {
  /** sRGB colour, and 1 where the ground is liquid. */
  colour: RenderTarget;
  /** Heights, coded (`heightOf`). */
  height: RenderTarget;
  /** A cell's edge in texels: the cells are 3 × 2, each face at its own fineness in its cell's corner. */
  m: number;
  /** Each face's edge in texels; 0 where it has no picture. */
  sizes: number[];
  /** The lowest height and the span to the highest, metres. */
  low: number;
  span: number;
  dispose(): void;
}
/** A height from a texel of `Atlas.height`. */
export const heightOf = (c: N, low: N, span: N): N => {
  const b: N = round(c.xyz.mul(255));
  return b.x.mul(65536).add(b.y.mul(256)).add(b.z).div(STEPS).mul(span).add(low);
};

/** What a face is laid from, coarse first. One with no tile of its whole square is grey and dry beneath; one made elsewhere is its own picture. */
function tilesOf(f: FacePicture, face: number): readonly TileSamples[] {
  const key = { face, level: 0, x: 0, y: 0 };
  if (!f.samples) {
    const rgbk = f.rgba.slice();
    for (let o = 3; o < rgbk.length; o += 4) rgbk[o] = rgbk[o] ? COVERS.indexOf("water") : BARE;
    let [low, high] = [Infinity, -Infinity];
    for (const h of f.height_m) ((low = Math.min(low, h)), (high = Math.max(high, h)));
    return [{ key, n: f.n, rgbk, height_m: f.height_m, range_m: [low, high], wet: f.wet }];
  }
  if (f.samples[0]?.key.level === 0) return f.samples;
  return [{ key, n: 1, rgbk: new Uint8Array([128, 128, 128, BARE]), height_m: new Float32Array(1), range_m: [0, 0], wet: false }, ...f.samples];
}

const same = (a: N, b: N): N => a.equal(b);
const one = (b: N): N => select(b, float(1), float(0));
/** ui-contract globe.ts `lattice`. */
const lattice = (p: N, seed: N): N => {
  const u = (v: N): N => uint(int(v));
  const a = u(p.x).mul(uint(0x27d4eb2d)).bitXor(u(p.y).mul(uint(0x165667b1))).bitXor(u(p.z).mul(uint(0x1b873593))).bitXor(u(seed).mul(uint(0x9e3779b1))).toVar();
  a.assign(a.bitXor(a.shiftRight(uint(15))).mul(uint(0x85ebca6b)));
  a.assign(a.bitXor(a.shiftRight(uint(13))).mul(uint(0xc2b2ae35)));
  return float(a.bitXor(a.shiftRight(uint(16)))).div(4294967295).mul(2).sub(1);
};
/** ui-contract globe.ts `edgeNoise`. One shader function called for each kind: written out in place four times over it made a shader of 100,000 characters. */
const edgeNoise = Fn(([d, cell, seed]: [N, N, N]): N => {
  const l = (a: N, b: N, t: N): N => a.add(b.sub(a).mul(t));
  const sum = float(0).toVar();
  for (let o = 0; o < 4; o++) {
    const p: N = d.mul(float(2 ** o / 2).div(cell)).toVar();
    const i: N = floor(p).toVar();
    const e: N = smooth5(p.sub(i)).toVar();
    const c = (x: number, y: number, z: number): N => lattice(i.add(vec3(x, y, z)), seed.add(o * 1013));
    const side = (z: number): N => l(l(c(0, 0, z), c(1, 0, z), e.x), l(c(0, 1, z), c(1, 1, z), e.x), e.y);
    sum.addAssign(l(side(0), side(1), e.z).mul(0.5 ** (o + 1)));
  }
  return sum.div(0.9375);
}).setLayout({ name: "layEdgeNoise", type: "float", inputs: [{ name: "d", type: "vec3" }, { name: "cell", type: "float" }, { name: "seed", type: "float" }] });

function program() {
  const blank = () => texture(sheet(new Uint8Array(4), 1));
  const tex = { rgbk: blank(), height: texture(sheet(new Float32Array(1), 1)) };
  const low = uniform(0) as N;
  const span = uniform(1) as N;
  const m = uniform(1) as N;
  const still = (name: string, type: string): N => varying(attribute(name, type) as N).setInterpolation(InterpolationSamplingType.FLAT, InterpolationSamplingMode.EITHER);
  // Where in its face the tile starts and how many texels a sample covers; its first sample's place in the sheet, its
  // samples along an edge, its face and the face's edge in texels.
  const at = still("tileAt", "vec3");
  const from = still("tileFrom", "vec4");
  const [start, ts, face, n]: N[] = [from.x, from.y, from.z, from.w];
  const scale = at.z;
  const place = () => {
    const texel = floor(screenCoordinate.xy).sub(vec3(face.mod(3), floor(face.div(3)), 0).xy.mul(m)).toVar();
    const p = clamp(texel.add(0.5).sub(at.xy).div(scale).sub(0.5), 0, ts.sub(1)).toVar();
    const i = clamp(floor(p), 0, max(ts.sub(2), 0)).toVar();
    const f = p.sub(i).toVar();
    const j = min(i.add(1), ts.sub(1)).toVar();
    const load = (t: N, x: N, y: N): N => {
      const k = int(start).add(int(y).mul(int(ts))).add(int(x));
      return textureLoad(t, ivec2(k.mod(int(SHEET)), k.div(int(SHEET))));
    };
    const four = (t: N): N[] => [load(t, i.x, i.y), load(t, j.x, i.y), load(t, i.x, j.y), load(t, j.x, j.y)].map((x) => x.toVar());
    const g = float(1).sub(f).toVar();
    return { texel, f, four, w: [g.x.mul(g.y), f.x.mul(g.y), g.x.mul(f.y), f.x.mul(f.y)].map((x: N) => x.toVar()) as N[] };
  };
  const [right, up, out] = [uniformArray([], "vec3"), uniformArray([], "vec3"), uniformArray([], "vec3")] as [N, N, N];
  // Each face's normal, right and up, from the directions at its middle and its edges.
  const v = (face_: number, a: number, b: number) => new Vector3(...cubeDirection(face_, a, b));
  for (let q = 0; q < 6; q++) {
    out.array.push(v(q, 0, 0));
    right.array.push(v(q, 1, 0).sub(v(q, -1, 0)).normalize().round());
    up.array.push(v(q, 0, 1).sub(v(q, 0, -1)).normalize().round());
  }

  const material = (node: N) => {
    const mat = new MeshBasicNodeMaterial();
    mat.blending = NoBlending;
    mat.depthTest = mat.depthWrite = mat.toneMapped = false;
    mat.vertexNode = vec4((attribute("position", "vec3") as N).xy, 0, 1);
    mat.fragmentNode = node;
    return mat;
  };
  const colour = material(
    Fn(() => {
      const { texel, f, four, w } = place();
      const c = four(tex.rgbk).map((x): N => round(x.mul(255)).toVar()) as [N, N, N, N];
      const k = c.map((x) => x.w) as [N, N, N, N];
      const wetKind = (x: N): N => x.greaterThan(0).and(x.lessThan(BARE)).and(x.notEqual(COVERS.indexOf("ice")));
      const sum = c[0].xyz.mul(w[0]).add(c[1].xyz.mul(w[1])).add(c[2].xyz.mul(w[2])).add(c[3].xyz.mul(w[3])).toVar();
      If(same(k[0], k[1]).and(same(k[0], k[2])).and(same(k[0], k[3])).not(), () => {
        const every = (of: (x: N) => N): N => of(k[0]).and(of(k[1])).and(of(k[2])).and(of(k[3]));
        const rough = select(every((x) => x.greaterThanEqual(BARE)), float(ROUGHNESS.ground), select(every((x) => wetKind(x).not()), float(ROUGHNESS.ice), float(ROUGHNESS.coast))).toVar();
        const uv = tan(texel.add(0.5).mul(2).div(n).sub(1).mul(Math.PI / 4)).toVar();
        const dir = normalize(out.element(int(face)).add(right.element(int(face)).mul(uv.x)).add(up.element(int(face)).mul(uv.y))).toVar();
        const cell = scale.div(n).mul(EDGE_CELL).toVar();
        const best = k[0].toVar();
        const top = float(-1e9).toVar();
        for (let q = 0; q < 4; q++) {
          const share = k.reduce((s: N, x, r) => s.add(one(same(x, k[q])).mul(w[r])), float(0));
          const first = k.slice(0, q).reduce((s: N, x) => s.and(same(x, k[q]).not()), top.lessThan(1e9));
          If(first, () => {
            const value = share.add(rough.mul(clamp(edgeNoise(dir, cell, k[q].add(1).mul(EDGE_SEED)).div(EDGE_NOISE_SPAN), -1, 1))).toVar();
            If(value.greaterThan(top), () => {
              top.assign(value);
              best.assign(k[q]);
            });
          });
        }
        const own = k.map((x, q) => one(same(x, best)).mul(max(w[q], 1e-6)).toVar()) as [N, N, N, N];
        sum.assign(c[0].xyz.mul(own[0]).add(c[1].xyz.mul(own[1])).add(c[2].xyz.mul(own[2])).add(c[3].xyz.mul(own[3])).div(own[0].add(own[1]).add(own[2]).add(own[3])));
      });
      // Sea or not is the nearest sample's (a shore is not half wet).
      const near = select(f.y.lessThan(0.5), select(f.x.lessThan(0.5), k[0], k[1]), select(f.x.lessThan(0.5), k[2], k[3]));
      return vec4(floor(sum.add(0.5)).div(255), one(wetKind(near)));
    })(),
  );
  const height = material(
    Fn(() => {
      const { four, w } = place();
      const h = four(tex.height);
      const all = h[0].x.mul(w[0]).add(h[1].x.mul(w[1])).add(h[2].x.mul(w[2])).add(h[3].x.mul(w[3]));
      const s = clamp(round(all.sub(low).div(span).mul(STEPS)), 0, STEPS).toVar();
      const hi = floor(s.div(65536)).toVar();
      const rest = s.sub(hi.mul(65536)).toVar();
      const mid = floor(rest.div(256)).toVar();
      return vec4(vec3(hi, mid, rest.sub(mid.mul(256))).div(255), 1);
    })(),
  );
  return { tex, low, span, m, colour, height };
}

function sheet(a: Uint8Array | Float32Array, width: number): DataTexture {
  const bytes = a instanceof Uint8Array;
  const t = new DataTexture(a, width, a.length / width / (bytes ? 4 : 1), bytes ? RGBAFormat : RedFormat, bytes ? UnsignedByteType : FloatType);
  return plain(t);
}
function plain<T extends DataTexture | RenderTarget["texture"]>(t: T): T {
  t.colorSpace = NoColorSpace;
  t.magFilter = t.minFilter = NearestFilter;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.generateMipmaps = false;
  if (t instanceof DataTexture) t.needsUpdate = true;
  return t;
}

/** The tiles as squares of the atlas, in the order they are laid. */
function squares(tiles: readonly { t: TileSamples; start: number; face: number; n: number }[], m: number): BufferGeometry {
  const place: number[] = [];
  const at: number[] = [];
  const from: number[] = [];
  for (const { t, start, face, n } of tiles) {
    const scale = n / (t.n * (1 << t.key.level));
    const [x0, y0] = [t.key.x * t.n * scale, t.key.y * t.n * scale];
    const edge = (a: number) => Math.min(n, Math.round(a));
    const px = (x: number) => (((face % 3) * m + x) / (3 * m)) * 2 - 1;
    const py = (y: number) => 1 - ((Math.floor(face / 3) * m + y) / (2 * m)) * 2;
    const [l, r, b, u] = [px(edge(x0)), px(edge(x0 + t.n * scale)), py(edge(y0 + t.n * scale)), py(edge(y0))];
    place.push(l, b, 0, r, b, 0, r, u, 0, l, b, 0, r, u, 0, l, u, 0);
    for (let k = 0; k < 6; k++) (at.push(x0, y0, scale), from.push(start, t.n, face, n));
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(place), 3));
  g.setAttribute("tileAt", new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute("tileFrom", new BufferAttribute(new Float32Array(from), 4));
  return g;
}

const programs = new WeakMap<WebGPURenderer, ReturnType<typeof program>>();
const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** Lay a composite's six faces into an atlas. The caller lets it go. */
export function layFaces(renderer: WebGPURenderer, c: Composite): Atlas {
  const p = programs.get(renderer) ?? program();
  programs.set(renderer, p);
  const m = Math.max(1, ...c.faces.map((f) => f?.n ?? 1));
  const tiles: { t: TileSamples; start: number; face: number; n: number }[] = [];
  let total = 0;
  c.faces.forEach((f, face) => {
    if (f) for (const t of tilesOf(f, face)) (tiles.push({ t, start: total, face, n: f.n }), (total += t.n * t.n));
  });
  const room = SHEET * Math.max(1, Math.ceil(total / SHEET));
  const rgbk = new Uint8Array(room * 4);
  const metres = new Float32Array(room);
  let low = Infinity;
  let high = -Infinity;
  for (const { t, start } of tiles) {
    rgbk.set(t.rgbk, start * 4);
    metres.set(t.height_m, start);
    low = Math.min(low, t.range_m[0]);
    high = Math.max(high, t.range_m[1]);
  }
  if (!(high >= low)) low = high = 0;
  const span = high > low ? high - low : 1;
  const from = [sheet(rgbk, SHEET), sheet(metres, SHEET)] as const;
  [p.tex.rgbk.value, p.tex.height.value] = from;
  p.low.value = low;
  p.span.value = span;
  p.m.value = m;
  const target = () => {
    const rt = new RenderTarget(3 * m, 2 * m, { depthBuffer: false, type: UnsignedByteType, format: RGBAFormat, generateMipmaps: false });
    plain(rt.texture);
    return rt;
  };
  const [colour, height] = [target(), target()];
  const mesh = new Mesh(squares(tiles, m), p.colour);
  mesh.frustumCulled = false;
  const scene = new Scene();
  scene.add(mesh);
  const was = { target: renderer.getRenderTarget(), side: renderer.getActiveCubeFace(), level: renderer.getActiveMipmapLevel() };
  for (const [rt, mat] of [[colour, p.colour], [height, p.height]] as const) {
    mesh.material = mat;
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
  }
  renderer.setRenderTarget(was.target, was.side, was.level);
  mesh.geometry.dispose();
  for (const t of from) t.dispose();
  return { colour, height, m, sizes: c.faces.map((f) => f?.n ?? 0), low, span, dispose: () => (colour.dispose(), height.dispose()) };
}
/** Let go of a renderer's two materials. */
export function dropLayer(renderer: WebGPURenderer): void {
  const p = programs.get(renderer);
  p?.colour.dispose();
  p?.height.dispose();
  programs.delete(renderer);
}
