// A giant's face rolled by its jets while the clock runs (JB7; Alex, 4 Dec: "in a time lapse use the cloud shader like
// the weather"). The face is the kernel's stirred picture for one date; each row is read from upstream by the angle its
// own zonal wind (the face's `rowEast`, the kernel's cells averaged along the row) carries cloud since that date, so
// the belts and zones slide past each other at their jets' speeds, as PQ-CL2 rolls a world's cloud decks. The rows'
// winds are blended between neighbours so the shear is smooth in latitude. Each storm is carried whole at its centre
// row's drift (as `flowFace` carries it), never sheared along its band. Presentation only, under the flourish and
// snappy-first rulings: the picture at rest is the kernel's, and a fresh picture is read once the clock has run far.
import { DataTexture, FloatType, NearestFilter, RedFormat, Vector4 } from "three";
import { cos, float, max, mix, texture as textureNode, uniform, uniformArray, uv as uvNode, vec2, Fn, Loop, If, int } from "three/tsl";
import type { FlowStorm } from "./true-air.ts";

// TSL nodes carry their maths as methods; three's types for them are loose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How many storms a face carries whole: the largest away from the poles (the poles' storms sit on no band). */
export const ROLLED_STORMS = 8;

export interface FaceRoll {
  /** The colour node for the face's material: the face read from upstream along each row. */
  colorNode: N;
  /** This frame: seconds since the face's date, the world's radius in metres, the rows' eastward winds (m/s), storms. */
  set(since_s: number, radius_m: number, rowEast: Float64Array, storms?: readonly FlowStorm[]): void;
  dispose(): void;
}

export function makeFaceRoll(map: DataTexture, rowEast: Float64Array): FaceRoll {
  const rows = rowEast.length;
  const zonal = new DataTexture(Float32Array.from(rowEast), 1, rows, RedFormat, FloatType);
  zonal.magFilter = NearestFilter;
  zonal.minFilter = NearestFilter;
  zonal.needsUpdate = true;
  const uSince = uniform(0);
  const uRadius = uniform(1);
  const uRows = uniform(rows);
  // Each storm: centre latitude and longitude (degrees), half its width in longitude and half its height in latitude
  // (degrees, out to where its drawing fades), and its drift in turns a second; an unused slot has zero size.
  const uStorm = uniformArray(Array.from({ length: ROLLED_STORMS }, () => new Vector4()), "vec4");
  // Each storm's drift in its x (a float array is laid out unevenly across backends; vec4 slots read the same).
  const uDrift = uniformArray(Array.from({ length: ROLLED_STORMS }, () => new Vector4()), "vec4");
  // Inside Fn: a Loop or If built outside one is never emitted (the storms were silently left out: AC-ProArt, 4 Dec).
  const colorNode: N = Fn(() => {
    const at: N = uvNode();
    const lat: N = at.y.sub(0.5).mul(Math.PI);
    const cosLat: N = max(cos(lat), float(0.02));
    const rf: N = at.y.mul(uRows).sub(0.5).clamp(0, uRows.sub(1));
    const r0: N = rf.floor();
    const u: N = mix(textureNode(zonal, vec2(0.5, r0.add(0.5).div(uRows))).r, textureNode(zonal, vec2(0.5, r0.add(1.5).min(uRows.sub(0.5)).div(uRows))).r, rf.sub(r0));
    // Eastward wind carries cloud toward larger longitude, which is larger column: read from upstream.
    const turn: N = u.div(uRadius.mul(cosLat)).mul(uSince).div(2 * Math.PI).toVar();
    const latDeg: N = at.y.mul(180).sub(90);
    const lonDeg: N = at.x.mul(360).sub(180);
    Loop({ start: int(0), end: int(ROLLED_STORMS) }, ({ i }: { i: N }) => {
      const s: N = (uStorm as N).element(i);
      const moved: N = (uDrift as N).element(i).x.mul(uSince);
      // Where the storm stands now, and this pixel's place in its outline.
      let dl: N = lonDeg.sub(s.y.add(moved.mul(360)));
      dl = dl.sub(dl.add(180).div(360).floor().mul(360));
      const x: N = dl.div(max(s.z, float(1e-6)));
      const y: N = latDeg.sub(s.x).div(max(s.w, float(1e-6)));
      If(s.z.greaterThan(0).and(x.mul(x).add(y.mul(y)).lessThan(1)), () => {
        turn.assign(moved);
      });
    });
    return textureNode(map, vec2(at.x.sub(turn).fract(), at.y));
  })();
  let last: Float64Array = rowEast;
  return {
    colorNode,
    set(since_s, radius_m, east, storms = []) {
      uSince.value = since_s;
      uRadius.value = radius_m;
      if (east !== last && east.length === rows) {
        (zonal.image.data as Float32Array).set(east);
        zonal.needsUpdate = true;
        last = east;
      }
      const kept = storms.filter((s) => s.size_km > 0 && Math.abs(s.lat_deg) < 75).sort((p, q) => q.size_km - p.size_km).slice(0, ROLLED_STORMS);
      for (let k = 0; k < ROLLED_STORMS; k++) {
        const s = kept[k];
        const v = uStorm.array[k] as Vector4;
        if (!s) {
          v.set(0, 0, 0, 0);
          (uDrift.array[k] as Vector4).set(0, 0, 0, 0);
          continue;
        }
        // Out to half as far again as its outline (where the face's drawing of it fades), as the folds keep it.
        const half = (0.75 * s.size_km * 1000) / radius_m / (Math.PI / 180);
        const c = Math.max(0.02, Math.cos((s.lat_deg * Math.PI) / 180));
        const row = Math.min(rows - 1, Math.max(0, Math.floor(((s.lat_deg + 90) / 180) * rows)));
        v.set(s.lat_deg, s.lon_deg, (half * Math.max(s.aspect ?? 1, 1)) / c, half);
        (uDrift.array[k] as Vector4).set(east[row]! / (radius_m * c) / (2 * Math.PI), 0, 0, 0);
      }
    },
    dispose() {
      zonal.dispose();
    },
  };
}
