// A landed craft's livery (belly-lander.ts `Livery`) as nodes: its plate's and tiles' own textures from the material library
// (YD9), the air's soot crept up from the belly, painted bands and a stencilled number. Colour only: the ground view lights it.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RedFormat, type Texture } from "three";
import { attribute, clamp, float, fract, fwidth, mix, smoothstep, texture, vec2, vec3 } from "three/tsl";
import type { Cover, Livery } from "./belly-lander.ts";
import { hullState, materialColour, materialLook, type HullIs, type SurfaceLook } from "./materials/gpu-material.ts";
import { USUAL_WEAR } from "./materials/plating.ts";
import { hexToLinear, type Library } from "./materials/library.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Stencil digits, five wide and seven high, a row a string. */
const DIGITS: Record<string, string[]> = {
  "0": ["01110", "11011", "11011", "11011", "11011", "11011", "01110"],
  "1": ["00110", "01110", "00110", "00110", "00110", "00110", "01111"],
  "2": ["11110", "00011", "00011", "01110", "11000", "11000", "11111"],
  "3": ["11110", "00011", "00011", "01110", "00011", "00011", "11110"],
  "4": ["11011", "11011", "11011", "11111", "00011", "00011", "00011"],
  "5": ["11111", "11000", "11110", "00011", "00011", "00011", "11110"],
  "6": ["01110", "11000", "11110", "11011", "11011", "11011", "01110"],
  "7": ["11111", "00011", "00011", "00110", "00110", "01100", "01100"],
  "8": ["01110", "11011", "11011", "01110", "11011", "11011", "01110"],
  "9": ["01110", "11011", "11011", "01111", "00011", "00011", "01110"],
};
const DOT = 8;

/** The digits as a picture, white where they are painted, with a clear edge round them; and how wide it is for its height. */
export function stencil(digits: string): { data: Uint8Array; w: number; h: number } {
  const rows = [...digits].map((d) => DIGITS[d]).filter((r) => r !== undefined);
  const [cw, ch] = [Math.max(1, rows.length * 6 + 1), 9];
  const [w, h] = [cw * DOT, ch * DOT];
  const data = new Uint8Array(w * h);
  rows.forEach((r, i) =>
    r.forEach((line, y) =>
      [...line].forEach((c, x) => {
        if (c !== "1") return;
        // Rows run down the page; the picture's run up.
        for (let j = 0; j < DOT; j++) data.fill(255, ((ch - 2 - y) * DOT + j) * w + (1 + i * 6 + x) * DOT, ((ch - 2 - y) * DOT + j) * w + (2 + i * 6 + x) * DOT);
      }),
    ),
  );
  return { data, w, h };
}

/** What a standard livery is fitted to: a craft's painted plate in its own frame (x along it, z up its back), metres. */
export interface PaintedPlate {
  positions: ArrayLike<number>;
  normals: ArrayLike<number>;
  indices: ArrayLike<number>;
  /** How light its paint is, 0 to 1: its number is dark on light paint and light on dark. */
  albedo?: number;
}
/** A craft on its feet with its belly down, or on its tail with its nose up. */
export type Stance = "belly" | "tail";

/** Fleet colours: one a craft, drawn from its name. */
const FLEET = ["#B8421F", "#C98A1E", "#2F5E86", "#4C6B45", "#7A2E2E", "#C7C3B4"];
/** How far up the soot has crept, as a share of the craft's height (fudge register, JD4-soot). */
const SOOT_SHARE = 0.3;

/**
 * The livery of any craft that comes down through air (Alex, 25 Dec 2026): armour plate, heat tiles, soot from the hot
 * side, one fleet colour with a warning stripe, and a number, placed on the longest stretch of its side near its full
 * width. Its colour and number come from its name, so a ship keeps them; `own` (a design's `look`) wins field by field.
 */
export function standardLivery(name: string, plate: PaintedPlate, stance: Stance, own: Livery = {}): Livery {
  let key = 2166136261;
  for (const ch of name) key = Math.imul(key ^ ch.codePointAt(0)!, 16777619) >>> 0;
  const base: Livery = { plate: "armour-plate", tiles: "armour-tiles" };
  const { positions: p, normals: n, indices: f } = plate;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const i of Array.from(f)) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k]!, p[3 * i + k]!)), (hi[k] = Math.max(hi[k]!, p[3 * i + k]!));
  const long = hi[0]! - lo[0]!;
  if (!(long > 0)) return { ...base, ...own };
  const tall = stance === "belly" ? hi[2]! - lo[2]! : long;
  base.soot_m = SOOT_SHARE * tall;
  // How far out its side stands at each step along it.
  const STEPS = 32;
  const out = new Array<number>(STEPS).fill(0);
  for (let t = 0; t < f.length; t += 3) {
    const v = [f[t]!, f[t + 1]!, f[t + 2]!];
    if (v.some((i) => n[3 * i + 1]! > 0.7)) {
      const xs = v.map((i) => p[3 * i]!);
      const y = Math.max(...v.map((i) => p[3 * i + 1]!));
      for (let s = 0; s < STEPS; s++) {
        const x = lo[0]! + ((s + 0.5) / STEPS) * long;
        if (x >= Math.min(...xs) && x <= Math.max(...xs)) out[s] = Math.max(out[s]!, y);
      }
    }
  }
  const wide = Math.max(...out);
  let run: [number, number] = [0, 0];
  for (let s = 0, from = 0; s <= STEPS; s++) {
    if (s < STEPS && out[s]! >= 0.8 * wide && wide > 0) continue;
    if (s - from > run[1] - run[0]) run = [from, s];
    from = s + 1;
  }
  const [a, b] = run.map((s) => lo[0]! + (s / STEPS) * long) as [number, number];
  if (b > a) {
    const colour = FLEET[key % FLEET.length]!;
    const run_m = b - a;
    // On its tail the number stands across the hull; on its belly it runs along it. Two digits are about 1.4 times as wide as high.
    const high_m = stance === "tail" ? Math.min(0.3 * run_m, 0.75 * wide) : Math.min(0.3 * run_m, 0.35 * tall);
    base.bands = [
      { x: [b - 0.16 * run_m, b - 0.06 * run_m], colour },
      { x: [b - 0.2 * run_m, b - 0.17 * run_m], colour: "#C98A1E", stripes: true },
    ];
    const along = a + 0.52 * run_m;
    base.number = { digits: String(1 + ((key >>> 8) % 99)).padStart(2, "0"), at: [along, stance === "tail" ? (lo[2]! + hi[2]!) / 2 : lo[2]! + 0.6 * tall], high_m, colour: (plate.albedo ?? 0) > 0.25 ? "#23262A" : "#D8D4C6" };
  }
  return { ...base, ...own };
}

/** A craft that comes down through air works its hull harder than one that never leaves space. */
const FLOWN_WEAR = 0.5;
/** The state of a craft's hull: what its livery says, or what its work would leave it in. */
export function hullIs(name: string, l?: Livery): HullIs {
  return { name, wear: l?.wear ?? (l?.soot_m ? FLOWN_WEAR : USUAL_WEAR), ...(l?.fittings === false ? { fittings: false } : {}) };
}

/** What a livery's plate is made of when it is unpainted metal, which is lit as metal and not as paint; null: it is paint. */
export function bareMetal(library: Library | undefined, l: Livery | undefined): string | null {
  return l?.plate && library?.material(l.plate) && library.resolve(l.plate).metallic >= 0.3 ? l.plate : null;
}

export interface LiveryPaint {
  /** The same in two halves, for a drawing whose material lays its own plating and layers between them: the paint, and what lies over all. */
  under(cover: Cover, letter?: (c: N) => N): N;
  over(cover: Cover, c: N): N;
  /** The albedo of one cover, from the geometry's `tint`, `coord`, `place` and `facing`. `over`: more paint on it (a ship's name), under the wear. */
  albedo(cover: Cover, over?: (c: N) => N): N;
  /** The same for bare metal, with how it shines and which way it faces; null: this cover is paint, and `albedo` says it all. */
  metal(cover: Cover): (SurfaceLook & { colour: N }) | null;
  /** The share of the tiles' heat glow at a point: the gaps between them are the cooler. */
  hot(on?: N): N;
  /** Bare tiles at a point `on` a face, metres, over a colour of the caller's. */
  tiles(paint: N, on: N): N;
  dispose(): void;
}

/**
 * A livery over a craft whose hot side, its belly or its tail, lies at `foot_m` in its own frame. `scorched`: the
 * geometry also gives `scorch` (livery-marks.ts), and its engines have burnt the hull round them. `name`: whose hull it is.
 */
export function liveryPaint(library: Library | undefined, l: Livery, foot_m: number, o: { stance?: Stance; scorched?: boolean; name?: string } = {}): LiveryPaint {
  const { stance = "belly", scorched = false } = o;
  const hull = hullState(hullIs(o.name ?? "", l));
  const has = (id: string | undefined) => (id && library?.material(id) ? id : null);
  let stencilled: Texture | null = null;
  const coord: N = attribute("coord", "vec2");
  const place: N = attribute("place", "vec3");
  const facing: N = attribute("facing", "vec3");
  const between = (v: N, [a, b]: readonly [number, number]): N => {
    const e = fwidth(v).max(0.01);
    return smoothstep(float(a).sub(e), float(a).add(e), v).mul(float(1).sub(smoothstep(float(b).sub(e), float(b).add(e), v)));
  };
  const under = (cover: Cover, letter?: (c: N) => N): N => {
    let c: N = attribute("tint", "vec3");
    if (cover === "glass") return c;
    if (cover === "frames") return l.frames ? vec3(...hexToLinear(l.frames)) : c;
    if (cover === "plate") {
      for (const b of l.bands ?? []) {
        let on: N = float(1);
        if (b.x) on = on.mul(between(place.x, b.x));
        if (b.z) on = on.mul(between(place.z, b.z));
        const ink: N = vec3(...hexToLinear(b.colour));
        // Warning stripes: slanting black bars half a metre wide.
        const bar = b.stripes ? smoothstep(0.46, 0.54, fract(coord.x.add(coord.y)).sub(0.5).abs().mul(2)) : float(1);
        c = mix(c, mix(vec3(0.02, 0.02, 0.02), ink, bar), on);
      }
      if (l.number) {
        const s = stencil(l.number.digits);
        const map = new DataTexture(s.data, s.w, s.h, RedFormat);
        (map.colorSpace = NoColorSpace), (map.minFilter = LinearMipmapLinearFilter), (map.magFilter = LinearFilter), (map.generateMipmaps = true);
        (map.wrapS = map.wrapT = ClampToEdgeWrapping), (map.needsUpdate = true);
        stencilled = map;
        const wide = (l.number.high_m * s.w) / s.h;
        // Read from outside on either side: the ship's right is where y is less than nothing.
        const side = facing.y.sign();
        const [along, up]: [N, N] = [place.x.sub(l.number.at[0]), place.z.sub(l.number.at[1])];
        const uv = stance === "tail" ? vec2(up.mul(side).div(wide).add(0.5), along.div(l.number.high_m).add(0.5)) : vec2(along.mul(side.negate()).div(wide).add(0.5), up.div(l.number.high_m).add(0.5));
        c = mix(c, vec3(...hexToLinear(l.number.colour)), (texture(map, uv) as N).r.mul(smoothstep(0.5, 0.6, facing.y.abs())));
      }
    }
    return letter ? letter(c) : c;
  };
  const over = (cover: Cover, c: N): N => {
    if (cover === "plate" && (l.soot_m || scorched) && library?.texture("grime")) {
      // Soot thins with height, along a ragged edge drawn out the way the air goes.
      const ragged: N = materialColour(library, { id: "soot-edge", colour: [1, 1, 1], layers: [{ texture: "grime", scale: 1.5 }] }, vec3(1, 1, 1), coord.mul(vec2(0.35, 1))).x;
      const clean = (up: N): N => mix(float(0.22), float(1), clamp(smoothstep(0.1, 1.1, up.add(ragged.sub(0.6).mul(1.4))), 0, 1));
      if (l.soot_m) c = c.mul(clean((stance === "tail" ? place.x : place.z).sub(foot_m).div(l.soot_m)));
      if (scorched) c = c.mul(clean(float(1).sub(attribute("scorch", "float"))));
    }
    return c;
  };
  return {
    under,
    over,
    albedo(cover, letter) {
      const c = under(cover, letter);
      const id = cover === "plate" || cover === "tiles" ? has(cover === "plate" ? l.plate : l.tiles) : null;
      return over(cover, id && library ? materialColour(library, id, c, coord, hull) : c);
    },
    metal(cover) {
      const m = cover === "plate" ? bareMetal(library, l) : null;
      if (!m || !library) return null;
      const s = materialLook(library, m, under(cover), coord, hull);
      return { ...s, colour: over(cover, s.colour) };
    },
    hot(on = coord) {
      const id = has(l.tiles);
      return id && library ? materialColour(library, id, vec3(1, 1, 1), on).x.mul(0.7).add(0.3) : float(1);
    },
    tiles(paint, on) {
      const id = has(l.tiles);
      return id && library ? materialColour(library, id, paint, on) : paint;
    },
    dispose() {
      stencilled?.dispose();
      stencilled = null;
    },
  };
}
