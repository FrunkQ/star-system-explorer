// The detail ladder's GPU node against its processor twin (VP6): each noise kind drawn into a float target and read
// back, then compared pixel by pixel with ladderAt. Built and run by tests/ui/ladder-gpu.e2e.mjs.
import { FloatType, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, RGBAFormat, RenderTarget, Scene } from "three";
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, WebGPURenderer } from "three/webgpu";
import { float, uv, vec3, vec4 } from "three/tsl";
import { ladderNode } from "../../../packages/renderer/src/ladder-node.ts";
import { ladderAt, ladderLayer, resolveLayer, rungs, type NoiseKind, type ResolvedLayer } from "../../../packages/renderer/src/ladder.ts";

import { composeFaces, composePatch, faceDirection, reliefNormal, sampleFaces, samplePatch, texelAngle, tilesNear } from "../../../packages/renderer/src/texture-ladder.ts";
import { createTextureBaker, facesToDraw, stackNodes } from "../../../packages/renderer/src/texture-ladder-gpu.ts";
import { dropLayer, layFaces } from "../../../packages/renderer/src/lay-faces-gpu.ts";
import { cubeTexture, floor, normalize, sRGBTransferEOTF, uniform } from "three/tsl";
import { DirectionalLight, PerspectiveCamera, SphereGeometry, Vector3 } from "three";
import { ringLookNode } from "../../../packages/renderer/src/ring-look-gpu.ts";
import { makeShade } from "../../../packages/renderer/src/gpu-shade.ts";
import { ringLook } from "../../../packages/renderer/src/rings.ts";
import type { SurfaceTile } from "../../../packages/ui-contract/src/index.ts";

type Out = { veil?: { clear: number; half: number; want: number }; ring?: { levels: number; brightest: number }; backend?: string; rungs?: number; results?: Record<string, { maxErr: number; maxVal: number }>; bake?: { colourErr: number; normalErr: number; tiltMax: number; lit: number; dark: number; longest: number }; part?: { partErr: number; moved: number; kept: boolean; drawn: unknown }; kept?: { remade: number; both: boolean; after: boolean }; patch?: { colourErr: number; weightErr: number; normalErr: number; tiltMax: number; texels: number; rim: { colourErr: number; between: number } }; error?: string };

/** Made-up deep tiles (level 6, 64 samples) round a point: rolling hills a few hundred metres high. */
function deepTiles(toward: [number, number, number]): SurfaceTile[] {
  const s = 64;
  const L = 6;
  const n = s * (1 << L);
  return tilesNear(toward, L, 9).map((k) => {
    const elevation_dm: number[] = [];
    const cover: number[] = [];
    for (let j = 0; j < s; j++) {
      for (let i = 0; i < s; i++) {
        const d = faceDirection(k.face, -1 + (2 * (k.x * s + i + 0.5)) / n, -1 + (2 * (k.y * s + j + 0.5)) / n);
        const h = 300 * Math.sin(400 * d[0]) * Math.cos(300 * d[1]) + 200 * Math.sin(500 * d[2]);
        elevation_dm.push(Math.round(h * 10));
        cover.push(h < -380 ? 1 : 0);
      }
    }
    return { address: "test/world", key: k, samples: s, spacing_m: 1, epoch_myr: 0, elevation_dm, material: new Array(s * s).fill(0).map((_, q) => q % 3), cover, albedo: new Array(s * s).fill(300), slope_ddeg: [], surface_age_myr: [], pending: [], hash: `d${k.face}${k.x}${k.y}` };
  });
}

/** A made-up world of six level-0 tiles: smooth hills (heights from a sum of waves on the sphere) and a sea below 0. */
function fakeTiles(): SurfaceTile[] {
  const s = 32;
  const out: SurfaceTile[] = [];
  for (let face = 0; face < 6; face++) {
    const elevation_dm: number[] = [];
    const cover: number[] = [];
    for (let j = 0; j < s; j++) {
      for (let i = 0; i < s; i++) {
        const d = faceDirection(face, -1 + (2 * (i + 0.5)) / s, -1 + (2 * (j + 0.5)) / s);
        const h = 4000 * Math.sin(3 * d[0]) * Math.cos(2 * d[1]) + 2500 * Math.sin(4 * d[2] + 1);
        elevation_dm.push(Math.round(h * 10));
        cover.push(h < -3000 ? 1 : 0);
      }
    }
    out.push({ address: "test/world", key: { face, level: 0, x: 0, y: 0 }, samples: s, spacing_m: 3e5, epoch_myr: 0, elevation_dm, material: new Array(s * s).fill(0).map((_, k) => k % 3), cover, albedo: new Array(s * s).fill(300), slope_ddeg: [], surface_age_myr: [], pending: [], hash: `f${face}` });
  }
  return out;
}
const w = window as unknown as { __done?: Out };
const normalize3 = (v: [number, number, number]): [number, number, number] => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};

(async () => {
  const out: Out & { lay?: Record<string, number> } = {};
  try {
    const r = new WebGPURenderer({ canvas: document.getElementById("c") as HTMLCanvasElement, forceWebGL: location.search.includes("gl") });
    await r.init();
    // The longest shader given to WebGL while tiles are laid: Direct3D takes seconds over a long one, and holds every page still meanwhile.
    let longest = 0;
    const gl = (r.backend as unknown as { gl?: WebGL2RenderingContext }).gl;
    if (gl) {
      const give = gl.shaderSource.bind(gl);
      gl.shaderSource = (sh, source) => (longest = Math.max(longest, source.length), give(sh, source));
    }
    out.backend = (r.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "webgpu" : "webgl2";
    const W = 64;
    const X = 2e7;
    const layer = resolveLayer(ladderLayer("giant.curls")!, { rhines_scale_m: 1e7, deformation_radius_m: 2.5e6, jet_shear_m_s: 60, jet_speed_m_s: 120, eddy_speed_m_s: 30, curl_share: 30 / (30 + 60) }) as ResolvedLayer;
    // A far anchor, a time well past the epoch and a stretch, so origins, phases and the squash are all exercised.
    const rs = rungs(layer, { metres_per_px: 3e4, span_m: 1e9 }, "gpu-high", 12345, 777, [3e7, -2e7, 5e6]);
    out.rungs = rs.length;
    const at = vec3(uv().x.mul(X), uv().y.mul(X), float(1e6));
    const opts = { normal: vec3(0, 0, 1), along: vec3(0.6, 0.8, 0) };
    const cpuOpts = { normal: [0, 0, 1] as [number, number, number], along: [0.6, 0.8, 0] as [number, number, number], axis: [0, 1, 0] as [number, number, number], stretch: 3 };
    out.results = {};
    for (const kind of ["simplex", "ridged", "cell", "curl", "flow"] as NoiseKind[]) {
      const lad = ladderNode(kind, at, opts);
      lad.set(rs, { axis: [0, 1, 0], stretch: 3 });
      const m = new MeshBasicNodeMaterial();
      // Offset so negative values survive the colour output; curls are metres, scaled down.
      m.colorNode = kind === "curl" ? vec4(lad.node.mul(1e-8).add(0.5), 1) : vec4(lad.node.mul(0.01).add(0.5), 0, 0, 1);
      const scene = new Scene();
      scene.add(new Mesh(new PlaneGeometry(2, 2), m));
      const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
      cam.position.z = 0.5;
      const rt = new RenderTarget(W, W, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
      r.setRenderTarget(rt);
      await r.renderAsync(scene, cam);
      const px = (await r.readRenderTargetPixelsAsync(rt, 0, 0, W, W)) as Float32Array;
      // WebGPU reads rows top down, WebGL2 bottom up.
      const flip = out.backend === "webgpu";
      let maxErr = 0;
      let maxVal = 0;
      for (let j = 0; j < W; j++) {
        for (let i = 0; i < W; i++) {
          const cpu = ladderAt(kind, rs, [((i + 0.5) / W) * X, ((j + 0.5) / W) * X, 1e6], cpuOpts);
          const o = ((flip ? W - 1 - j : j) * W + i) * 4;
          const want = kind === "curl" ? (cpu as number[]).map((x) => x / 1e6) : [cpu as number];
          for (let k = 0; k < want.length; k++) {
            const got = (px[o + k]! - 0.5) * 100;
            maxErr = Math.max(maxErr, Math.abs(got - want[k]!));
            maxVal = Math.max(maxVal, Math.abs(want[k]!));
          }
        }
      }
      out.results[kind] = { maxErr, maxVal };
    }
    // VP-R2: a ring's light at each pixel's centre against the processor's (rings.ts `ringLook`), in levels of 255: seen
    // from the lit face, from the unlit one, with the sun and the eye equally high, and edge on.
    {
      const n = 256;
      const d = {
        tau: Float32Array.from({ length: n }, (_, i) => (i % 16 ? 3 * (i / n) ** 2 : 0)),
        rgb: Float32Array.from({ length: n * 3 }, (_, i) => 0.2 + 0.25 * (i % 3)),
        dust: Float32Array.from({ length: n }, (_, i) => (i > 200 ? 0.9 : 0.01)),
        phase: { back_g: -0.3, forward_g: 0.7, surge_b0: 0.5, surge_width_deg: 1 },
      };
      const look = ringLookNode(d, uv().x);
      const m = new MeshBasicNodeMaterial();
      m.colorNode = vec4(look.node.xyz, 1);
      const cover = new MeshBasicNodeMaterial();
      cover.colorNode = vec4(look.node.www, 1);
      const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
      cam.position.z = 0.5;
      const rt = new RenderTarget(n, 1, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
      r.setRenderTarget(rt);
      const byte = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
      out.ring = { levels: 0, brightest: 0 };
      for (const [sun, eye] of [[[1, 0, 0.4], [0.2, 0.1, 1]], [[1, 0, 0.4], [0.2, 0.3, -1]], [[1, 0, 0.5], [0, 1, -0.5]], [[1, 0, 0.3], [1, 0.1, 0.001]]] as const) {
        look.set([0, 0, 1], sun, eye);
        const cpu = ringLook(d, [0, 0, 1], sun, eye);
        for (const mat of [m, cover]) {
          const scene = new Scene();
          scene.add(new Mesh(new PlaneGeometry(2, 2), mat));
          await r.renderAsync(scene, cam);
          const px = (await r.readRenderTargetPixelsAsync(rt, 0, 0, n, 1)) as Float32Array;
          for (let i = 0; i < n * 4; i++) {
            if (i % 4 === 3) continue;
            const got = mat === cover ? 255 * px[i]! : byte(px[i]!);
            const want = cpu[mat === cover ? i - (i % 4) + 3 : i]!;
            out.ring.levels = Math.max(out.ring.levels, Number.isFinite(got) ? Math.abs(got - want) : Infinity);
            out.ring.brightest = Math.max(out.ring.brightest, want);
          }
        }
      }
      look.dispose();
    }
    // A world's haze layer gives back its own share of the star's light and nothing more: none at all where it is clear.
    {
      const shade = makeShade();
      const toStar = [0.6, 0, 0.8] as const;
      shade.set({ rel: [0, 0, 0], radius: 1, toStar: [...toStar] });
      const light = new DirectionalLight(0xffffff, 3);
      light.position.set(...toStar);
      const cam = new OrthographicCamera(-0.1, 0.1, 0.1, -0.1, 0.1, 5);
      cam.position.z = 3;
      const rt = new RenderTarget(9, 9, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
      const middle = async (share: number) => {
        const m = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
        m.colorNode = vec4(share, share, share, 1);
        shade.veil(m);
        const scene = new Scene();
        scene.add(new Mesh(new SphereGeometry(1, 128, 96), m), light);
        r.setRenderTarget(rt);
        await r.renderAsync(scene, cam);
        return ((await r.readRenderTargetPixelsAsync(rt, 4, 4, 1, 1)) as Float32Array)[0]!;
      };
      out.veil = { clear: await middle(0), half: await middle(0.5), want: (0.5 * 3 * toStar[2]) / Math.PI };
    }
    // VP3: bake the made-up world's faces, read the cubes back along a grid of directions, compare with the processor.
    {
      const comp = composeFaces(fakeTiles());
      const size = 128;
      const R = 6.4e6;
      const baker = createTextureBaker(r);
      const before = longest;
      longest = 0;
      const b = baker.get("test", comp, size, R);
      const baked = longest;
      longest = Math.max(before, baked);
      const H = 32;
      const dirs: [number, number, number][] = [];
      for (let j = 0; j < H; j++) for (let i = 0; i < 2 * H; i++) {
        const th = Math.PI * (j + 0.5) / H;
        const ph = 2 * Math.PI * (i + 0.5) / (2 * H);
        dirs.push([Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)]);
      }
      const Wd = 2 * H;
      const dirAt = vec3(uv().x.mul(2 * Math.PI).cos().mul(uv().y.mul(Math.PI).sin()), uv().x.mul(2 * Math.PI).sin().mul(uv().y.mul(Math.PI).sin()), uv().y.mul(Math.PI).cos());
      const readBack = async (node: unknown) => {
        const m = new MeshBasicNodeMaterial();
        m.colorNode = node as never;
        const scene = new Scene();
        scene.add(new Mesh(new PlaneGeometry(2, 2), m));
        const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
        cam.position.z = 0.5;
        const rt = new RenderTarget(Wd, H, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
        r.setRenderTarget(rt);
        await r.renderAsync(scene, cam);
        return (await r.readRenderTargetPixelsAsync(rt, 0, 0, Wd, H)) as Float32Array;
      };
      const col = await readBack(vec4(sRGBTransferEOTF(cubeTexture(b.colour.texture, normalize(dirAt)).level(0).xyz), 1));
      const nor = await readBack(vec4(normalize(cubeTexture(b.normal.texture, normalize(dirAt)).level(0).xyz.mul(2).sub(1)).mul(0.5).add(0.5), 1));
      const flip = out.backend === "webgpu";
      let colourErr = 0;
      let normalErr = 0;
      let tiltMax = 0;
      const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      for (let j = 0; j < H; j++) for (let i = 0; i < Wd; i++) {
        const u = (i + 0.5) / Wd;
        const v = (j + 0.5) / H;
        const d: [number, number, number] = [Math.cos(2 * Math.PI * u) * Math.sin(Math.PI * v), Math.sin(2 * Math.PI * u) * Math.sin(Math.PI * v), Math.cos(Math.PI * v)];
        const o = ((flip ? H - 1 - j : j) * Wd + i) * 4;
        const cpu = sampleFaces(comp, d)!;
        for (let k = 0; k < 3; k++) colourErr = Math.max(colourErr, Math.abs(col[o + k]! - lin(cpu.rgb[k]!)));
        const n = reliefNormal(comp, d, R, texelAngle(size));
        const g = [nor[o]! * 2 - 1, nor[o + 1]! * 2 - 1, nor[o + 2]! * 2 - 1];
        normalErr = Math.max(normalErr, Math.hypot(g[0]! - n[0], g[1]! - n[1], g[2]! - n[2]));
        tiltMax = Math.max(tiltMax, Math.acos(Math.min(1, n[0] * d[0] + n[1] * d[1] + n[2] * d[2])));
      }
      // The baked world's own material, lit, with no deep patch laid: every pixel on the globe must be a finite number
      // and its sunlit side must not be black (a NaN from the unlaid patch once blacked out every True world).
      let lit = 0;
      let dark = 0;
      {
        const scene = new Scene();
        scene.add(new Mesh(new SphereGeometry(1, 64, 32), b.material));
        const sun = new DirectionalLight(0xffffff, 3);
        sun.position.set(0, 0, 5);
        scene.add(sun);
        const cam = new PerspectiveCamera(30, 1, 0.1, 10);
        cam.position.set(0, 0, 5);
        cam.lookAt(0, 0, 0);
        const G = 32;
        const rt = new RenderTarget(G, G, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
        r.setRenderTarget(rt);
        await r.renderAsync(scene, cam);
        const px = (await r.readRenderTargetPixelsAsync(rt, 0, 0, G, G)) as Float32Array;
        // The disc's middle half (the sphere fills about 0.54 of the frame at this distance).
        for (let j = G / 2 - 4; j < G / 2 + 4; j++) for (let i = G / 2 - 4; i < G / 2 + 4; i++) {
          const o = (j * G + i) * 4;
          const v = px[o]! + px[o + 1]! + px[o + 2]!;
          if (Number.isFinite(v) && v > 0.01) lit++;
          else dark++;
        }
      }
      out.bake = { colourErr, normalErr, tiltMax, lit, dark, longest: baked };
      // Finer ground on one face, then on another at the same fineness: the first changes the atlas (all drawn again),
      // the second only that face and its neighbours' rims. Either way the world keeps its two cubes, and they hold
      // what a bake from nothing holds: every direction near and far from the seams, sharp and in a small copy.
      {
        const finer = (face: number, y: number): SurfaceTile => {
          const t = fakeTiles()[face]!;
          return { ...t, key: { face, level: 1, x: 1, y }, spacing_m: 1.5e5, elevation_dm: t.elevation_dm.map((e, k) => (k % 7 === 0 ? e + 30000 : -e)), cover: t.cover.map((c) => 1 - c), hash: `g${face}${y}` };
        };
        const kept = [b.colour, b.normal];
        const [f0, f1] = [finer(0, 0), finer(0, 1)];
        const first = composeFaces([...fakeTiles(), f0], [], { faces: comp.faces, added: new Set([f0]) });
        baker.get("test", first, size, R);
        const second = composeFaces([...fakeTiles(), f0, f1], [], { faces: first.faces, added: new Set([f1]) });
        const part = baker.get("test", second, size, R);
        const other = createTextureBaker(r);
        const all = other.get("test", second, size, R);
        const d = normalize(dirAt);
        let partErr = 0;
        for (const level of [0, 4])
          for (const of of ["colour", "normal"] as const) {
            const [x, y] = [await readBack(cubeTexture(part[of].texture, d).level(level)), await readBack(cubeTexture(all[of].texture, d).level(level))];
            for (let k = 0; k < x.length; k++) partErr = Math.max(partErr, Math.abs(x[k]! - y[k]!));
          }
        // Along every edge of the cube, a hair to each side: where a rim left undrawn would show.
        const t = uv().x.mul(1.98).sub(0.99);
        const edge = floor(uv().y.mul(24));
        const half = edge.mod(2).mul(2).sub(1).mul(0.006).add(1);
        const [sa, sb] = [floor(edge.div(2)).mod(2).mul(2).sub(1), floor(edge.div(4)).mod(2).mul(2).sub(1)];
        const way = floor(edge.div(8));
        const e = vec3(sa.mul(half), sb, t);
        const rim = normalize(way.lessThan(0.5).select(e, way.lessThan(1.5).select(e.zxy, e.yzx)));
        for (const of of ["colour", "normal"] as const) {
          const [x, y] = [await readBack(cubeTexture(part[of].texture, rim).level(0)), await readBack(cubeTexture(all[of].texture, rim).level(0))];
          for (let k = 0; k < x.length; k++) partErr = Math.max(partErr, Math.abs(x[k]! - y[k]!));
        }
        const changed = await readBack(cubeTexture(part.colour.texture, d).level(0));
        let moved = 0;
        for (let k = 0; k < changed.length; k++) moved = Math.max(moved, Math.abs(changed[k]! - col[k]!));
        // A large world and a small one drawn in the same frames, together over the budget: neither is thrown out while both
        // are drawn, so each keeps its cubes from frame to frame; the large one goes once it is not drawn.
        const budget = all.bytes;
        let remade = 0;
        const big = other.get("test", second, size, R);
        const small = other.get("moon", comp, 64, R);
        for (let frame = 0; frame < 3; frame++) {
          if (other.get("test", second, size, R).colour !== big.colour) remade++;
          if (other.get("moon", comp, 64, R).colour !== small.colour) remade++;
          other.trim(budget);
        }
        const both = other.bytes;
        other.get("moon", comp, 64, R);
        other.trim(budget);
        out.kept = { remade, both: both === big.bytes + small.bytes, after: other.bytes === small.bytes };
        out.part = { partErr, moved, kept: part.colour === kept[0] && part.normal === kept[1], drawn: facesToDraw({ faces: [1, 2, 3, 4, 5, 6], radius_m: R }, { faces: [9, 2, 3, 4, 5, 6], radius_m: R }) };
        other.dispose();
      }
      // DL12: tiles of three levels laid into the atlas, every kind of edge among them, against `lay` texel by texel.
      // A rough edge's winner can turn on the last figure, so a few texels there may take the other side of it.
      {
        const kinds = (face: number, level: number, x: number, y: number, s = 32): SurfaceTile => {
          const t = { ...fakeTiles()[face]!, key: { face, level, x, y }, samples: s, hash: `k${face}${level}${x}${y}` };
          const k = Array.from({ length: s * s }, (_, q) => Math.floor(((q % s) * 7 + Math.floor(q / s) * 5 + level * 3) / 23) + ((q * 31) % 11 === 0 ? 1 : 0));
          return { ...t, elevation_dm: k.map((q, o) => (q % 9) * 9000 - 30000 + (o % 13) * 700), cover: k.map((q) => (q % 3 ? 0 : 1 + ((q / 3) % 4))), material: k.map((q) => q % 5), albedo: k.map((q) => 200 + (q % 7) * 80) };
        };
        const tiles = [0, 1, 2, 3, 4].map((f) => kinds(f, 0, 0, 0)).concat([kinds(0, 1, 1, 0), kinds(0, 2, 0, 3), kinds(2, 1, 0, 1), kinds(3, 1, 0, 0), kinds(5, 1, 1, 1)]);
        const c = composeFaces(tiles);
        // One face with no tiles of its own, only a picture, as a worn world's.
        c.faces[4] = { n: c.faces[4]!.n, rgba: c.faces[4]!.rgba, height_m: c.faces[4]!.height_m, wet: c.faces[4]!.wet, level: 0 };
        const before = longest;
        longest = 0;
        // Its materials made anew, so their shaders are given again and can be measured.
        dropLayer(r);
        const a = layFaces(r, c);
        const laid = longest;
        longest = Math.max(before, laid);
        const read = async (rt: RenderTarget) => (await r.readRenderTargetPixelsAsync(rt, 0, 0, 3 * a.m, 2 * a.m)) as Uint8Array;
        const [rgb, high] = [await read(a.colour), await read(a.height)];
        const got = { texels: 0, edges: 0, colour: 0, off: 0, wet: 0, height_m: 0, span_m: a.span };
        c.faces.forEach((f, face) => {
          for (let y = 0; y < f!.n; y++) for (let x = 0; x < f!.n; x++) {
            const row = Math.floor(face / 3) * a.m + y;
            const o = ((flip ? row : 2 * a.m - 1 - row) * 3 * a.m + (face % 3) * a.m + x) * 4;
            const k = y * f!.n + x;
            const d = Math.max(...[0, 1, 2].map((ch) => Math.abs(rgb[o + ch]! - f!.rgba[k * 4 + ch]!)));
            got.texels++;
            if (d > 1) got.edges++;
            else ((got.colour = Math.max(got.colour, d)), (got.off += d));
            if (rgb[o + 3] !== f!.rgba[k * 4 + 3]) got.wet++;
            got.height_m = Math.max(got.height_m, Math.abs(((high[o]! * 65536 + high[o + 1]! * 256 + high[o + 2]!) / (2 ** 24 - 1)) * a.span + a.low - f!.height_m[k]!));
          }
        });
        a.dispose();
        out.lay = { ...got, longest: laid };
      }
      baker.dispose();

      // DN1: the stack's read on the GPU against samplePatch, at texel centres inside its eased edge (one level laid in
      // the stack's middle slot, the screen fade off: a full-screen square has no ground size to fade by).
      const toward: [number, number, number] = [0.6, 0.48, 0.64];
      const p = composePatch(deepTiles(toward), toward, R, 256)!;
      const G = 64;
      const stride = p.n / G;
      const stepP = (2 * p.half) / p.n;
      const uC = uniform(new Vector3(...p.centre));
      const uE = uniform(new Vector3(...p.east));
      const uN = uniform(new Vector3(...p.north));
      const ta = floor(uv().x.mul(G)).mul(stride).add(stride / 2 + 0.5).mul(stepP).sub(p.half);
      const tb = floor(uv().y.mul(G)).mul(stride).add(stride / 2 + 0.5).mul(stepP).sub(p.half);
      const dp = normalize(uC.add(uE.mul(ta)).add(uN.mul(tb)));
      const nodes = stackNodes(dp, { screenFade: false });
      nodes.set({ levels: [null, null, p, null, null, null], signature: "check" });
      const readG = async (node: unknown) => {
        const m = new MeshBasicNodeMaterial();
        m.colorNode = node as never;
        const scene = new Scene();
        scene.add(new Mesh(new PlaneGeometry(2, 2), m));
        const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
        cam.position.z = 0.5;
        const rt = new RenderTarget(G, G, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
        r.setRenderTarget(rt);
        await r.renderAsync(scene, cam);
        return (await r.readRenderTargetPixelsAsync(rt, 0, 0, G, G)) as Float32Array;
      };
      const pc = await readG(vec4(nodes.colour, nodes.weight));
      const pn = await readG(vec4(nodes.normal.mul(0.5).add(0.5), 1));
      // An opaque material writes alpha 1, so the weight is read through a colour channel.
      const pw = await readG(vec4(nodes.weight, 0, 0, 1));
      let pColour = 0;
      let pWeight = 0;
      let pNormal = 0;
      let pTilt = 0;
      let texels = 0;
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
        const ti = i * stride + stride / 2;
        const tj = j * stride + stride / 2;
        const a = -p.half + (ti + 0.5) * stepP;
        const b = -p.half + (tj + 0.5) * stepP;
        if (Math.max(Math.abs(a), Math.abs(b)) / p.half > 0.85) continue;
        const d = normalize3([p.centre[0] + a * p.east[0] + b * p.north[0], p.centre[1] + a * p.east[1] + b * p.north[1], p.centre[2] + a * p.east[2] + b * p.north[2]]);
        const cpu = samplePatch(p, d)!;
        const o = ((flip ? G - 1 - j : j) * G + i) * 4;
        if (cpu.rgba[3]) for (let k = 0; k < 3; k++) pColour = Math.max(pColour, Math.abs(pc[o + k]! - cpu.rgba[k]! / 255));
        pWeight = Math.max(pWeight, Math.abs(pw[o]! - cpu.rgba[3] / 255));
        if (!cpu.rgba[3]) continue;
        const g = [pn[o]! * 2 - 1, pn[o + 1]! * 2 - 1, pn[o + 2]! * 2 - 1];
        pNormal = Math.max(pNormal, Math.hypot(g[0]! - cpu.normal[0], g[1]! - cpu.normal[1], g[2]! - cpu.normal[2]));
        pTilt = Math.max(pTilt, Math.acos(Math.min(1, cpu.normal[0] * d[0] + cpu.normal[1] * d[1] + cpu.normal[2] * d[2])));
        texels++;
      }
      // Where the ground read ends, between a texel read and one not: the colour stays the ground's own (a black line
      // ran round it, 30 Dec 2026). One even grey over the left part, nothing over the rest.
      const half = { ...p, rgba: new Uint8Array(p.n * p.n * 4) };
      for (let y = 0; y < p.n; y++) for (let x = 0; x < p.n * 0.55; x++) half.rgba.set([200, 200, 200, 255], (y * p.n + x) * 4);
      const across = stackNodes(normalize(uC.add(uE.mul(uv().x.mul(8).sub(4).add(p.n * 0.05).mul(stepP))).add(uN.mul(uv().y.sub(0.5).mul(p.half)))), { screenFade: false });
      across.set({ levels: [null, null, half, null, null, null], signature: "rim" });
      const rc = await readG(vec4(across.colour, 1));
      const rw = await readG(vec4(across.weight, 0, 0, 1));
      const rim = { colourErr: 0, between: 0 };
      for (let o = 0; o < G * G * 4; o += 4) {
        if (rw[o]! < 0.02) continue;
        rim.colourErr = Math.max(rim.colourErr, Math.abs(rc[o]! - 200 / 255));
        if (rw[o]! < 0.98) rim.between++;
      }
      across.dispose();
      out.patch = { rim, colourErr: pColour, weightErr: pWeight, normalErr: pNormal, tiltMax: pTilt, texels };
      nodes.dispose();
    }
  } catch (e) {
    out.error = String((e as Error).stack ?? e);
  }
  w.__done = out;
})();
