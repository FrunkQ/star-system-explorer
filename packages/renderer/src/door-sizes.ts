// What a design measures, written on it when it is kept (DK2): how long, wide and high it is in each of its states, and
// the clear way in and the room behind each of its doors. The kernel has no picture, so it goes by these when an order
// stops a ship inside another (sse-nav doors.rs). They come from the same rooms and skins that place a craft inside
// (inside.ts), so the two agree. A design without them is "not known yet", never "no".
import type { DesignSizes, Doorway, PartsPalette, ShipState } from "../../ui-contract/src/index.ts";
import { skinOf } from "./berth.ts";
import type { DoorRoom } from "./doors.ts";
import { flatsOf, type Plane } from "./inside.ts";
import type { BuildRecipe } from "./ship-build.ts";
import type { SkinSpec } from "./ship-mesh.ts";
import { spaceModel, type SpaceModel } from "./space-built.ts";
import { dot, type V3 } from "./space-stand.ts";

/** Measured, never drawn: no surface is dressed. */
const BARE = { surfaces: {} } as SkinSpec;
const tidy = (x: number) => Math.round(x * 1e6) / 1e6 + 0;

/** A door's way in and its room, in the door's own directions: along the opening, up it, out through it. */
export function doorwayOf(room: DoorRoom): Doorway {
  const { walls, rim, face } = flatsOf(room);
  const flat = (p: Plane) => [dot(p.n, room.u), dot(p.n, room.v), dot(p.n, room.o), p.d].map(tidy) as Doorway["walls"][number];
  return {
    open_m: [...room.open.u, ...room.open.v].map(tidy) as Doorway["open_m"],
    face_m: tidy(face),
    ...(room.floor_m === null ? {} : { floor_m: tidy(room.floor_m) }),
    walls: walls.map(flat),
    ...(rim.length ? { rim: rim.map(flat) } : {}),
  };
}

/** How long, wide and high a build is over everything, as it stands. */
export function acrossOf(m: SpaceModel): V3 {
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  skinOf(m).tri.forEach((x, i) => ((lo[i % 3] = Math.min(lo[i % 3]!, x)), (hi[i % 3] = Math.max(hi[i % 3]!, x))));
  return hi.map((x, i) => x - lo[i]!) as V3;
}

/** A design's sizes, from its build and its states; null for one with no parts to measure. */
export function designSizes(recipe: BuildRecipe, states: readonly ShipState[], palette: PartsPalette): DesignSizes | null {
  const across_m: DesignSizes["across_m"] = {};
  const doors: NonNullable<DesignSizes["doors"]> = {};
  for (const state of states.length ? states : [null]) {
    const m = spaceModel(recipe, palette, BARE, [], state ? { state } : null);
    if (!m) continue;
    const a = acrossOf(m);
    // Rounded up to a centimetre, so that what is written is never less than the craft.
    if (a.every((x) => Number.isFinite(x) && x > 0)) across_m[state?.id ?? ""] = a.map((x) => Math.ceil(x * 100 - 1e-6) / 100) as V3;
    for (const q of m.placed) {
      if (!q.behind) continue;
      const d = (doors[q.key] ??= doorwayOf(q.behind));
      if (state && m.pose?.turnsWith.has(q.key)) (d.turns_in ??= []).push(state.id);
    }
  }
  return Object.keys(across_m).length ? { across_m, ...(Object.keys(doors).length ? { doors } : {}) } : null;
}

/** A design, or a build kept with a thing on the map (`{ build }`), with its sizes as it is now: never those of the build it was made from. */
export function withSizes<D extends { build: unknown } | { made: object }>(d: D, palette: PartsPalette | null): D & { sizes?: DesignSizes } {
  const { sizes: _, ...bare } = d as D & { sizes?: DesignSizes; states?: ShipState[] };
  const build = ("made" in d ? (d.made as { build?: unknown }) : (d as { build?: unknown })).build as BuildRecipe | undefined;
  const sizes = palette && build?.parts?.length ? designSizes(build, bare.states ?? [], palette) : null;
  return { ...bare, ...(sizes ? { sizes } : {}) } as D & { sizes?: DesignSizes };
}
