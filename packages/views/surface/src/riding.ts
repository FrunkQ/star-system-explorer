// Whatever floats here, carried by the drawn waves (FL4): asks the kernel once what each wave does to that hull lying so
// (`float_craft`), and gives how it rides at the picture's own second. A rocket waiting to go, a capsule that came down.
import type { FloatRide, Hull, ViewSession } from "../../../ui-contract/src/index.ts";
import { afloatRide, wavesFor, type Ridden, type TrainDraw } from "../../../renderer/src/index.ts";
import { OneAsk } from "./one-ask.ts";

export interface DrawnSea {
  trains: readonly TrainDraw[];
  /** The tide over the mean level, metres, and the sea's own clock. */
  tide_m: number;
  time_s: number;
}
export class Riding {
  private readonly out = new OneAsk();
  private kept: { key: string; rides: readonly FloatRide[] } | null = null;

  drop() {
    this.out.drop();
    this.kept = null;
  }
  /** Null until the kernel has said, and where there are no waves. `heading_rad`: the way it points, from east; missing for one on its end. */
  at(ask: ViewSession["floatCraft"] | undefined, place: { system: string; body: string; lat_deg: number; lon_deg: number }, hull: Hull, lean_deg: number, sea: DrawnSea, x = 0, y = 0, heading_rad?: number): Ridden | null {
    const waves = wavesFor(sea.trains, heading_rad);
    if (!waves.length || !ask) return null;
    const key = JSON.stringify([place, hull.name, hull.mass_kg, hull.stations.length, lean_deg, waves]);
    if (this.kept?.key !== key) void this.out.ask(key, () => ask({ ...place, hull, lean_deg, waves }), (got) => (this.kept = { key, rides: got.ok ? (got.plan.rides ?? []) : [] }));
    return this.kept ? afloatRide(sea.trains, this.kept.rides, x, y, sea.time_s, heading_rad) : null;
  }
}
