// The ground view's small air tables in one texture. WebGPU lets one stage of a shader read 16 textures, and the baked
// ground is close to that, so tables read by every lit surface share one picture, one under the other: the sunlight
// that gets through the air (air-luts.ts), the sky's light on level ground (ground-air.ts) and the air under a cloud
// deck (ground-weather.ts). Each is read at least half a texel inside its own rows, so none runs into the next.
// Presentation only.
import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from "three/webgpu";
import { TRANS_H, TRANS_W } from "./air-luts.ts";
import { IRR_H, IRR_MU } from "./ground-air.ts";
import { UNDER_N } from "./ground-weather.ts";

/** Each table's first row, width and height in the shared picture. */
export const AIR_TABLES = {
  trans: { row: 0, w: TRANS_W, h: TRANS_H },
  sky: { row: TRANS_H, w: IRR_MU, h: IRR_H },
  under: { row: TRANS_H + IRR_H, w: UNDER_N, h: 2 },
} as const;
export type AirTable = keyof typeof AIR_TABLES;
export const AIR_TABLES_W = Math.max(TRANS_W, IRR_MU, UNDER_N);
export const AIR_TABLES_H = TRANS_H + IRR_H + 2;

/** Where a table's place (0 to 1 across its first texel's centre to its last's, each way) is in the shared picture: at = share × scale + offset. */
export function tableUv(t: AirTable): { scale: [number, number]; offset: [number, number] } {
  const { row, w, h } = AIR_TABLES[t];
  return { scale: [(w - 1) / AIR_TABLES_W, (h - 1) / AIR_TABLES_H], offset: [0.5 / AIR_TABLES_W, (row + 0.5) / AIR_TABLES_H] };
}

export interface AirTables {
  readonly texture: DataTexture;
  /** Put a table's numbers in, four a texel, row by row. */
  put(t: AirTable, data: ArrayLike<number>): void;
}

export function createAirTables(): AirTables {
  const half = new Uint16Array(AIR_TABLES_W * AIR_TABLES_H * 4);
  const texture = new DataTexture(half, AIR_TABLES_W, AIR_TABLES_H, RGBAFormat, HalfFloatType);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return {
    texture,
    put(t, data) {
      const { row, w, h } = AIR_TABLES[t];
      if (data.length !== w * h * 4) throw new Error(`air table ${t}: ${data.length} numbers, not ${w * h * 4}`);
      for (let j = 0; j < h; j++) for (let i = 0; i < w * 4; i++) half[(row + j) * AIR_TABLES_W * 4 + i] = DataUtils.toHalfFloat(data[j * w * 4 + i]!);
      texture.needsUpdate = true;
    },
  };
}
