// The packs a player's screen is given. The rules and looks of the universe travel, so its own kernel draws what the
// game master's does. What a pack holds for the game master to put into play does not: the designs, groups, systems,
// postcards, scenarios and pages of an adventure say what is coming before anyone has met it. A thing placed from a
// pack carries what its picture needs, and reaches a screen on its audience's copy of the campaign (copy.rs), never
// from here.
//
// Withheld by default: of a pack the game master stacks, only the parts named below go, so a new kind of content is
// kept back until it is named here.

/** The parts of a stacked pack (`provides.other`) a player's screen may hold: how things look, work and are worded. */
const GOES = new Set([
  "about", "notice", "credits", "calendar", "observe", "views", "vocabulary", "record", "tags", "names", "atlas",
  "axes", "classes", "schemes", "overlays", "faces", "palette", "tech", "ftl_rules", "nav", "nav_ships", "engines",
  "sensors", "gas_mixes", "habitat_rules", "placement", "processes", "resources", "time", "light", "sensing", "climate",
  "water_zone", "surface", "landforms", "ground", "real_ground", "small_bodies", "figures", "lenses", "blends",
  "holding_cards", "difficulty", "rolls", "code_sheets", "life_support", "weapons", "programs", "builds", "ship_design",
  "ship_styles", "station_design", "station_shapes", "station_skin", "base_design", "built_materials", "built_textures",
]);
/** Families of parts that go whole: a world's weather and its living things are worked out from these. */
const GOES_BY = /^(weather|life)(_|$)/;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);

/** `x` without anything marked for the game master alone. */
function unmarked(x: unknown): unknown {
  if (Array.isArray(x)) return x.filter((i) => !(isObj(i) && i.gm_only === true)).map(unmarked);
  if (!isObj(x)) return x;
  return Object.fromEntries(Object.entries(x).filter(([, v]) => !(isObj(v) && v.gm_only === true)).map(([k, v]) => [k, unmarked(v)]));
}

/** One pack as a player's screen may hold it; `shipped` for one that comes with the app, which anyone can read. */
export function packForPlayers<P>(pack: P, shipped: boolean): P {
  const p = unmarked(pack) as Obj;
  if (shipped || !isObj(p.provides) || !isObj(p.provides.other)) return p as P;
  const all = p.provides.other;
  const other = Object.fromEntries(Object.entries(all).filter(([k]) => GOES.has(k) || GOES_BY.test(k)));
  // A pack's folder is held under `contents`: of it, only the files its kits of parts name.
  const named = JSON.stringify(other.builds ?? null);
  if (isObj(all.contents)) {
    const files = Object.entries(all.contents).filter(([path]) => named.includes(JSON.stringify(path)));
    if (files.length) other.contents = Object.fromEntries(files);
  }
  return { ...p, provides: { ...p.provides, other } } as P;
}

/** The stack a player's screen loads: what the session opened with, and what the game master has put over it. */
export interface PlayersStack {
  opening: unknown[];
  added: unknown[];
  campaign: unknown;
}

/** The game master's stack (`Session.stack`) as players' screens may hold it. */
export function stackForPlayers(st: { base: readonly unknown[]; added: readonly unknown[]; campaign?: unknown }): PlayersStack {
  const opening = st.base.slice(0, st.base.length - st.added.length);
  return {
    opening: opening.map((p) => packForPlayers(p, true)),
    added: st.added.map((p) => packForPlayers(p, false)),
    campaign: st.campaign ? packForPlayers(st.campaign, false) : null,
  };
}
