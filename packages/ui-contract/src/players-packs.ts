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
  "ship_styles", "station_design", "station_shapes", "station_skin", "base_design", "built_materials", "built_textures", "built_forms",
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

/**
 * What a pack provides without the chains attached to things in it, and the blocks made only for them. What a chain
 * set is on the audience's copy where they have been told it: run again here it would be set twice, and the chain
 * itself says what the game master has done to a world.
 */
function withoutChains(provides: Obj): Obj {
  const flows = Array.isArray(provides.flows) ? provides.flows : [];
  const kept = flows.filter((f) => !(isObj(f) && f.attach));
  if (kept.length === flows.length) return provides;
  const names = (x: unknown) => new Set(JSON.stringify(x).match(/"local\.[^"@]+/g));
  const theirs = names(flows.filter((f) => !kept.includes(f)));
  const used = names([kept, provides.boxes ?? []]);
  const formulas = (Array.isArray(provides.formulas) ? provides.formulas : []).flatMap((d) => {
    if (!isObj(d) || !Array.isArray(d.atoms)) return [d];
    const atoms = d.atoms.filter((a) => !isObj(a) || !theirs.has(`"${String(a.id)}`) || used.has(`"${String(a.id)}`));
    return atoms.length ? [{ ...d, atoms }] : [];
  });
  return { ...provides, flows: kept, ...(provides.formulas ? { formulas } : {}) };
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
  return { ...p, provides: { ...withoutChains(p.provides), other } } as P;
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
