// The texture ladder on the GPU (VP3): the composed face pictures (texture-ladder.ts) baked into two cube maps, the
// world's colour and its relief normal, by a cube camera looking out from the centre at an inside-out sphere. Each
// texel reads the kernel face its direction falls on (bilinear inside that face), and its normal is tilted by the
// true slope between points one texel either side, which may lie on a neighbouring face: no seams at cube edges.
// One shader source for WebGPU and WebGL2. Baked once per world, kept in a small LRU; when finer ground arrives, only
// the faces it lies on are drawn again, into the same two cubes.
import { BackSide, NoBlending, ClampToEdgeWrapping, CubeCamera, DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NearestFilter, NoColorSpace, NoToneMapping, type PerspectiveCamera, RedFormat, RGBAFormat, Scene, SphereGeometry, UnsignedByteType, Vector3 } from "three";
import { CubeRenderTarget, MeshBasicNodeMaterial, MeshStandardNodeMaterial, type WebGPURenderer } from "three/webgpu";
import { abs, atan, clamp, cross, fwidth, cubeTexture, dot, float, floor, Fn, If, int, ivec2, length, max, min, mix, normalize, positionLocal, positionWorld, select, smoothstep, sRGBTransferEOTF, texture, textureLoad, transformNormalToView, uniform, uniformArray, vec2, vec3, vec4 } from "three/tsl";
import { cubeBytes, texelAngle, type Composite, type FacePicture, type PatchPicture } from "./texture-ladder.ts";
import { STACK_LEVELS, type GroundStack } from "./ground-stack.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface Baked {
  key: string;
  signature: string;
  size: number;
  /** The face pictures it was drawn from (`pictureId`; 0 where a face has none). */
  drawn: { faces: readonly number[]; radius_m: number; rim?: number };
  colour: CubeRenderTarget;
  normal: CubeRenderTarget;
  bytes: number;
  /** The material that wears it (lit by the scene's lights, relief from the normal cube). */
  material: MeshStandardNodeMaterial;
  /** The share of liquid ground at the pixel (the colour cube's alpha), for the glint (gpu-shade.ts). */
  wet: N;
  /** Put other baked pictures in the material's place for them: its shaders stay as they are built. */
  put(colour: CubeRenderTarget, normal: CubeRenderTarget): void;
  /** Lay the stack of fact levels over it (DN1), or take it off with null. The same pictures again do nothing. */
  setStack(s: GroundStack | null): void;
}

/**
 * The stack of fact levels (DN1, ground-stack.ts) read at a direction, as the material and the GPU check use it:
 * the stack's sRGB colour, its weight and its normal. Each level is a gnomonic square about its own centre; levels
 * are mixed coarse to fine, each by its texel's alpha (read or not), eased to nothing over its outer seventh so it
 * meets the level above with no edge, and, with `screenFade`, by its own size on screen: a level whose texels are
 * smaller than a pixel fades out (two texels a pixel: gone), so a finer level arriving or leaving never pops and
 * never shimmers. The pictures sit in one atlas, a row a level, so the whole stack costs two textures.
 */
export function stackNodes(d: N, opts: { screenFade?: boolean; slots?: number } = {}) {
  const S = opts.slots ?? STACK_LEVELS;
  const screenFade = opts.screenFade ?? true;
  let n = 1;
  const colData = { a: new Uint8Array(S * 4) };
  const norData = { a: new Uint16Array(S * 4) };
  const make = () => {
    const col = new DataTexture(colData.a, n, n * S, RGBAFormat, UnsignedByteType);
    const nor = new DataTexture(norData.a, n, n * S, RGBAFormat, HalfFloatType);
    for (const t of [col, nor]) {
      t.colorSpace = NoColorSpace;
      t.magFilter = LinearFilter;
      t.minFilter = LinearFilter;
      t.wrapS = ClampToEdgeWrapping;
      t.wrapT = ClampToEdgeWrapping;
      t.generateMipmaps = false;
      t.needsUpdate = true;
    }
    return { col, nor };
  };
  // Never all zero: a normal read from an empty slot is (0, 0, 1), not NaN.
  const one = DataUtils.toHalfFloat(1);
  for (let i = 0; i < S; i++) norData.a[i * 4 + 2] = norData.a[i * 4 + 3] = one;
  let tex = make();
  const colTex = texture(tex.col);
  const norTex = texture(tex.nor);
  const uN = uniform(1);
  const slot = Array.from({ length: S }, () => ({ c: uniform(new Vector3(1, 0, 0)), e: uniform(new Vector3(0, 1, 0)), nn: uniform(new Vector3(0, 0, 1)), half: uniform(1), on: uniform(0) }));
  let col: N = vec3(0);
  let nor: N = vec3(0);
  let wt: N = float(0);
  slot.forEach((u, s) => {
    const k = dot(d, u.c);
    const kk = max(k, 1e-4);
    const a = dot(d, u.e).div(kk).div(u.half);
    const b = dot(d, u.nn).div(kk).div(u.half);
    const ua = clamp(a.mul(0.5).add(0.5), 0, 1);
    const ub = clamp(b.mul(0.5).add(0.5), 0, 1);
    // Inside its own row of the atlas, never bleeding into the next level's.
    const inset = float(0.5).div(uN);
    const at = vec2(ua, clamp(ub, inset, float(1).sub(inset)).add(s).div(S));
    const c = colTex.sample(at) as N;
    const edge = float(1).sub(smoothstep(0.86, 1, max(abs(a), abs(b))));
    let w: N = u.on.mul(select(k.greaterThan(0), float(1), float(0))).mul(edge).mul(c.w);
    if (screenFade) {
      const perPx = max(fwidth(ua), fwidth(ub)).mul(uN);
      w = w.mul(float(1).sub(smoothstep(1, 2, perPx)));
    }
    // Ground not read is black and clear, so between it and read ground the colour comes out part black: undone here by
    // its own share. Laid on as it was, it drew a hair-thin dark line round whatever had been read (30 Dec 2026).
    col = mix(col, c.xyz.div(max(c.w, 1e-3)), w);
    // Its normal there is straight up, taken out the same way.
    nor = mix(nor, (norTex.sample(at) as N).xyz.sub(d.mul(float(1).sub(c.w))).div(max(c.w, 0.01)), w);
    wt = mix(wt, float(1), w);
  });
  const safe: N = max(wt, 1e-4);
  const shown: (PatchPicture | null)[] = Array.from({ length: S }, () => null);
  return {
    colour: col.div(safe) as N,
    weight: wt as N,
    normal: normalize(select((wt as N).greaterThan(0), (nor as N).div(safe), d) as N) as N,
    /** Lay a stack (or none). A slot whose picture has not changed is not uploaded again. */
    set(stack: GroundStack | null) {
      const levels = stack?.levels ?? [];
      const n1 = levels.find((p) => p)?.n ?? n;
      if (n1 !== n) {
        n = n1;
        colData.a = new Uint8Array(n * n * S * 4);
        norData.a = new Uint16Array(n * n * S * 4);
        for (let i = 0; i < n * n * S; i++) norData.a[i * 4 + 2] = norData.a[i * 4 + 3] = one;
        tex.col.dispose();
        tex.nor.dispose();
        tex = make();
        colTex.value = tex.col;
        norTex.value = tex.nor;
        uN.value = n;
        shown.fill(null);
      }
      let changed = false;
      for (let s = 0; s < S; s++) {
        const p = levels[s] ?? null;
        const u = slot[s]!;
        if (p === shown[s]) continue;
        shown[s] = p;
        if (!p || p.n !== n) {
          u.on.value = 0;
          continue;
        }
        colData.a.set(p.rgba, s * n * n * 4);
        const o = s * n * n * 4;
        if (p.normal16) norData.a.set(p.normal16, o);
        else for (let i = 0; i < n * n; i++) {
          norData.a[o + i * 4] = DataUtils.toHalfFloat(p.normal[i * 3]!);
          norData.a[o + i * 4 + 1] = DataUtils.toHalfFloat(p.normal[i * 3 + 1]!);
          norData.a[o + i * 4 + 2] = DataUtils.toHalfFloat(p.normal[i * 3 + 2]!);
          norData.a[o + i * 4 + 3] = one;
        }
        u.c.value.set(...p.centre);
        u.e.value.set(...p.east);
        u.nn.value.set(...p.north);
        u.half.value = p.half;
        u.on.value = 1;
        changed = true;
      }
      if (changed) {
        tex.col.needsUpdate = true;
        tex.nor.needsUpdate = true;
      }
    },
    dispose() {
      tex.col.dispose();
      tex.nor.dispose();
    },
  };
}

/** A picture's normals as the atlas keeps them, a row of texels a step (`PatchPicture.normal16`). */
export function* normal16Steps(p: Pick<PatchPicture, "n" | "normal">): Generator<void, Uint16Array, void> {
  const { n, normal } = p;
  const out = new Uint16Array(n * n * 4);
  const one = DataUtils.toHalfFloat(1);
  for (let j = 0; j < n; j++) {
    for (let i = j * n; i < (j + 1) * n; i++) {
      for (let k = 0; k < 3; k++) out[i * 4 + k] = DataUtils.toHalfFloat(normal[i * 3 + k]!);
      out[i * 4 + 3] = one;
    }
    yield;
  }
  return out;
}

function toHalf(a: Float32Array): Uint16Array {
  const out = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = DataUtils.toHalfFloat(a[i]!);
  return out;
}

const Q = Math.PI / 4;

/**
 * Lay the six face pictures into one 3 × 2 atlas of cells `m` texels wide, each at its own fineness in its cell's
 * corner (`sizes`, texels; 0: no picture). A copy of rows, nothing worked out: the shader reads a coarse face at its
 * own fineness, so it needs no spreading up here (that, and packing its colour, held the page 0.3 s a bake).
 */
function atlas(c: Composite): { m: number; rgb: Uint8Array; h: Float32Array; sizes: number[] } {
  const m = Math.max(1, ...c.faces.map((f) => f?.n ?? 1));
  const W = 3 * m;
  const rgb = new Uint8Array(W * 2 * m * 4);
  const h = new Float32Array(W * 2 * m);
  c.faces.forEach((f, face) => {
    if (!f) return;
    const at = Math.floor(face / 3) * m * W + (face % 3) * m;
    for (let y = 0; y < f.n; y++) {
      rgb.set(f.rgba.subarray(y * f.n * 4, (y + 1) * f.n * 4), (at + y * W) * 4);
      h.set(f.height_m.subarray(y * f.n, (y + 1) * f.n), at + y * W);
    }
  });
  return { m, rgb, h, sizes: c.faces.map((f) => f?.n ?? 0) };
}

/**
 * The bake shader's surface read at a direction: vec4(sRGB colour 0..1, height m), or with `wet` vec4(sRGB colour, the
 * share of liquid ground). Face by the largest axis, cube
 * coordinates by the equiangular map (as the kernel's atlas), then bilinear within that face's cell of the atlas, at the
 * face's own fineness (`uN`; a face with no picture is mid grey and dry). Along the half texel at a face's rim the
 * reading goes over to the next face's (texture-ladder.ts `facesAt`, the same sum).
 */
function surfaceRead(rgbTex: N, hTex: N, uM: N, uN: N, wet = false) {
  return Fn(([d]: [N]) => {
    const big: N = abs(d).toVar();
    const isX = big.x.greaterThanEqual(big.y).and(big.x.greaterThanEqual(big.z));
    const isY = isX.not().and(big.y.greaterThanEqual(big.z));
    const sum = vec4(0).toVar();
    const weight = float(0).toVar();
    const bare = float(0).toVar(); // 1 where the direction's own face has no picture
    // Each axis's face (atlas.rs FACES), its right · d and up · d written out.
    const faces: { own: N; back: N; k: N; first: number; right: N; up: N }[] = [
      { own: isX, back: d.x.lessThan(0), k: big.x, first: 0, right: select(d.x.greaterThanEqual(0), d.y, d.y.negate()), up: d.z },
      { own: isY, back: d.y.lessThan(0), k: big.y, first: 2, right: select(d.y.greaterThanEqual(0), d.x.negate(), d.x), up: d.z },
      { own: isX.or(isY).not(), back: d.z.lessThan(0), k: big.z, first: 4, right: d.y, up: select(d.z.greaterThanEqual(0), d.x.negate(), d.x) },
    ];
    for (const f of faces) {
      If(f.k.greaterThan(0.4), () => {
        const face: N = select(f.back, float(f.first + 1), float(f.first)).toVar();
        const own: N = uN.element(int(face)).toVar();
        const u = atan(f.right.div(f.k)).div(Q).toVar();
        const v = atan(f.up.div(f.k)).div(Q).toVar();
        // Half on the edge itself, all of it half a texel in, none half a texel out.
        const w = clamp(float(1).sub(max(abs(u), abs(v))).mul(own).mul(0.5).add(0.5), 0, 1).toVar();
        If(own.lessThan(0.5), () => {
          w.assign(0);
          If(f.own, () => {
            bare.assign(1);
          });
        });
        If(w.greaterThan(0), () => {
          const n = max(own, 1);
          const cx: N = face.mod(3);
          const cy: N = floor(face.div(3));
          const x = clamp(u.add(1).mul(0.5).mul(n).sub(0.5), 0, n.sub(1)).toVar();
          const y = clamp(v.add(1).mul(0.5).mul(n).sub(0.5), 0, n.sub(1)).toVar();
          const i0 = floor(x);
          const j0 = floor(y);
          const i1 = min(i0.add(1), n.sub(1));
          const j1 = min(j0.add(1), n.sub(1));
          const fx = x.sub(i0);
          const fy = y.sub(j0);
          const at = (i: N, j: N) => ivec2(int(cx.mul(uM).add(i)), int(cy.mul(uM).add(j)));
          const tap = (i: N, j: N) => (wet ? textureLoad(rgbTex, at(i, j)) : vec4(textureLoad(rgbTex, at(i, j)).xyz, textureLoad(hTex, at(i, j)).x));
          sum.addAssign(mix(mix(tap(i0, j0), tap(i1, j0), fx), mix(tap(i0, j1), tap(i1, j1), fx), fy).mul(w));
          weight.addAssign(w);
        });
      });
    }
    return select(bare.greaterThan(0).or(weight.lessThanEqual(0)), vec4(128 / 255, 128 / 255, 128 / 255, 0), sum.div(max(weight, 1e-6)));
  });
}

export interface TextureBaker {
  /** The bake for this world at this size, baking it if new or if its tiles changed or its size moved. */
  get(key: string, c: Composite, size: number, radius_m: number): Baked;
  /**
   * Called once a frame, after its worlds have asked for theirs: drop bakes beyond the byte budget, least recently used
   * first, but never one asked for since the last call. The frame is about to be drawn with those, and the renderer
   * makes a dropped picture anew, empty, to draw with, which nothing would then let go.
   */
  trim(budget: number): void;
  readonly bytes: number;
  dispose(): void;
}

/** A number of its own for each face picture, so a bake can tell which it drew without holding on to them. */
const ids = new WeakMap<FacePicture, number>();
let lastId = 0;
const pictureId = (f: FacePicture | null): number => (f ? (ids.get(f) ?? (ids.set(f, ++lastId), lastId)) : 0);

/**
 * How far into a face its neighbour's ground reaches, in the cube's texels: the normal looks one texel to each side at
 * the face's middle, which is two at its rim, and one to spare each way; and the reading goes over to the neighbour's
 * within half a texel of the coarser picture (`facesAt`), four fifths of a texel at the cube's rim for each of its own.
 */
export const rimOf = (size: number, sizes: readonly number[]): number => Math.min(size, 4 + Math.ceil(size / Math.max(1, Math.min(...sizes.filter((n) => n > 0), size))));

/**
 * Which kernel faces to draw again when these pictures take the place of those: the changed ones whole, and the rims
 * of the others that touch them, which read and look over the edge. Null: everything (none drawn before). Each face is read
 * at its own fineness, so one growing finer leaves the rest as they are.
 */
export function facesToDraw(was: Baked["drawn"] | null, now: Baked["drawn"]): { whole: number[]; rims: number[] } | null {
  if (!was || was.radius_m !== now.radius_m) return null;
  const whole = now.faces.flatMap((x, f) => (x !== was.faces[f] ? [f] : []));
  // Faces 2k and 2k + 1 are opposite each other and share no edge.
  const rims = now.faces.flatMap((_, f) => (!whole.includes(f) && whole.some((w) => w >> 1 !== f >> 1) ? [f] : []));
  return { whole, rims };
}

export function createTextureBaker(renderer: WebGPURenderer): TextureBaker {
  const cache = new Map<string, Baked>();
  const patches = new Map<string, ReturnType<typeof stackNodes>>();
  /** The worlds that asked for a bake since the last trim. */
  const asked = new Set<string>();
  const sphere = new SphereGeometry(10, 96, 48);
  let bytes = 0;

  // The two materials a bake is drawn with, made once: each new one has its shaders asked for again, in line, and a
  // system's worlds are baked by the dozen. A bake changes only the textures and numbers they read.
  let kit: ReturnType<typeof makeKit> | null = null;
  function makeKit(rgbTex: DataTexture, hTex: DataTexture) {
    const rgb = texture(rgbTex);
    const height = texture(hTex);
    const uM = uniform(1);
    const uN = uniformArray([0, 0, 0, 0, 0, 0], "float");
    const read = surfaceRead(rgb, height, uM, uN);
    const dir = normalize(positionWorld);
    const wetRead = surfaceRead(rgb, height, uM, uN, true);
    // The colour cube's alpha is where the ground is liquid (the glint, gpu-shade.ts): written as it is, not blended.
    // One surface seen from inside: no depth to keep, so a part can be drawn over what is there.
    const flat = { side: BackSide, depthTest: false, depthWrite: false } as const;
    const colourMat = new MeshBasicNodeMaterial({ ...flat, blending: NoBlending });
    colourMat.colorNode = wetRead(dir);
    const uStep = uniform(1);
    const uSpan = uniform(1);
    const normalMat = new MeshBasicNodeMaterial({ ...flat });
    normalMat.colorNode = Fn(() => {
      const r = dir;
      // East round the pole (z); near the pole round x instead.
      const e0 = vec3(r.y.negate(), r.x, 0);
      const e1 = vec3(0, r.z.negate(), r.y);
      const e = normalize(select(length(e0).greaterThan(1e-4), e0, e1));
      const n = cross(r, e);
      const h = (p: N) => read(normalize(p)).w;
      const ge = h(r.add(e.mul(uStep))).sub(h(r.sub(e.mul(uStep)))).div(uSpan);
      const gn = h(r.add(n.mul(uStep))).sub(h(r.sub(n.mul(uStep)))).div(uSpan);
      // Stored as n/2 + 1/2: a material's colour output does not keep negative values.
      return vec4(normalize(r.sub(e.mul(ge)).sub(n.mul(gn))).mul(0.5).add(0.5), 1);
    })();
    const scene = new Scene();
    const mesh = new Mesh(sphere, colourMat);
    scene.add(mesh);
    return { rgb, height, uM, uN, uStep, uSpan, colourMat, normalMat, scene, mesh };
  }

  /** Draw some of a cube's kernel faces whole and only the rims of others, then its smaller copies once. */
  function drawFaces(rt: CubeRenderTarget, scene: Scene, whole: readonly number[], rims: readonly number[], rim: number): void {
    const size = rt.width;
    const eye = new CubeCamera(0.1, 100, rt) as CubeCamera & { coordinateSystem: number; updateCoordinateSystem(): void };
    eye.coordinateSystem = renderer.coordinateSystem;
    eye.updateCoordinateSystem();
    // The side of the cube that shows each kernel face, by where its camera looks: WebGPU's cube is mirrored in x.
    const passes: { side: number; box: readonly [number, number, number, number] | null }[] = [];
    const look = new Vector3();
    (eye.children as PerspectiveCamera[]).forEach((cam, side) => {
      cam.getWorldDirection(look);
      const at = look.toArray();
      const axis = at.findIndex((x) => Math.abs(x) > 0.5);
      const face = axis * 2 + (at[axis]! > 0 ? 0 : 1);
      if (whole.includes(face)) passes.push({ side, box: null });
      else if (rims.includes(face)) for (const box of [[0, 0, size, rim], [0, size - rim, size, rim], [0, 0, rim, size], [size - rim, 0, rim, size]] as const) passes.push({ side, box });
    });
    if (!passes.length) return;
    const was = { target: renderer.getRenderTarget(), side: renderer.getActiveCubeFace(), level: renderer.getActiveMipmapLevel(), tone: renderer.toneMapping, clear: renderer.autoClear };
    renderer.toneMapping = NoToneMapping;
    // Never cleared: every texel asked for is written, and a clear would take the rest of a rim's face with it.
    renderer.autoClear = false;
    passes.forEach(({ side, box }, i) => {
      rt.scissorTest = box !== null;
      rt.scissor.set(...(box ?? ([0, 0, size, size] as const)));
      rt.texture.mipmapsAutoUpdate = i === passes.length - 1;
      renderer.setRenderTarget(rt, side);
      renderer.render(scene, eye.children[side] as PerspectiveCamera);
    });
    rt.scissorTest = false;
    renderer.autoClear = was.clear;
    renderer.toneMapping = was.tone;
    renderer.setRenderTarget(was.target, was.side, was.level);
  }

  /**
   * `from`: this world's bake before (its tiles or size changed). Its material is kept and, at the same size, its
   * two cubes too: only the faces that changed are drawn again. Making both anew for each batch of tiles that came in
   * was up to 400 MB of graphics memory made and thrown away, some twenty times as one world arrived. A new material asks for its shaders again, 5,000 lines of them, each time a world's face is made anew
   * (a giant's relief changes whenever the picture comes to rest), and the world was a plain ball until they were built.
   */
  function bake(key: string, c: Composite, size: number, radius_m: number, from?: Baked): Baked {
    const a = atlas(c);
    const rgbTex = new DataTexture(a.rgb, 3 * a.m, 2 * a.m, RGBAFormat, UnsignedByteType);
    rgbTex.colorSpace = NoColorSpace;
    const hTex = new DataTexture(a.h, 3 * a.m, 2 * a.m, RedFormat, FloatType);
    for (const t of [rgbTex, hTex]) {
      t.magFilter = NearestFilter;
      t.minFilter = NearestFilter;
      t.generateMipmaps = false;
      t.needsUpdate = true;
    }
    const k = (kit ??= makeKit(rgbTex, hTex));
    k.rgb.value = rgbTex;
    k.height.value = hTex;
    k.uM.value = a.m;
    k.uN.array = a.sizes;
    const step = texelAngle(size);
    k.uStep.value = step;
    k.uSpan.value = 2 * step * radius_m;
    const make = (type: typeof UnsignedByteType | typeof HalfFloatType) => {
      const rt = new CubeRenderTarget(size, { type, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
      rt.texture.colorSpace = NoColorSpace;
      rt.texture.wrapS = ClampToEdgeWrapping;
      rt.texture.wrapT = ClampToEdgeWrapping;
      return rt;
    };
    const keep = from?.size === size ? from : null;
    const colour = keep?.colour ?? make(UnsignedByteType);
    const normal = keep?.normal ?? make(HalfFloatType);
    const drawn = { faces: c.faces.map(pictureId), radius_m, rim: rimOf(size, a.sizes) };
    const rim = Math.max(drawn.rim, keep?.drawn.rim ?? 0); // as far as the coarser pictures before reached, too
    const part = facesToDraw(keep?.drawn ?? null, drawn) ?? { whole: [0, 1, 2, 3, 4, 5], rims: [] };
    k.mesh.material = k.colourMat;
    drawFaces(colour, k.scene, part.whole, part.rims, rim);
    k.mesh.material = k.normalMat;
    drawFaces(normal, k.scene, part.whole, part.rims, rim);
    rgbTex.dispose();
    hTex.dispose();

    if (from) {
      if (!keep) {
        from.put(colour, normal);
        from.colour.dispose();
        from.normal.dispose();
      }
      return { ...from, signature: c.signature, size, drawn, colour, normal, bytes: cubeBytes(size) * 1.5 };
    }

    // The material that wears it: colour decoded from sRGB, the relief normal carried from the body's frame to view.
    // The stack of fact levels (DN1) is laid over the cube where it was read, each level eased in at its edge and by
    // its size on screen.
    const material = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
    const d = normalize(positionLocal);
    const patch = stackNodes(d);
    // Only where the patch has weight: elsewhere its read can be NaN (off its side of the globe), and NaN times zero is
    // still NaN, which would black out the whole world.
    const on = patch.weight.greaterThan(0);
    const colourCube = cubeTexture(colour.texture, d);
    const normalCube = cubeTexture(normal.texture, d);
    const cubeCol = colourCube.xyz;
    const cubeNor = normalize(normalCube.xyz.mul(2).sub(1));
    material.colorNode = sRGBTransferEOTF(select(on, mix(cubeCol, patch.colour, patch.weight), cubeCol)) as N;
    material.normalNode = transformNormalToView(select(on, normalize(mix(cubeNor, patch.normal, patch.weight)), cubeNor));
    const b: Baked = { key, signature: c.signature, size, drawn, colour, normal, bytes: cubeBytes(size) * 1.5, material, wet: colourCube.w, put: (c2, n2) => ((colourCube.value = c2.texture), (normalCube.value = n2.texture)), setStack: (p) => patch.set(p) };
    patches.set(key, patch);
    return b;
  }

  function drop(k: string) {
    const b = cache.get(k);
    if (!b) return;
    b.colour.dispose();
    b.normal.dispose();
    b.material.dispose();
    patches.get(k)?.dispose();
    patches.delete(k);
    bytes -= b.bytes;
    cache.delete(k);
  }

  return {
    get bytes() {
      return bytes;
    },
    get(key, c, size, radius_m) {
      asked.add(key);
      const hit = cache.get(key);
      if (hit && hit.signature === c.signature && hit.size === size) {
        cache.delete(key);
        cache.set(key, hit);
        return hit;
      }
      if (hit) (cache.delete(key), (bytes -= hit.bytes));
      const b = bake(key, c, size, radius_m, hit);
      cache.set(key, b);
      bytes += b.bytes;
      return b;
    },
    trim(budget) {
      for (const k of [...cache.keys()]) {
        if (bytes <= budget) break;
        if (!asked.has(k)) drop(k);
      }
      asked.clear();
    },
    dispose() {
      for (const k of [...cache.keys()]) drop(k);
      kit?.colourMat.dispose();
      kit?.normalMat.dispose();
      sphere.dispose();
    },
  };
}

