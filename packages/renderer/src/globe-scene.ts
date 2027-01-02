// One world on its own (world stage step C): the Body globe, the players' orbit view, the card's globe without True
// and a photograph hand the stage this scene, so they draw through the one world layer (gpu.ts) the system view uses.
//
// Two looks, by the recipe's relief lighting:
// - "physical" (True colour): the world as True draws it everywhere else: its ground baked from the kernel's tiles at
//   their true slopes (texture-ladder.ts), its air as the same lit shell (gpu-air-shell.ts), its aurora, lit by the
//   star from the recipe's lamp direction, through the shared finish at the recipe's exposure.
// - "display" (the survey looks, a time lapse's colouring, today's weather): the prepared surface's own colours and
//   relief normals on a cube-sphere mesh, shaded in display values as the canvas tier shades them (surface.ts `lit`),
//   with the graticule over it. So a chart on the GPU matches its canvas form.
//
// The camera looks straight on (orthographic) from three radii out, the globe at unit size: only small numbers reach
// the GPU (rendering rule 3). Presentation only: nothing here reaches the kernel or the state hash.
import { cubeDirection, SURFACE_COVERS, topHeight, type Grade, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { lightDir, lookup, viewRotation, type Prepared } from "./surface.ts";
import type { Plan } from "./recipe.ts";
import type { GpuItem, GpuRing } from "./gpu.ts";
import type { Vec3 } from "./frames.ts";
import type { StageCamera } from "./stage/project.ts";
import type { StageScene } from "./stage/stage.ts";
import { equirect, type TrueTexture } from "./true-look.ts";
import { composeFaces, type Composite, type FacePicture } from "./texture-ladder.ts";
import { airLuts, airShapeOf, type AirLuts, type AirShape } from "./air-luts.ts";
import type { Air } from "./atmosphere.ts";
import type { AuroraDraw } from "./aurora.ts";
import { trueLook, type TrueBody } from "./true-body.ts";
import { globeWire, type GlobeWire } from "./globe-wire.ts";
import type { WireLook } from "./wire-look.ts";

/** What the globe level draws this frame. */
export interface GlobeLook {
  /** The surface shown (the prepared tiles, or a time lapse's, weather's or face's colouring of them). */
  shown: Prepared;
  plan: Plan;
  /** The view's turn, degrees. */
  lon: number;
  lat: number;
  /** The world's air (atmosphere.ts `air` of its facts) and radius; null: none. */
  air: { air: Air; radius_m: number } | null;
  /** The aurora exposed for this frame (aurora.ts `exposeAurora`); null: none. */
  aurora: AuroraDraw | null;
  /** A small body's lump (small-body.ts `smallBodyShape`); null: a sphere. */
  shape: { key: string; at: (d: [number, number, number]) => number } | null;
  /**
   * True: the world as the shared store has it (views/body true-store.ts: its stained and finer ground, clouds, air,
   * rings, shape), the same look the system view and the card's globe wear, so they are one picture. Absent or null:
   * worn from the prepared tiles.
   */
  stored?: Omit<TrueBody, "pole"> | null;
  /**
   * Wireframe (WF2): the globe in the viewer's look (wire-look.ts), its coasts and height contours over it
   * (globe-wire.ts), in the view's inks. Absent or null: the recipe's picture.
   */
  wire?: { look: WireLook; line: string; ground: string; coast: string; faint: string } | null;
  /** The camera's brightness over the recipe's exposure (ui-contract camera.ts `exposureScale`); absent: 1. */
  exposure_scale?: number;
  /** The camera's contrast and filter (grade.ts). */
  grade?: Grade | null;
}

/**
 * The store's look under a surface the view wears itself (a time lapse, the weather or a face): the world's own shape,
 * rings and air stay (a giant wearing its face keeps its rings and its flattening), but the ground and clouds are the
 * worn picture's, never the store's under them. Dropping the whole look lost Saturn's rings (7 Dec 2026).
 */
export function underWorn(s: Omit<TrueBody, "pole"> | null | undefined): Omit<TrueBody, "pole"> | null {
  if (!s) return null;
  const { surface: _s, clouds: _c, cloudsNext: _n, cloudsAt_s: _a, flow: _f, roll: _r, ...rest } = s;
  return rest;
}

/** The camera's distance in globe radii. */
const EYE = 3;
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** The globe's own axes in the camera's frame for a turn (surface.ts `viewRotation`: the columns of its rows). */
export function globeFrame(lon: number, lat: number): [Vec3, Vec3, Vec3] {
  const r = viewRotation(lon, lat).rows;
  return [
    [r[0][0], r[1][0], r[2][0]],
    [r[0][1], r[1][1], r[2][1]],
    [r[0][2], r[1][2], r[2][2]],
  ];
}

// Built once a surface: the chart mesh (by grid and lump), the True picture, the air's tables.
const meshes = new WeakMap<Prepared, Map<string, NonNullable<GpuItem["mesh"]> & { colours: Float32Array }>>();
const pictures = new WeakMap<Prepared, TrueTexture>();
const airs = new Map<string, { shape: AirShape; luts: AirLuts }>();
let ids = new WeakMap<object, number>();
let nextId = 1;
const idOf = (o: object) => ids.get(o) ?? (ids.set(o, nextId), nextId++);

/** The cube-sphere mesh of a prepared surface: its colours (display values 0..1) and relief normals, displaced to a lump. */
export function chartMesh(p: Prepared, grid: number, shape: GlobeLook["shape"]): NonNullable<GpuItem["mesh"]> & { colours: Float32Array } {
  let byKey = meshes.get(p);
  if (!byKey) meshes.set(p, (byKey = new Map()));
  const key = `${grid}|${shape?.key ?? ""}`;
  const hit = byKey.get(key);
  if (hit) return hit;
  const G = grid;
  const per = (G + 1) * (G + 1);
  const pos = new Float32Array(6 * per * 3);
  const col = new Float32Array(6 * per * 3);
  const nor = new Float32Array(6 * per * 3);
  const idx = new Uint32Array(6 * G * G * 6);
  let q = 0;
  for (let f = 0; f < 6; f++) {
    for (let j = 0; j <= G; j++) {
      for (let i = 0; i <= G; i++) {
        const u = -1 + (2 * i) / G;
        const v = -1 + (2 * j) / G;
        const d = cubeDirection(f, u, v);
        const o = (f * per + j * (G + 1) + i) * 3;
        pos.set(d, o);
        // Nudged inward so edge vertices take their own face's sample.
        const s = lookup(p, cubeDirection(f, u * 0.9999, v * 0.9999));
        if (s) {
          col[o] = s.f.rgb[s.k * 3]! / 255;
          col[o + 1] = s.f.rgb[s.k * 3 + 1]! / 255;
          col[o + 2] = s.f.rgb[s.k * 3 + 2]! / 255;
          nor.set(s.f.normal.subarray(s.k * 3, s.k * 3 + 3), o);
        } else {
          col.fill(40 / 255, o, o + 3);
          nor.set(d, o);
        }
      }
    }
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) {
        const a = f * per + j * (G + 1) + i;
        const c = a + G + 1;
        idx.set([a, a + 1, c + 1, a, c + 1, c], q);
        q += 6;
      }
    }
  }
  if (shape) {
    // Displaced to the lump; normals from the displaced faces, tilted by the tiles' own relief (their departure from
    // the sphere's radial direction).
    const radial = pos.slice();
    for (let v = 0; v < pos.length; v += 3) {
      const k = shape.at([radial[v]!, radial[v + 1]!, radial[v + 2]!]);
      for (let x = 0; x < 3; x++) pos[v + x] = radial[v + x]! * k;
    }
    const geo = new Float32Array(pos.length);
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t]! * 3, idx[t + 1]! * 3, idx[t + 2]! * 3];
      const e1 = [pos[b]! - pos[a]!, pos[b + 1]! - pos[a + 1]!, pos[b + 2]! - pos[a + 2]!];
      const e2 = [pos[c]! - pos[a]!, pos[c + 1]! - pos[a + 1]!, pos[c + 2]! - pos[a + 2]!];
      const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
      for (const w of [a, b, c]) for (let x = 0; x < 3; x++) geo[w + x] = geo[w + x]! + n[x]!;
    }
    for (let v = 0; v < pos.length; v += 3) {
      const l = Math.hypot(geo[v]!, geo[v + 1]!, geo[v + 2]!) || 1;
      const out = geo[v]! * radial[v]! + geo[v + 1]! * radial[v + 1]! + geo[v + 2]! * radial[v + 2]! < 0 ? -1 : 1;
      const n = [0, 1, 2].map((x) => (out * geo[v + x]!) / l + (nor[v + x]! - radial[v + x]!));
      const m = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
      for (let x = 0; x < 3; x++) nor[v + x] = n[x]! / m;
    }
  }
  const mesh = { key: `globe:${idOf(p)}:${key}`, positions: pos, normals: nor, index: idx, colours: col };
  byKey.set(key, mesh);
  return mesh;
}

/**
 * The surface as True wears it: the flat picture for the plain fallback and the face pictures the GPU bakes. Both come
 * from the colours shown: a surface worn with a face, weather or a time lapse (`Prepared.worn`) bakes its faces from
 * those colours, never from the tiles under them (a giant's tiles are its grey cloud; its colour is the face).
 */
export function picture(p: Prepared): TrueTexture {
  let t = pictures.get(p);
  if (!t) {
    const tiles = p.globe.filter((x): x is NonNullable<typeof x> => !!x);
    const faces = !tiles.length ? null : p.worn ? wornFaces(p, tiles) : composeFaces(tiles);
    pictures.set(p, (t = { ...equirect(p), ...(faces ? { faces } : {}) }));
  }
  return t;
}

/** Face pictures from a worn surface's own colours, one texel a sample; heights from the tiles only where it keeps their relief. */
function wornFaces(p: Prepared, tiles: readonly SurfaceTile[]): Composite {
  const relief = p.worn === "relief";
  const faces = p.faces.map((f): FacePicture | null => {
    if (!f) return null;
    const n = f.s;
    const height_m = new Float32Array(n * n);
    const rgba = new Uint8Array(n * n * 4);
    let any = false;
    for (let k = 0; k < n * n; k++) for (let ch = 0; ch < 3; ch++) rgba[k * 4 + ch] = f.rgb[k * 3 + ch]!;
    if (relief)
      for (let k = 0; k < n * n; k++) {
        const cover = SURFACE_COVERS[f.cover[k]!] ?? "none";
        const wet = cover !== "none" && cover !== "ice";
        rgba[k * 4 + 3] = wet ? 255 : 0;
        any ||= wet;
        height_m[k] = topHeight(f.tile, k);
      }
    return { n, rgba, height_m, wet: any, level: 0 };
  });
  const t = tiles.find((x) => x.spacing_m > 0);
  // No tiles kept: finer ground laid over it (texture-ladder.ts `withFiner`) would hide what it wears.
  return { faces, signature: `worn:${idOf(p)}`, radius_m: t ? (t.spacing_m * t.samples * (1 << t.key.level)) / (Math.PI / 2) : 0, tiles: [] };
}

function airOf(a: { air: Air; radius_m: number }, thickness: number): { key: string; shape: AirShape; luts: AirLuts } {
  // Drawn thicker (the recipe's choice, said in the air note): fewer scatterers per metre over a taller column.
  const k = Math.max(1, thickness);
  const rayleigh = a.air.rayleigh_m.map((b) => b / k) as [number, number, number];
  const absorb = a.air.absorb_m?.map((x) => x / k) as [number, number, number] | undefined;
  const bands = a.air.absorb_bands_m?.map((b) => b.map((x) => x / k)) as [number[], number[], number[]] | undefined;
  const key = `air:${rayleigh.join(",")}|${absorb?.join(",") ?? ""}|${a.air.scale_height_m * k}|${a.radius_m}`;
  let e = airs.get(key);
  if (!e) {
    const shape = airShapeOf({ rayleigh_m: rayleigh, scale_height_m: a.air.scale_height_m * k, ...(absorb ? { absorb_m: absorb } : {}), ...(bands ? { absorb_bands_m: bands } : {}) }, a.radius_m);
    e = { shape, luts: airLuts(shape) };
    if (airs.size > 16) airs.delete(airs.keys().next().value!);
    airs.set(key, e);
  }
  return { key, ...e };
}

/** The graticule as lines round the unit globe, turned with it (spacing in degrees). */
function graticule(frame: [Vec3, Vec3, Vec3], spacing: number, opacity: number): GpuRing[] {
  const r = 1.003;
  const seg = 96;
  const s = (Math.max(1, spacing) * Math.PI) / 180;
  const at = (la: number, lo: number): Vec3 => {
    const b: Vec3 = [r * Math.cos(la) * Math.cos(lo), r * Math.cos(la) * Math.sin(lo), r * Math.sin(la)];
    return [
      frame[0][0] * b[0] + frame[1][0] * b[1] + frame[2][0] * b[2],
      frame[0][1] * b[0] + frame[1][1] * b[1] + frame[2][1] * b[2],
      frame[0][2] * b[0] + frame[1][2] * b[1] + frame[2][2] * b[2] - EYE,
    ];
  };
  const out: GpuRing[] = [];
  for (let la = -Math.PI / 2 + s; la < Math.PI / 2 - 1e-6; la += s) out.push({ points: Array.from({ length: seg + 1 }, (_, q) => at(la, (q / seg) * 2 * Math.PI)), colour: "#ffffff", opacity });
  for (let lo = 0; lo < 2 * Math.PI - 1e-6; lo += s) out.push({ points: Array.from({ length: seg / 2 + 1 }, (_, q) => at(-Math.PI / 2 + (q / (seg / 2)) * Math.PI, lo)), colour: "#ffffff", opacity });
  return out;
}

// Built once a surface: its coasts and contours.
const wires = new WeakMap<Prepared, GlobeWire>();

/** Unit-globe segments (x, y, z pairs) turned to the view and set at the globe's place: one two-point line each. */
function segmentsSeen(seg: Float32Array, frame: [Vec3, Vec3, Vec3]): Vec3[][] {
  const out: Vec3[][] = [];
  const at = (k: number): Vec3 => {
    const x = seg[k]!;
    const y = seg[k + 1]!;
    const z = seg[k + 2]!;
    return [frame[0][0] * x + frame[1][0] * y + frame[2][0] * z, frame[0][1] * x + frame[1][1] * y + frame[2][1] * z, frame[0][2] * x + frame[1][2] * y + frame[2][2] * z - EYE];
  };
  for (let k = 0; k + 5 < seg.length; k += 6) out.push([at(k), at(k + 3)]);
  return out;
}

/**
 * Wireframe: the globe (or the lump) as facets in the viewer's look, turned by the view, with its coasts in the
 * accent ink and its height contours faint. Heights never raise the globe: relief shows as contours, as on a map.
 */
function wireScene(g: GlobeLook, w: NonNullable<GlobeLook["wire"]>): { scene: StageScene; camera: StageCamera } {
  const frame = globeFrame(g.lon, g.lat);
  const rel: Vec3 = [0, 0, -EYE];
  const item: GpuItem = { id: "globe", rel, radius: 1, colour: w.line, frame };
  if (g.shape) {
    const m = chartMesh(g.shown, 16, g.shape);
    item.mesh = { key: `wire:${m.key}`, positions: m.positions, normals: m.normals, index: m.index };
  }
  let gw = wires.get(g.shown);
  if (!gw) wires.set(g.shown, (gw = globeWire(g.shown)));
  // A lump's surface is not the unit globe: its coasts and contours would float off it, so it shows its facets alone.
  const lines = g.shape
    ? []
    : [
        { lines: segmentsSeen(gw.contours, frame), colour: w.faint, spots: "none" as const },
        { lines: segmentsSeen(gw.coast, frame), colour: w.coast, spots: "none" as const },
      ];
  // The HUD's Grid (design 19.2) over the lines too, where the plan carries the graticule.
  const grat = g.plan.passes.find((x) => x.pass === "graticule")?.params;
  const rings = grat ? graticule(frame, num(grat.spacing_deg, 30), num(grat.opacity, 0.3)).map((r) => ({ ...r, colour: w.faint })) : [];
  const scene: StageScene = { look: "lines", items: [item], rings, ground: w.ground, wire: { look: w.look, line: w.line, light: [-0.6, 0.5, 0.9], lines } };
  return { scene, camera: { forward: [0, 0, -1], up: [0, 1, 0], fovY: 0.5, ortho: { width: 2.04, height: 2.04, near: 0.1, far: 10 } } };
}

/** The scene and camera for one world on its own. */
export function globeScene(g: GlobeLook): { scene: StageScene; camera: StageCamera } {
  if (g.wire) return wireScene(g, g.wire);
  const relief = g.plan.passes.find((x) => x.pass === "relief-globe")?.params ?? {};
  const grat = g.plan.passes.find((x) => x.pass === "graticule")?.params;
  const atm = g.plan.passes.find((x) => x.pass === "atmosphere")?.params;
  const lamp = lightDir(num(relief.sun_azimuth_deg, 315), num(relief.sun_elevation_deg, 40)) as Vec3;
  const frame = globeFrame(g.lon, g.lat);
  const rel: Vec3 = [0, 0, -EYE];
  const physical = relief.lighting === "physical";
  const mean = (() => {
    const t = physical ? picture(g.shown) : null;
    const m = t?.mean ?? [128, 128, 128];
    return `rgb(${m[0]}, ${m[1]}, ${m[2]})`;
  })();
  const item: GpuItem = { id: "globe", rel, radius: 1, colour: mean, frame };
  let top = 1;
  if (physical && g.stored) {
    // The store's look, turned to this view: its pole is the globe's.
    // With no stored ground yet (only its rings known), the tiles this view prepared, as below.
    const l = trueLook({ ...g.stored, surface: g.stored.surface ?? picture(g.shown), pole: frame[2] });
    Object.assign(item, l, { id: "globe", rel, radius: 1, frame });
    if (!l.air && atm && g.air) item.air = airOf(g.air, num(atm.thickness, 1));
    if (item.air) top = Math.max(top, (1 + 10 * item.air.shape.scale_height) * 1.01);
    if (l.rings) top = Math.max(top, l.rings.outer * 1.01);
    for (const p of l.eruptions?.draw.plumes ?? []) top = Math.max(top, (1 + p.height) * 1.01);
    if (g.aurora) {
      item.aurora = { key: `aurora:${g.aurora.layers.length}|${g.aurora.top}`, draw: g.aurora, pole: frame[2] };
      top = Math.max(top, g.aurora.top * 1.01);
    }
  } else if (physical) {
    const t = picture(g.shown);
    if (g.shape) {
      // A lump wears the flat picture on its own shape (the baked faces assume a sphere).
      const m = chartMesh(g.shown, 64, g.shape);
      item.mesh = { key: m.key, positions: m.positions, normals: m.normals, index: m.index, uvs: lumpUvs(m) };
      item.surface = { key: `globe-flat:${idOf(g.shown)}`, texture: { ...t, faces: undefined } as TrueTexture };
    } else item.surface = { key: `globe:${idOf(g.shown)}`, texture: t };
    if (atm && g.air) {
      const a = airOf(g.air, num(atm.thickness, 1));
      item.air = a;
      top = Math.max(top, (1 + 10 * a.shape.scale_height) * 1.01);
    }
    if (g.aurora) {
      item.aurora = { key: `aurora:${g.aurora.layers.length}|${g.aurora.top}`, draw: g.aurora, pole: frame[2] };
      top = Math.max(top, g.aurora.top * 1.01);
    }
  } else {
    const m = chartMesh(g.shown, Math.round(num(relief.grid, 128)), g.shape);
    item.mesh = { key: m.key, positions: m.positions, normals: m.normals, index: m.index };
    item.chart = { key: m.key, colours: m.colours, lamp, shade: num(relief.shade, 0.8), ambient: num(relief.ambient, 0.16) };
  }
  // A chart draws a ringed world's bands as their edges in the ring plane (the globe's equator), the whole system framed.
  const bands = !physical && g.stored?.rings && g.stored.radius_m ? g.stored.rings : null;
  const ringLines: GpuRing[] = [];
  if (bands && g.stored?.radius_m) {
    const R = g.stored.radius_m;
    const circle = (r: number): Vec3[] =>
      Array.from({ length: 129 }, (_, q) => {
        const t = (q / 128) * 2 * Math.PI;
        const c = Math.cos(t) * r;
        const d = Math.sin(t) * r;
        return [frame[0][0] * c + frame[1][0] * d, frame[0][1] * c + frame[1][1] * d, frame[0][2] * c + frame[1][2] * d - EYE];
      });
    for (const b of bands) {
      ringLines.push({ points: circle(b.inner_m / R), colour: "#ffffff", opacity: 0.6 }, { points: circle(b.outer_m / R), colour: "#ffffff", opacity: 0.6 });
      top = Math.max(top, (b.outer_m / R) * 1.01);
    }
  }
  const scene: StageScene = {
    look: physical ? "true" : "shaded",
    items: [item],
    rings: [...(grat ? graticule(frame, num(grat.spacing_deg, 30), num(grat.opacity, 0.3)) : []), ...ringLines],
    ground: "#000000",
    clear: true,
    ...(physical ? { light: { from: lamp }, finish: { exposure: num(atm?.exposure, 1) * (g.exposure_scale ?? 1), glare: false, ...(g.grade ? { grade: g.grade } : {}) } } : {}),
  };
  const camera: StageCamera = { forward: [0, 0, -1], up: [0, 1, 0], fovY: 0.5, ortho: { width: 2 * top, height: 2 * top, near: 0.1, far: 10 } };
  return { scene, camera };
}

/** Equirectangular texture co-ordinates for a lump's vertices from their direction (true-look.ts `equirect`'s layout). */
const uvCache = new WeakMap<object, Float32Array>();
function lumpUvs(m: { positions: Float32Array }): Float32Array {
  let uv = uvCache.get(m);
  if (uv) return uv;
  const p = m.positions;
  uv = new Float32Array((p.length / 3) * 2);
  for (let v = 0, w = 0; v < p.length; v += 3, w += 2) {
    const l = Math.hypot(p[v]!, p[v + 1]!, p[v + 2]!) || 1;
    const x = p[v]! / l;
    const y = p[v + 1]! / l;
    const z = p[v + 2]! / l;
    // equirect: pixel u looks along (-cos 2πu sin θ, -sin 2πu sin θ, cos θ), row 0 at the south pole.
    let u = Math.atan2(-y, -x) / (2 * Math.PI);
    if (u < 0) u += 1;
    uv[w] = u;
    uv[w + 1] = 1 - Math.acos(Math.max(-1, Math.min(1, z))) / Math.PI;
  }
  uvCache.set(m, uv);
  return uv;
}

/** Forget the surfaces' ids (tests). */
export function resetGlobeScene(): void {
  ids = new WeakMap();
  airs.clear();
}
