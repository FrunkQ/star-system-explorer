// A number carried from a shape's corners across its faces, never read from outside the face. With several looks a pixel
// (finish.ts `samples`) a pixel is drawn when any look falls on the face, though the pixel's middle, where numbers are
// read, may lie off it. Edge-on, far out near the horizon, that carries a number far past every corner's: the sea's depth
// came out negative there, the light through it grew instead of fading, and red and green lamps shone along the horizon
// (AMD 890M, 29 Dec 2026). Read this way it is taken at a look that is on the face; with one look a pixel nothing changes.
import { attribute, cameraFar, cameraNear, positionView, varying, varyingProperty, viewZToLogarithmicDepth } from "three/tsl";
import type { Node } from "three/webgpu";

/** Any number worked out at the corners, carried the same way (a place in the world, say, where no rate of change is taken of it). */
export const onFace = <T extends Node>(n: T): T => varying(n as never).setInterpolation("perspective", "centroid") as unknown as T;

export function corner<T extends "float" | "vec2" | "vec3" | "vec4">(name: string, type: T) {
  return onFace(attribute(name, type) as unknown as Node) as unknown as ReturnType<typeof attribute<T>>;
}

type Carried = { interpolationType: string | null; interpolationSampling: string | null };
type Maker = { getVaryingFromNode(node: unknown, name: string): Carried };

/** `varyingProperty`, for a number the corners' own shader sets, read on the face too (three.js has no setting for it). */
export function cornerProperty<T extends "float" | "vec2" | "vec3" | "vec4">(type: T, name: string) {
  const node = varyingProperty(type, name);
  const own = node as unknown as { generate(b: Maker): unknown };
  const generate = own.generate;
  own.generate = function (b) {
    const v = b.getVaryingFromNode(this, name);
    v.interpolationType = "perspective";
    v.interpolationSampling = "centroid";
    return generate.call(this, b);
  };
  return node;
}

/** The depth a ground view writes (its buffer is logarithmic, so each pixel's shader works it out, once for all its looks),
 * read on the face. From off it, the sea floor's edge out at the horizon came nearer than the water over it, in slivers. */
export const faceDepth = () => viewZToLogarithmicDepth(onFace(positionView).z, cameraNear, cameraFar);
/** The same for a line or a face drawn nearer the eye than it lies, by this share of its distance (worked out at its corners). A shader
 * that writes its own depth is heard over the card's own pull (`polygonOffset`), and over a place moved in `vertexNode`. */
export const pulledDepth = (share: Node<"float">) => viewZToLogarithmicDepth(onFace(positionView.z.mul(share.oneMinus())) as Node<"float">, cameraNear, cameraFar);
