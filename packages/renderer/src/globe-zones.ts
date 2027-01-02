// The climate-zone layer on the globe (thread "Show climate zones and extremes", 15 Dec 2026): the prepared surface
// with the kernel's climate zones laid over its land, the same colours and lookup as the planet map (ui-contract
// planet-map.ts `withZone`). Presentation only: the tiles and every kernel value are untouched.
import { drain, withZone, type ZoneMap } from "../../ui-contract/src/index.ts";

type V3 = readonly [number, number, number];
type Faces = readonly ({ s: number; rgb: Uint8ClampedArray } | null)[];
type DirOf = (face: number, u: number, v: number) => V3;

/** Each face's colours with the zones laid on, a row at a time: seconds of work on a slow phone (1 Jan 2027). */
export function* zoneColoursSteps(faces: Faces, z: ZoneMap, dirOf: DirOf): Generator<void, (Uint8ClampedArray | null)[], void> {
  const out: (Uint8ClampedArray | null)[] = [];
  for (let face = 0; face < faces.length; face++) {
    const f = faces[face];
    if (!f) {
      out.push(null);
      continue;
    }
    const s = f.s;
    const rgb = new Uint8ClampedArray(f.rgb.length);
    const span = 2 / s;
    for (let j = 0; j < s; j++) {
      for (let i = 0; i < s; i++) {
        const k = j * s + i;
        const c = withZone([f.rgb[k * 3]!, f.rgb[k * 3 + 1]!, f.rgb[k * 3 + 2]!], z, dirOf(face, -1 + (i + 0.5) * span, -1 + (j + 0.5) * span));
        rgb[k * 3] = c[0];
        rgb[k * 3 + 1] = c[1];
        rgb[k * 3 + 2] = c[2];
      }
      yield;
    }
    out.push(rgb);
  }
  return out;
}

/** A prepared surface in the colours `zoneColoursSteps` gave for it. */
export function wearing<P extends { faces: Faces }>(p: P, colours: readonly (Uint8ClampedArray | null)[]): P {
  return { ...p, faces: p.faces.map((f, i) => (f && colours[i] ? { ...f, rgb: colours[i] } : f)), worn: "relief" };
}

/** The whole layer at once. */
export const withZones = <P extends { faces: Faces }>(p: P, z: ZoneMap, dirOf: DirOf): P => wearing(p, drain(zoneColoursSteps(p.faces, z, dirOf)));
