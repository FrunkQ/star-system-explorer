// A world's weather on one date, read whole from the kernel's weather op: six faces of cells and the storms on them, as
// one map. The World level lays it on the live globe and a postcard's front lays the same map on its still, so a card
// taken with the weather on shows the weather that was on.
import { gasInFront, prepare, readWeather, withWeather, type AirFacts, type Prepared, type WeatherMap, type WeatherSystem, type WeatherTile } from "../../../renderer/src/index.ts";
import { cubeDirection, type Globe, type ShownWeather, type ViewContext } from "../../../ui-contract/src/index.ts";

/** Cells along a face's side. */
const WX_N = 32;

/** The map to lay on a globe, and the cells it was made from. */
export type DayWeather = WeatherMap & { tiles: WeatherTile[] };

/** The world's weather at `at`, or why there is none. */
export async function dayWeather(session: ViewContext["session"], system: string, body: string, at: ShownWeather): Promise<DayWeather | string> {
  const where = { system, body, ...(at.at_s !== undefined ? { at_s: at.at_s } : {}), day: at.day };
  const tiles: WeatherTile[] = [];
  let meta = { block: "", evidence: "" };
  for (const face of [0, 1, 2, 3, 4, 5]) {
    const r = await session.weather({ want: "field", ...where, tile: [face, 0, 0, 0], n: WX_N });
    if (!r.ok) return r.message;
    tiles.push(r.data as unknown as WeatherTile);
    const pv = r.provenance as { block?: { id?: string }; evidence?: string };
    meta = { block: pv.block?.id ?? "", evidence: pv.evidence ?? "" };
  }
  const sy = await session.weather({ want: "systems", ...where });
  return { ...readWeather(tiles, sy.ok ? (sy.data as unknown as WeatherSystem[]) : [], { day: at.day, ...meta }), tiles };
}

/** The globe's surface wearing that weather, as the live globe shows it: what a still is drawn from.
 * `ready` hands over the bare surface where it is already worked out, so it is not worked out twice. */
export const wearing =
  (w: WeatherMap, ready?: (globe: Globe, colour: string, exaggeration: number) => Prepared | null) =>
  (globe: Globe, colour: string, exaggeration: number): Prepared =>
    withWeather(ready?.(globe, colour, exaggeration) ?? prepare(globe, colour, exaggeration), w, cubeDirection);

/** The air a still draws in front of that weather: only the gas above and through layers that hang at a height, as the
 * live True view draws it (true-air.ts `gasInFront`); a world with no such layer keeps all of it. */
export function airOver(w: DayWeather, air: AirFacts | null): AirFacts | null {
  const o = air?.optics;
  if (!air || !o) return air;
  const front = gasInFront(w.tiles, air.pressure_pa / 1e5, o);
  if (front >= 1) return air;
  const thin = (x: readonly [number, number, number]): [number, number, number] => [x[0] * front, x[1] * front, x[2] * front];
  return { ...air, optics: { ...o, rayleigh_m: thin(o.rayleigh_m), zenith_depth: thin(o.zenith_depth), ...(o.absorb_m ? { absorb_m: thin(o.absorb_m) } : {}), ...(o.absorb_bands_m ? { absorb_bands_m: o.absorb_bands_m.map((b) => b.map((x) => x * front)) as [number[], number[], number[]] } : {}) } };
}
