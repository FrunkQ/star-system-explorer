// A giant's face rolled by its jets while the clock runs (JB7; Alex, 4 Dec: "in a time lapse use the cloud shader like
// the weather"). The face is the kernel's stirred picture for one date; each row is read from upstream by the angle its
// own zonal wind (the face's `rowEast`, the kernel's cells averaged along the row) carries cloud since that date, so
// the belts and zones slide past each other at their jets' speeds, as PQ-CL2 rolls a world's cloud decks. The rows'
// winds are blended between neighbours so the shear is smooth in latitude. Presentation only, under the flourish and
// snappy-first rulings: the picture at rest is the kernel's, and a fresh picture is read once the clock has run far.
import { DataTexture, FloatType, NearestFilter, RedFormat } from "three";
import { cos, float, max, mix, texture as textureNode, uniform, uv as uvNode, vec2 } from "three/tsl";

// TSL nodes carry their maths as methods; three's types for them are loose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface FaceRoll {
  /** The colour node for the face's material: the face read from upstream along each row. */
  colorNode: N;
  /** This frame: seconds since the face's date, the world's radius in metres, and the rows' eastward winds (m/s). */
  set(since_s: number, radius_m: number, rowEast: Float64Array): void;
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
  const at: N = uvNode();
  // Row 0 at the south, as the face is laid out; latitude from the row.
  const lat: N = at.y.sub(0.5).mul(Math.PI);
  const cosLat: N = max(cos(lat), float(0.02));
  const rf: N = at.y.mul(uRows).sub(0.5).clamp(0, uRows.sub(1));
  const r0: N = rf.floor();
  const u: N = mix(textureNode(zonal, vec2(0.5, r0.add(0.5).div(uRows))).r, textureNode(zonal, vec2(0.5, r0.add(1.5).min(uRows.sub(0.5)).div(uRows))).r, rf.sub(r0));
  // Eastward wind carries cloud toward larger longitude, which is larger column: read from upstream.
  const turn: N = u.div(uRadius.mul(cosLat)).mul(uSince).div(2 * Math.PI);
  const colorNode: N = textureNode(map, vec2(at.x.sub(turn).fract(), at.y));
  let last: Float64Array = rowEast;
  return {
    colorNode,
    set(since_s, radius_m, east) {
      uSince.value = since_s;
      uRadius.value = radius_m;
      if (east !== last && east.length === rows) {
        (zonal.image.data as Float32Array).set(east);
        zonal.needsUpdate = true;
        last = east;
      }
    },
    dispose() {
      zonal.dispose();
    },
  };
}
