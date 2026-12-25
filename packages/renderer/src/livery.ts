// A landed craft's livery (belly-lander.ts `Livery`) as nodes: its plate's and tiles' own textures from the material library
// (YD9), the air's soot crept up from the belly, painted bands and a stencilled number. Colour only: the ground view lights it.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RedFormat, type Texture } from "three";
import { attribute, clamp, float, fract, fwidth, mix, smoothstep, texture, vec2, vec3 } from "three/tsl";
import type { Cover, Livery } from "./belly-lander.ts";
import { materialColour } from "./materials/gpu-material.ts";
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

export interface LiveryPaint {
  /** The albedo of one cover, from the geometry's `tint`, `coord`, `place` and `normal`. */
  albedo(cover: Cover): N;
  /** The share of the tiles' heat glow at a point: the gaps between them are the cooler. */
  hot(): N;
  dispose(): void;
}

/** A livery over a craft whose belly lies at `belly_m` in its own frame. */
export function liveryPaint(library: Library | undefined, l: Livery, belly_m: number): LiveryPaint {
  const has = (id: string | undefined) => (id && library?.material(id) ? id : null);
  let stencilled: Texture | null = null;
  const coord: N = attribute("coord", "vec2");
  const place: N = attribute("place", "vec3");
  const facing: N = attribute("normal", "vec3");
  const between = (v: N, [a, b]: readonly [number, number]): N => {
    const e = fwidth(v).max(0.01);
    return smoothstep(float(a).sub(e), float(a).add(e), v).mul(float(1).sub(smoothstep(float(b).sub(e), float(b).add(e), v)));
  };
  return {
    albedo(cover) {
      let c: N = attribute("tint", "vec3");
      if (cover === "glass") return c;
      if (cover === "frames") return l.frames ? vec3(...hexToLinear(l.frames)) : c;
      const id = has(cover === "plate" ? l.plate : l.tiles);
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
          const uv = vec2(place.x.sub(l.number.at[0]).mul(side.negate()).div(wide).add(0.5), place.z.sub(l.number.at[1]).div(l.number.high_m).add(0.5));
          c = mix(c, vec3(...hexToLinear(l.number.colour)), (texture(map, uv) as N).r.mul(smoothstep(0.5, 0.6, facing.y.abs())));
        }
      }
      if (id && library) c = materialColour(library, id, c, coord);
      if (cover === "plate" && l.soot_m && library?.texture("grime")) {
        // Soot thins with height, along a ragged edge drawn out the way the air goes.
        const ragged = materialColour(library, { id: "soot-edge", colour: [1, 1, 1], layers: [{ texture: "grime", scale: 1.5 }] }, vec3(1, 1, 1), coord.mul(vec2(0.35, 1))).x;
        const up = place.z.sub(belly_m).div(l.soot_m).add(ragged.sub(0.6).mul(1.4));
        c = c.mul(mix(float(0.22), float(1), clamp(smoothstep(0.1, 1.1, up), 0, 1)));
      }
      return c;
    },
    hot() {
      const id = has(l.tiles);
      return id && library ? materialColour(library, id, vec3(1, 1, 1), coord).x.mul(0.7).add(0.3) : float(1);
    },
    dispose() {
      stencilled?.dispose();
      stencilled = null;
    },
  };
}
