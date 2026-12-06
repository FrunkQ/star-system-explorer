// The baked ground on the GPU (GU2, design SSE4-ground-up-close-design.md section 3.2): one small grid, stored once,
// drawn again for every level of the clipmap (ground-clipmap.ts) and lifted by that level's heights in the vertex
// stage. The grid IS the tessellation, finest under the eye: no tessellation stage is needed (WebGPU has none), and
// the triangles cost no memory of their own. One TSL source: WGSL on WebGPU, GLSL on WebGL2.
//
// Per level, the vertex stage:
// - reads its height (one 32-bit float per node, minus a base per level, from one array texture of all levels);
// - places the node in the eye's frame by the level's second-order expansion (ground-clipmap.ts `levelPlace`), with
//   the world's curve, so the GPU only sees numbers within the patch (rendering rule 3);
// - near its outer edge, eases toward the parent's ground (geometry clipmaps, Losasso and Hoppe 2004), so the levels
//   meet without cracks;
// - inside the finer level's square, collapses to one point (no triangles) and the fragments left are discarded;
// - marches toward the sun over this and coarser levels for the ground's own horizon (soft shadow with the edge
//   softness of this star's disc), and round four ways for how much sky a point sees.
// Light and air are the surface view's own (gpu-surface.ts passes them in), so the ground is lit like everything else.
import { AdditiveBlending, NormalBlending, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataArrayTexture, DataTexture, DataUtils, FloatType, Group, HalfFloatType, LinearFilter, Mesh, NearestFilter, RedFormat, RepeatWrapping, RGBAFormat, Vector2, Vector3, Vector4 } from "three";
import type { WireLook } from "./wire-look.ts";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Discard, Fn, If, Loop, abs, uniformArray, atan, asin, attribute, clamp, cross, dot, float, floor, int, ivec2, length, log2, max, mix, normalize, positionWorld, select, smoothstep, sqrt, texture, textureLoad, uniform, varyingProperty, vec2, vec3, vec4 } from "three/tsl";
import { finestFor, GROUND_MARCH, levelPlace, type GroundClipmap } from "./ground-clipmap.ts";
import { holesNear } from "./ground-solids.ts";

/** Most holes (ground-solids.ts) cut in one frame, nearest the eye first. */
export const MAX_GROUND_HOLES = 48;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Texels of parameters per level (RGBA floats). */
const PARAMS = 9;

/** The light and air the ground is drawn in (from the surface view, so it matches the rest of the picture). */
export interface GroundLight {
  /** Light reflected by a surface of reflectance `alb` and normal `n` at camera-relative `p`, its sun share `shadow` and sky share `sky` (radiance, before the air). */
  lit(alb: N, n: N, p: N, shadow: N, sky: N): N;
  /** The colour seen: `c` at camera-relative `p` through the air, exposed (vec3). */
  seen(c: N, p: N): N;
  /** The ink of the diagram looks (vec3). */
  ink: N;
}


export interface GroundFrame {
  look: "true" | "3d" | "wireframe";
  /** Wireframe's look (WF1): Vector adds the lines as light; the others draw them plain. */
  wire?: WireLook;
  /** The eye in the site's frame, m. */
  eye: [number, number, number];
  /** Toward the sun, unit, site frame. */
  sun: [number, number, number];
  /** The star's angular radius, radians. */
  sun_radius: number;
  radius_m: number;
}

export interface GroundGpu {
  readonly group: Group;
  /** Re-centre on the eye, bake what is new (a whole new level only while under `budget` nodes this frame; at least one), upload what changed. */
  place(c: GroundClipmap, f: GroundFrame, budget?: number): { finest: number; drawn: number; triangles: number; baked: number };
  dispose(): void;
}

export function createGroundGpu(n: number, levels: number, light: GroundLight, march: { sun: number; sky: number } = GROUND_MARCH.ultra): GroundGpu {
  const group = new Group();
  group.frustumCulled = false;

  // One grid: node numbers (i, j) as floats; quads split along the anti-diagonal, as surface-patch.ts groundMesh.
  const grid = new Float32Array(n * n * 2);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) ((grid[(j * n + i) * 2] = i), (grid[(j * n + i) * 2 + 1] = j));
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let q = 0;
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      idx.set([a, a + 1, a + n, a + 1, a + n + 1, a + n], q);
      q += 6;
    }
  const geom = new BufferGeometry();
  geom.setAttribute("grid", new BufferAttribute(grid, 2));
  // three.js wants a position attribute to size the draw; the vertex stage ignores it.
  geom.setAttribute("position", new BufferAttribute(new Float32Array(n * n * 3), 3));
  geom.setIndex(new BufferAttribute(idx, 1));

  // Heights of every level (one layer each), the level-0 look (linear reflectance and a wet flag), and the levels' places.
  const heights = new DataArrayTexture(new Float32Array(n * n * levels), n, n, levels);
  heights.format = RedFormat;
  heights.type = FloatType;
  heights.minFilter = heights.magFilter = NearestFilter;
  heights.wrapS = heights.wrapT = ClampToEdgeWrapping;
  heights.needsUpdate = true;
  const lookData = new Uint16Array(n * n * 4);
  const look = new DataTexture(lookData, n, n, RGBAFormat, HalfFloatType);
  look.minFilter = look.magFilter = LinearFilter;
  look.wrapS = look.wrapT = RepeatWrapping;
  look.needsUpdate = true;
  const paramData = new Float32Array(PARAMS * levels * 4);
  const params = new DataTexture(paramData, PARAMS, levels, RGBAFormat, FloatType);
  params.minFilter = params.magFilter = NearestFilter;
  params.needsUpdate = true;

  const uEyeXY = uniform(new Vector2(0, 0));
  const uR = uniform(1);
  const uSun = uniform(new Vector3(0, 0, 1));
  const uSunR = uniform(0.0047);
  // The holes true 3D pieces make in the ground (ground-solids.ts): a = (ax, ay, bx, by), b = (half-width, disc).
  const uHoleA = uniformArray(Array.from({ length: MAX_GROUND_HOLES }, () => new Vector4()), "vec4");
  const uHoleB = uniformArray(Array.from({ length: MAX_GROUND_HOLES }, () => new Vector4()), "vec4");
  const uHoles = uniform(0, "int");
  // Where any hole touches: a coarse mask over the box round all the holes (a texel is set where a hole comes within
  // it), so a pixel tests the holes only where one may be. Holes are few and narrow; testing every one on every pixel
  // cut a software GPU's frame rate by a third.
  const uHoleBox = uniform(new Vector4(0, 0, -1, -1));
  const maskData = new Uint8Array(HOLE_MASK * HOLE_MASK * 4);
  const holeMask = new DataTexture(maskData, HOLE_MASK, HOLE_MASK, RGBAFormat);
  holeMask.minFilter = holeMask.magFilter = NearestFilter;
  holeMask.wrapS = holeMask.wrapT = ClampToEdgeWrapping;
  holeMask.needsUpdate = true;
  let maskKey = "";
  const uN = float(n);
  const half = (n - 1) / 2;

  const P = (k: N, t: number): N => textureLoad(params, ivec2(int(t), k));
  /** Height relative to the eye at texel (x, y) of level k (whole numbers, already wrapped). */
  const hAt = (k: N, x: N, y: N): N => textureLoad(heights, ivec2(x, y)).depth(k).x;
  const wrap = (v: N): N => v.sub(floor(v.div(uN)).mul(uN));
  /** How far the ground has dropped below the site's level plane at local q from the eye (the world's curve, in a form that keeps its precision). */
  const drop = (q: N): N => {
    const s = uEyeXY.add(q);
    const d2 = dot(s, s);
    return d2.div(uR.mul(2)).add(d2.mul(d2).div(uR.mul(uR).mul(uR).mul(8)));
  };
  /** Local metres from the eye of node offset δ from level k's centre (the second-order expansion). */
  const placeAt = (k: N, d: N): N => {
    const t0 = P(k, 0);
    const J = P(k, 1);
    const t2 = P(k, 2);
    const t3 = P(k, 3);
    const ii = d.x.mul(d.x);
    const ij = d.x.mul(d.y);
    const jj = d.y.mul(d.y);
    const x = t0.x.add(J.x.mul(d.x)).add(J.y.mul(d.y)).add(t2.x.mul(ii).add(t2.y.mul(ij).mul(2)).add(t2.z.mul(jj)).mul(0.5));
    const y = t0.y.add(J.z.mul(d.x)).add(J.w.mul(d.y)).add(t2.w.mul(ii).add(t3.x.mul(ij).mul(2)).add(t3.y.mul(jj)).mul(0.5));
    return vec2(x, y);
  };
  /** Ground height relative to the eye at a local point, read from level k (nearest node; the linear part of its expansion inverted). */
  const groundAtLevel = (k: N, qx: N, qy: N): N => {
    const t0 = P(k, 0);
    const t3 = P(k, 3);
    const Ji = P(k, 6);
    const rx = qx.sub(t0.x);
    const ry = qy.sub(t0.y);
    const di = Ji.x.mul(rx).add(Ji.y.mul(ry));
    const dj = Ji.z.mul(rx).add(Ji.w.mul(ry));
    const tx = wrap(floor(di.add(half + 0.5)).add(t3.z));
    const ty = wrap(floor(dj.add(half + 0.5)).add(t3.w));
    return hAt(k, int(tx), int(ty)).add(t0.z).sub(drop(vec2(qx, qy)));
  };
  /** The finest level (≤ k) whose square holds a point at distance r from the eye. */
  const levelFor = (k: N, r: N, s0: N): N => clamp(floor(log2(float(half).mul(s0).div(max(r, 1e-3)))), float(0), k);

  const vNormal = varyingProperty("vec3", "vGroundNormal");
  const vUv = varyingProperty("vec2", "vGroundUv");
  const vDelta = varyingProperty("vec2", "vGroundDelta");
  const vShade = varyingProperty("vec2", "vGroundShade");

  const makeMaterial = (kind: "true" | "wire"): MeshBasicNodeMaterial => {
    const uK = uniform(0).onObjectUpdate(({ object }) => (object?.userData as { level?: number } | undefined)?.level ?? 0);
    const m = new MeshBasicNodeMaterial({ wireframe: kind === "wire" });
    // Drawn over the far ground where the two overlap (as the surface view's finer rings are).
    ((m.polygonOffset = true), (m.polygonOffsetFactor = -4), (m.polygonOffsetUnits = -8));
    m.positionNode = Fn(() => {
      const k = int(uK);
      const g = attribute("grid", "vec2");
      const d = g.sub(half);
      const t0 = P(k, 0);
      const t3 = P(k, 3);
      const t4 = P(k, 4);
      const t5 = P(k, 5);
      const t7 = P(k, 7);
      const t8 = P(k, 8);
      const tx = wrap(g.x.add(t3.z));
      const ty = wrap(g.y.add(t3.w));
      const at = (dx: number, dy: number) => hAt(k, int(wrap(tx.add(dx))), int(wrap(ty.add(dy))));
      const h = at(0, 0);
      // Slope from the nodes either side (one-sided at the grid's edge), in metres a node along each grid way.
      const left = select(g.x.lessThan(0.5), h, at(-1, 0));
      const right = select(g.x.greaterThan(n - 1.5), h, at(1, 0));
      const down = select(g.y.lessThan(0.5), h, at(0, -1));
      const up = select(g.y.greaterThan(n - 1.5), h, at(0, 1));
      const spanX = select(g.x.lessThan(0.5).or(g.x.greaterThan(n - 1.5)), float(1), float(2));
      const spanY = select(g.y.lessThan(0.5).or(g.y.greaterThan(n - 1.5)), float(1), float(2));
      const dhi = right.sub(left).div(spanX);
      const dhj = up.sub(down).div(spanY);
      // The parent's ground at this node: its own node, or the mean of the two its triangle edge runs between.
      const pxf = g.x.mul(0.5).add(t5.x);
      const pyf = g.y.mul(0.5).add(t5.y);
      const px0 = floor(pxf);
      const py0 = floor(pyf);
      const oddX = pxf.sub(px0).greaterThan(0.25);
      const oddY = pyf.sub(py0).greaterThan(0.25);
      const kp = int(max(uK.sub(1), float(0)));
      const pAt = (x: N, y: N) => hAt(kp, int(wrap(x.add(t5.z))), int(wrap(y.add(t5.w))));
      const a00 = pAt(px0, py0);
      const a10 = pAt(px0.add(1), py0);
      const a01 = pAt(px0, py0.add(1));
      const parent = select(oddX.and(oddY), a10.add(a01).mul(0.5), select(oddX, a00.add(a10).mul(0.5), select(oddY, a00.add(a01).mul(0.5), a00))).add(t8.x);
      // Ease toward the parent over the outer tenth of the square (none on level 0, which has no parent).
      const w = float(Math.max(2, Math.floor(n / 10)));
      const edge = max(abs(d.x), abs(d.y));
      const alpha = clamp(edge.sub(float(half).sub(w).sub(1)).div(w), float(0), float(1)).mul(t8.y);
      const hz = mix(h, parent, alpha).add(t0.z);
      // Place in the eye's frame, on the curve.
      const xy = placeAt(k, d);
      const z: N = hz.sub(drop(xy));
      // The normal: the slope along the grid's two ways through the expansion's linear part, eased like the height.
      const J = P(k, 1);
      const ex = vec3(J.x, J.z, dhi);
      const ey = vec3(J.y, J.w, dhj);
      const nrm = normalize(cross(ex, ey));
      vNormal.assign(nrm);
      vUv.assign(g.mul(t7.z).add(t7.xy).add(0.5).div(uN));
      vDelta.assign(d);
      // Inside the finer level's square: collapse to its middle (triangles there have no area; see the fragment stage).
      const inner = d.x.greaterThan(t4.x.add(1)).and(d.x.lessThan(t4.z.sub(1))).and(d.y.greaterThan(t4.y.add(1))).and(d.y.lessThan(t4.w.sub(1)));
      // The ground's own horizon toward the sun: samples spaced in doubling steps over this level and coarser ones.
      const s0 = t7.w.mul(float(2).pow(uK));
      const sunXY = vec2(uSun.x, uSun.y);
      const sunFlat = max(length(sunXY), 1e-4);
      const dir = sunXY.div(sunFlat);
      const best = float(-10).toVar();
      const sky = float(1).toVar();
      If(inner.not(), () => {
      if (march.sun > 0)
        Loop(march.sun, ({ i }: { i: N }) => {
          const dist = t7.w.mul(float(1.5)).mul(float(2.2).pow(float(i)));
          const qx = xy.x.add(dir.x.mul(dist));
          const qy = xy.y.add(dir.y.mul(dist));
          const kk = int(levelFor(uK, length(vec2(qx, qy)), s0));
          const zz = groundAtLevel(kk, qx, qy);
          best.assign(max(best, zz.sub(z).div(dist)));
        });
      // How much sky: the mean rise of the horizon round four ways at short range (none on the basic tier).
      if (march.sky > 0) {
        const lost = float(0).toVar();
        for (const [ax, ay] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
          const rise = float(0).toVar();
          Loop(march.sky, ({ i }: { i: N }) => {
            const dist = t7.w.mul(float(2).pow(float(i).add(1)));
            const qx = xy.x.add(dist.mul(ax));
            const qy = xy.y.add(dist.mul(ay));
            const kk = int(levelFor(uK, length(vec2(qx, qy)), s0));
            const t = groundAtLevel(kk, qx, qy).sub(z).div(dist);
            rise.assign(max(rise, t.div(sqrt(t.mul(t).add(1)))));
          });
          lost.addAssign(rise);
        }
        sky.assign(float(1).sub(lost.mul(0.25)));
      }
      });
      const horizon = atan(best);
      const sunUp = asin(clamp(uSun.z, float(-1), float(1)));
      const shadow = smoothstep(horizon.sub(uSunR), horizon.add(uSunR), sunUp);
      vShade.assign(vec2(select(uSun.z.lessThan(-0.1), float(0), shadow), sky));
      const mid = placeAt(k, vec2(t4.x.add(t4.z).mul(0.5), t4.y.add(t4.w).mul(0.5)));
      return select(inner, vec3(mid, z), vec3(xy, z));
    })();
    m.colorNode = Fn(() => {
      const k = int(uK);
      const t4 = P(k, 4);
      const d = vDelta;
      Discard(d.x.greaterThan(t4.x).and(d.x.lessThan(t4.z)).and(d.y.greaterThan(t4.y)).and(d.y.lessThan(t4.w)));
      // Where a true 3D piece takes the ground away (a cave's opening or mouth), nothing of the height map is drawn.
      const site = vec2(positionWorld.x, positionWorld.y).add(uEyeXY);
      // Only where the mask says a hole may be, and bounded by the holes in use.
      const span = uHoleBox.zw.sub(uHoleBox.xy);
      const muv = site.sub(uHoleBox.xy).div(max(span, vec2(1e-6, 1e-6)));
      const inBox = muv.x.greaterThanEqual(0).and(muv.x.lessThanEqual(1)).and(muv.y.greaterThanEqual(0)).and(muv.y.lessThanEqual(1)).and(texture(holeMask, muv).r.greaterThan(0.5));
      If(inBox, () => {
        Loop({ start: int(0), end: uHoles, type: "int", condition: "<" }, ({ i }: { i: N }) => {
          If(i.lessThan(int(MAX_GROUND_HOLES)), () => {
            const a: N = uHoleA.element(i);
            const b: N = uHoleB.element(i);
            // Each hole's own bounding circle first (b.z), then its exact shape.
            If(length(site.sub(a.xy.add(a.zw).mul(0.5))).lessThan(b.z), () => {
              const ab = a.zw.sub(a.xy);
              const l2 = max(dot(ab, ab), 1e-9);
              const t = dot(site.sub(a.xy), ab).div(l2);
              const off = length(site.sub(a.xy).sub(ab.mul(clamp(t, float(0), float(1)))));
              const strip = t.greaterThanEqual(0).and(t.lessThanEqual(1)).and(off.lessThan(b.x));
              const disc = length(site.sub(a.xy)).lessThan(b.x);
              Discard(select(b.y.greaterThan(0.5), disc, strip));
            });
          });
        });
      });
      if (kind === "wire") return vec4(light.ink, 1);
      const lk = texture(look, vUv);
      const n = normalize(vNormal);
      // The mesh sits at the origin with the eye there, so the world position is the camera-relative point.
      const p = positionWorld;
      const lit = light.lit(lk.xyz, n, p, vShade.x, vShade.y);
      return vec4(light.seen(lit, p), 1);
    })();
    return m;
  };
  const mats = { true: makeMaterial("true"), wire: makeMaterial("wire") };
  const meshes: Mesh[] = [];
  for (let k = 0; k < levels; k++) {
    const mesh = new Mesh(geom, mats.true);
    mesh.frustumCulled = false;
    mesh.userData.level = k;
    // Coarser first; the depth test sorts the rest (finer squares are cut out of coarser ones, so nothing overlaps).
    mesh.renderOrder = 10 + k;
    meshes.push(mesh);
    group.add(mesh);
  }

  const uploaded = new Int32Array(levels).fill(-1);
  let lookVersion = -1;
  return {
    group,
    place(c, f, budget = 0) {
      const above = f.eye[2] - (Number.isFinite(c.heightAt(f.eye[0], f.eye[1])) ? c.heightAt(f.eye[0], f.eye[1]) : f.eye[2]);
      const want = finestFor(c, above);
      const baked = c.update(f.eye[0], f.eye[1], want, budget);
      let finest = -1;
      for (let k = 0; k <= want && c.levels[k]!.filled; k++) finest = k;
      uEyeXY.value.set(f.eye[0], f.eye[1]);
      uR.value = f.radius_m;
      uSun.value.set(f.sun[0], f.sun[1], f.sun[2]);
      uSunR.value = f.sun_radius;
      const holes = c.s.holes?.length ? holesNear([{ holes: c.s.holes }], f.eye[0], f.eye[1], MAX_GROUND_HOLES) : [];
      uHoles.value = holes.length;
      holes.forEach((h, i) => {
        (uHoleA.array[i] as Vector4).set(h.ax, h.ay, h.bx, h.by);
        (uHoleB.array[i] as Vector4).set(h.half, h.ax === h.bx && h.ay === h.by ? 1 : 0, Math.hypot(h.bx - h.ax, h.by - h.ay) / 2 + h.half + 0.01, 0);
      });
      const all = c.s.holes ?? [];
      const key = all.length ? `${all.length}|${all[0]!.ax}|${all[0]!.ay}|${all[all.length - 1]!.bx}|${all[all.length - 1]!.by}` : "";
      if (key !== maskKey) {
        maskKey = key;
        const b = holeMaskOf(all, maskData);
        uHoleBox.value.set(b[0], b[1], b[2], b[3]);
        holeMask.needsUpdate = true;
      }
      const L0 = c.levels[0]!;
      if (L0.version !== lookVersion && L0.filled) {
        lookVersion = L0.version;
        for (let i = 0; i < n * n * 4; i++) lookData[i] = DataUtils.toHalfFloat(c.look[i]!);
        look.needsUpdate = true;
      }
      const data = heights.image.data as Float32Array;
      let dirty = false;
      const places = [];
      for (let k = 0; k < levels; k++) {
        const L = c.levels[k]!;
        const on = k <= finest;
        meshes[k]!.visible = on && f.look !== "3d";
        meshes[k]!.material = f.look === "wireframe" ? mats.wire : mats.true;
        if (f.look === "wireframe" && mats.wire.blending !== (f.wire === "vector" ? AdditiveBlending : NormalBlending)) ((mats.wire.blending = f.wire === "vector" ? AdditiveBlending : NormalBlending), (mats.wire.transparent = f.wire === "vector"), (mats.wire.needsUpdate = true));
        if (!on) {
          places.push(null);
          continue;
        }
        const p = levelPlace(c, k, f.eye[0], f.eye[1]);
        places.push(p);
        if (uploaded[k] !== L.version) {
          uploaded[k] = L.version;
          const off = k * n * n;
          for (let j = 0; j < n * n; j++) data[off + j] = L.h[j]! + L.lf[j]! - p.base;
          for (const [j, d] of c.cutsFor(k)) data[off + j] = data[off + j]! - d;
          heights.addLayerUpdate(k);
          dirty = true;
        }
      }
      if (dirty) heights.needsUpdate = true;
      for (let k = 0; k < levels; k++) {
        const p = places[k];
        const o = k * PARAMS * 4;
        if (!p) {
          paramData[o + 3] = 0;
          continue;
        }
        const L = c.levels[k]!;
        const mod = (a: number) => ((a % n) + n) % n;
        paramData.set([p.a[0], p.a[1], p.base - f.eye[2], 1], o);
        paramData.set(p.J, o + 4);
        paramData.set([p.Hx[0], p.Hx[1], p.Hx[2], p.Hy[0]], o + 8);
        paramData.set([p.Hy[1], p.Hy[2], mod(L.ox), mod(L.oy)], o + 12);
        // The finer level's square in this level's node offsets (empty when the finer level is not drawn).
        const F = k + 1 <= finest ? c.levels[k + 1]! : null;
        if (F) paramData.set([F.ox / 2 - p.cx, F.oy / 2 - p.cy, (F.ox + n - 1) / 2 - p.cx, (F.oy + n - 1) / 2 - p.cy], o + 16);
        else paramData.set([1e9, 1e9, -1e9, -1e9], o + 16);
        const Pl = k > 0 ? c.levels[k - 1]! : null;
        const pp = k > 0 ? places[k - 1]! : null;
        paramData.set(Pl ? [L.ox / 2 - Pl.ox, L.oy / 2 - Pl.oy, mod(Pl.ox), mod(Pl.oy)] : [0, 0, 0, 0], o + 20);
        paramData.set(p.Jinv, o + 24);
        // Level-0 look: the node (0, 0) of this level in level-0 node numbers, wrapped like level 0's texture.
        const s = 2 ** -k;
        paramData.set([L.ox * s - L0.ox + mod(L0.ox), L.oy * s - L0.oy + mod(L0.oy), s, c.spacing(k)], o + 28);
        paramData.set([pp ? pp.base - p.base : 0, Pl ? 1 : 0, 0, 0], o + 32);
      }
      params.needsUpdate = true;
      const drawn = finest + 1;
      return { finest, drawn, triangles: drawn * (n - 1) * (n - 1) * 2, baked };
    },
    dispose() {
      geom.dispose();
      heights.dispose();
      look.dispose();
      params.dispose();
      mats.true.dispose();
      mats.wire.dispose();
    },
  };
}

/** Texels on a side of the hole mask (gpu-ground's coarse "a hole may be here" lookup). */
const HOLE_MASK = 512;

/**
 * Marks, in an RGBA mask of HOLE_MASK texels a side over the box round `holes`, every texel a hole comes within
 * (conservatively: within half a texel's diagonal); returns the box (min x, min y, max x, max y), empty if none.
 */
export function holeMaskOf(holes: readonly { ax: number; ay: number; bx: number; by: number; half: number }[], out: Uint8Array): [number, number, number, number] {
  out.fill(0);
  if (!holes.length) return [0, 0, -1, -1];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const h of holes) {
    x0 = Math.min(x0, h.ax - h.half, h.bx - h.half);
    y0 = Math.min(y0, h.ay - h.half, h.by - h.half);
    x1 = Math.max(x1, h.ax + h.half, h.bx + h.half);
    y1 = Math.max(y1, h.ay + h.half, h.by + h.half);
  }
  const tx = Math.max(1e-6, (x1 - x0) / HOLE_MASK);
  const ty = Math.max(1e-6, (y1 - y0) / HOLE_MASK);
  const pad = 0.75 * Math.hypot(tx, ty);
  for (const h of holes) {
    const ex = h.bx - h.ax;
    const ey = h.by - h.ay;
    const l2 = ex * ex + ey * ey;
    const r = h.half + pad;
    const i0 = Math.max(0, Math.floor((Math.min(h.ax, h.bx) - r - x0) / tx));
    const i1 = Math.min(HOLE_MASK - 1, Math.floor((Math.max(h.ax, h.bx) + r - x0) / tx));
    const j0 = Math.max(0, Math.floor((Math.min(h.ay, h.by) - r - y0) / ty));
    const j1 = Math.min(HOLE_MASK - 1, Math.floor((Math.max(h.ay, h.by) + r - y0) / ty));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * tx - h.ax;
        const py = y0 + (j + 0.5) * ty - h.ay;
        const t = l2 > 0 ? Math.max(0, Math.min(1, (px * ex + py * ey) / l2)) : 0;
        if (Math.hypot(px - t * ex, py - t * ey) <= r) out[(j * HOLE_MASK + i) * 4] = 255;
      }
  }
  return [x0, y0, x1, y1];
}
