// A ship's name as paint on the part that carries it, both sides: laid on the hull's own curve (round a drum, over a
// ball, flat on a flat side) and put on under the wear, so seams, chips, soot and char run over it as over any paint.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace } from "three";
import { asin, atan, clamp, mix, normalLocal, positionLocal, smoothstep, texture, vec2, vec3 } from "three/tsl";
import { hexToLinear } from "./materials/library.ts";
import { isEnvelope, type PlacedPart } from "./ship-build.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How a name lies on a part: over a ball, round a drum, or straight on a flat side. */
export type Lie = "ball" | "drum" | "flat";

export interface NameLay {
  lie: Lie;
  at: [number, number, number];
  down_m: number;
  r: number;
  wide_m: number;
  high_m: number;
  /** It hangs with its long axis up, so the name runs round it, not along it. */
  round?: boolean;
}

/** Where a name goes on its part and how big, metres (`down_m` below the part's middle): `aspect` is the lettering's width for its height. */
export function nameLay(host: PlacedPart, aspect: number): NameLay {
  const { length_m: L, radius_m: r, profile, solids, sides } = host.part.shape;
  // A body closed to a point at both ends is a ball.
  const closed = !!profile && profile[0]![1] < 0.1 && profile.at(-1)![1] < 0.1;
  // Round an envelope it runs a radius each way, 57 degrees.
  if (isEnvelope(host)) {
    const high = Math.min(0.62 * r, (2 * r) / aspect);
    return { lie: "ball", at: [host.x0 + L / 2, host.y, host.z], down_m: 0, r, wide_m: high * aspect, high_m: high, round: true };
  }
  const lie: Lie = solids || sides ? "flat" : closed ? "ball" : "drum";
  // On a ball it may run three quarters of a radius each way round before it turns out of sight.
  const room = lie === "ball" ? 1.5 * r : 0.7 * L;
  // Round a drum or a many-sided deck it hangs under the row of windows, which runs along the middle.
  const under = lie !== "ball" && !solids;
  const high_m = Math.min((under ? 0.4 : 0.5) * r, room / aspect);
  const at: [number, number, number] = host.c ? [...host.c] : [host.x0 + L / 2, host.y, host.z];
  return { lie, at, down_m: under ? 0.1 * r + high_m / 2 : 0, r, wide_m: high_m * aspect, high_m };
}

/** A name as lines of lettering: broken in two at the space nearest its middle where it has the height for them. */
export function nameLines(name: string, two: boolean): string[] {
  const text = name.trim().toUpperCase();
  if (!two || text.length < 9) return [text];
  const gaps = [...text.matchAll(/ /g)].map((m) => m.index).sort((a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2));
  return gaps.length ? [text.slice(0, gaps[0]).trim(), text.slice(gaps[0]).trim()] : [text];
}

/** The lettering, white on black. */
function nameSheet(lines: readonly string[]): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const x = canvas.getContext("2d", { willReadFrequently: true })!;
  const font = '700 120px "IBM Plex Sans", system-ui, sans-serif';
  x.font = font;
  const w = Math.min(4096, Math.ceil(Math.max(...lines.map((l) => x.measureText(l).width))) + 40);
  const row = lines.length > 1 ? 130 : 160;
  (canvas.width = w), (canvas.height = row * lines.length);
  (x.fillStyle = "#000"), x.fillRect(0, 0, w, canvas.height);
  (x.font = font), (x.fillStyle = "#fff"), (x.textAlign = "center"), (x.textBaseline = "middle");
  lines.forEach((l, i) => x.fillText(l, w / 2, (i + 0.5) * row, w - 40));
  return canvas;
}

/** The ink that stands off a colour, linear. */
const inkOn = (under: readonly number[]) => hexToLinear(under[0]! * 0.3 + under[1]! * 0.59 + under[2]! * 0.11 > 0.2 ? "#23262A" : "#D8D4C6");

/** Where a place on a ball lettered round falls in the lettering, 0 to 1 each way from its left and its foot; null off the ball's skin or off the lettering. The same sum as the paint's. */
export function roundAt(lay: NameLay, x: number, y: number, z: number): [number, number] | null {
  const [px, py, pz] = [x - lay.at[0], y - lay.at[1], z - lay.at[2]];
  const d = Math.hypot(px, py, pz);
  if (Math.abs(d - lay.r) > 0.03 * lay.r) return null;
  const u = (Math.atan2(py, Math.abs(pz)) * -Math.sign(pz || 1) * lay.r) / lay.wide_m + 0.5;
  const v = (Math.asin(Math.max(-1, Math.min(1, px / d))) * lay.r) / lay.high_m + 0.5;
  return u > 0 && u < 1 && v > 0 && v < 1 ? [u, v] : null;
}

/** A name on an envelope for a picture painted without a graphics card: how much ink a place on it has, 0 to 1. */
export interface NameInk {
  ink: readonly [number, number, number];
  at(x: number, y: number, z: number): number;
}
export function nameInk(host: PlacedPart, name: string, under: readonly number[]): NameInk {
  const sheet = nameSheet(nameLines(name, true));
  const { width: w, height: h } = sheet;
  const px = sheet.getContext("2d")!.getImageData(0, 0, w, h).data;
  const lay = nameLay(host, w / h);
  const dot = (i: number, j: number) => px[4 * (Math.max(0, Math.min(h - 1, j)) * w + Math.max(0, Math.min(w - 1, i)))]! / 255;
  return {
    ink: inkOn(under),
    at(x, y, z) {
      const uv = roundAt(lay, x, y, z);
      if (!uv) return 0;
      const [a, b] = [uv[0] * w - 0.5, (1 - uv[1]) * h - 0.5];
      const [i, j] = [Math.floor(a), Math.floor(b)];
      const [s, t] = [a - i, b - j];
      return (dot(i, j) * (1 - s) + dot(i + 1, j) * s) * (1 - t) + (dot(i, j + 1) * (1 - s) + dot(i + 1, j + 1) * s) * t;
    },
  };
}

/** The paint: `over` a colour, for a surface in the build's own frame. `under` is what it is painted on, linear. */
export function namePaint(host: PlacedPart, name: string, under: readonly [number, number, number]): { over: (c: N) => N; dispose(): void } {
  const canvas = nameSheet(nameLines(name, isEnvelope(host)));
  const [w, h] = [canvas.width, canvas.height];
  const map = new CanvasTexture(canvas);
  (map.colorSpace = NoColorSpace), (map.minFilter = LinearMipmapLinearFilter), (map.magFilter = LinearFilter), (map.generateMipmaps = true), (map.anisotropy = 8);
  const lay = nameLay(host, w / h);
  const ink = inkOn(under);
  return {
    over(c) {
      const q: N = positionLocal.sub(vec3(...lay.at));
      // Lettered round: up is the build's x, and it reads from the sides its z faces.
      const p: N = lay.round ? vec3(q.y, q.z, q.x) : q;
      const facing: N = lay.round ? (normalLocal as N).z : (normalLocal as N).y;
      // Through an open door the wall's inside is seen, and nobody letters that.
      const outward: N = host.whole ? facing.mul(p.y.sign()) : facing.abs();
      const out: N = p.y.abs().max(1e-4);
      const along: N = lay.lie === "ball" ? atan(p.x, out).mul(lay.r) : p.x;
      const up: N = lay.lie === "ball" ? asin(clamp(p.z.div(p.length()), -1, 1)).mul(lay.r) : lay.lie === "drum" ? atan(p.z, out).mul(lay.r) : p.z;
      // Read from outside on either side: the ship's right is where y is less than nothing.
      const at: N = vec2(along.mul(p.y.sign().negate()).div(lay.wide_m).add(0.5), up.add(lay.down_m).div(lay.high_m).add(0.5));
      return mix(c, vec3(...ink), (texture(map, at) as N).r.mul(smoothstep(lay.round ? 0.2 : 0.4, lay.round ? 0.3 : 0.5, outward)));
    },
    dispose: () => map.dispose(),
  };
}
