// A number carried from a shape's corners across its faces, never read from outside the face. With several looks a pixel
// (finish.ts `samples`) a pixel is drawn when any look falls on the face, though the pixel's middle, where numbers are
// read, may lie off it. Edge-on, far out near the horizon, that carries a number far past every corner's: the sea's depth
// came out negative there, the light through it grew instead of fading, and red and green lamps shone along the horizon
// (AMD 890M, 29 Dec 2026). Read this way it is taken at a look that is on the face; with one look a pixel nothing changes.
import { attribute, varying } from "three/tsl";

export function corner<T extends "float" | "vec2" | "vec3" | "vec4">(name: string, type: T) {
  const a = attribute(name, type);
  return varying(a).setInterpolation("perspective", "centroid") as unknown as typeof a;
}
