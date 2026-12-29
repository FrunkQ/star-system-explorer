import { DataTexture, LinearFilter, RepeatWrapping, RGBAFormat } from "three";

/**
 * A picture laid right round a world (longitude across, latitude up) as a texture. Its two ends meet, so it repeats
 * across: held at its edges instead, each end stood flat for half a pixel and a step ran from pole to pole where they
 * met. On a haze picture 128 across that is 3 degrees of the world, seen as a curved line over it.
 */
export function worldMap(data: Uint8Array, width: number, height: number): DataTexture {
  const map = new DataTexture(data.slice(), width, height, RGBAFormat);
  map.wrapS = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}
