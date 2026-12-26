// A ship's name as paint on the part that carries it, both sides: laid on the hull's own curve (round a drum, over a
// ball, flat on a flat side) and put on under the wear, so seams, chips, soot and char run over it as over any paint.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace } from "three";
import { asin, atan, clamp, mix, normalLocal, positionLocal, smoothstep, texture, vec2, vec3 } from "three/tsl";
import { hexToLinear } from "./materials/library.ts";
import type { PlacedPart } from "./ship-build.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How a name lies on a part: over a ball, round a drum, or straight on a flat side. */
export type Lie = "ball" | "drum" | "flat";

/** Where a name goes on its part and how big, metres (`down_m` below the part's middle): `aspect` is the lettering's width for its height. */
export function nameLay(host: PlacedPart, aspect: number): { lie: Lie; at: [number, number, number]; down_m: number; r: number; wide_m: number; high_m: number } {
  const { length_m: L, radius_m: r, profile, solids, sides } = host.part.shape;
  // A body closed to a point at both ends is a ball.
  const closed = !!profile && profile[0]![1] < 0.1 && profile.at(-1)![1] < 0.1;
  const lie: Lie = solids || sides ? "flat" : closed ? "ball" : "drum";
  // On a ball it may run three quarters of a radius each way round before it turns out of sight.
  const room = lie === "ball" ? 1.5 * r : 0.7 * L;
  // Round a drum or a many-sided deck it hangs under the row of windows, which runs along the middle.
  const under = lie !== "ball" && !solids;
  const high_m = Math.min((under ? 0.4 : 0.5) * r, room / aspect);
  const at: [number, number, number] = host.c ? [...host.c] : [host.x0 + L / 2, host.y, host.z];
  return { lie, at, down_m: under ? 0.1 * r + high_m / 2 : 0, r, wide_m: high_m * aspect, high_m };
}

/** The paint: `over` a colour, for a surface in the build's own frame. `under` is what it is painted on, linear. */
export function namePaint(host: PlacedPart, name: string, under: readonly [number, number, number]): { over: (c: N) => N; dispose(): void } {
  const text = name.toUpperCase();
  const canvas = document.createElement("canvas");
  const x = canvas.getContext("2d")!;
  const font = '700 120px "IBM Plex Sans", system-ui, sans-serif';
  x.font = font;
  const [w, h] = [Math.min(4096, Math.ceil(x.measureText(text).width) + 40), 160];
  (canvas.width = w), (canvas.height = h);
  (x.fillStyle = "#000"), x.fillRect(0, 0, w, h);
  (x.font = font), (x.fillStyle = "#fff"), (x.textAlign = "center"), (x.textBaseline = "middle");
  x.fillText(text, w / 2, h / 2, w - 40);
  const map = new CanvasTexture(canvas);
  (map.colorSpace = NoColorSpace), (map.minFilter = LinearMipmapLinearFilter), (map.magFilter = LinearFilter), (map.generateMipmaps = true), (map.anisotropy = 8);
  const lay = nameLay(host, w / h);
  const light = under[0] * 0.3 + under[1] * 0.59 + under[2] * 0.11 > 0.2;
  const ink = hexToLinear(light ? "#23262A" : "#D8D4C6");
  return {
    over(c) {
      const p: N = positionLocal.sub(vec3(...lay.at));
      const out: N = p.y.abs().max(1e-4);
      const along: N = lay.lie === "ball" ? atan(p.x, out).mul(lay.r) : p.x;
      const up: N = lay.lie === "ball" ? asin(clamp(p.z.div(p.length()), -1, 1)).mul(lay.r) : lay.lie === "drum" ? atan(p.z, out).mul(lay.r) : p.z;
      // Read from outside on either side: the ship's right is where y is less than nothing.
      const at: N = vec2(along.mul(p.y.sign().negate()).div(lay.wide_m).add(0.5), up.add(lay.down_m).div(lay.high_m).add(0.5));
      return mix(c, vec3(...ink), (texture(map, at) as N).r.mul(smoothstep(0.4, 0.5, (normalLocal as N).y.abs())));
    },
    dispose: () => map.dispose(),
  };
}
