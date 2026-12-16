// The climate-zone layer on the globe (thread "Show climate zones and extremes", 15 Dec 2026): the prepared surface
// with the kernel's climate zones laid over its land, the same colours and lookup as the planet map (ui-contract
// planet-map.ts `withZone`). Presentation only: the tiles and every kernel value are untouched.
import { withZone, type ZoneMap } from "../../ui-contract/src/index.ts";

type V3 = readonly [number, number, number];

export function withZones<P extends { faces: ({ s: number; rgb: Uint8ClampedArray } | null)[] }>(p: P, z: ZoneMap, dirOf: (face: number, u: number, v: number) => V3): P {
  const faces = p.faces.map((f, face) => {
    if (!f) return null;
    const s = f.s;
    const rgb = new Uint8ClampedArray(f.rgb.length);
    const span = 2 / s;
    for (let j = 0; j < s; j++)
      for (let i = 0; i < s; i++) {
        const k = j * s + i;
        const c = withZone([f.rgb[k * 3]!, f.rgb[k * 3 + 1]!, f.rgb[k * 3 + 2]!], z, dirOf(face, -1 + (i + 0.5) * span, -1 + (j + 0.5) * span));
        rgb[k * 3] = c[0];
        rgb[k * 3 + 1] = c[1];
        rgb[k * 3 + 2] = c[2];
      }
    return { ...f, rgb };
  });
  return { ...p, faces, worn: "relief" };
}
