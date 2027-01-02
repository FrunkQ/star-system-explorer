// What stands on the ground round a landing site (GC1): the campaign's landed constructs near it, each with what its
// model is rebuilt from, so the game master's screen and every seat draw the same things. Reads only.
import { buildOf, heightOn, designById, designOf, designRefOf, DESIGN_FIELD, factOf, flownAs, navShipOf, shipRecordOf, stackPalette, tableOf, type BuiltFrom, type LandingBuilt, type Json, type NavShip, type Part, type PlayerSubject, type ShipChoice, type ViewSession, craftStateOf, DOORS_FIELD, doorsStand, STATE_FIELD, withDoorsAs } from "../../../ui-contract/src/index.ts";
import { drivenIn, heldBuilds, lookOf } from "../../../renderer/src/index.ts";

/** How far off things are drawn, and the most of them: nearest first. Two large bases with what they drive. */
export const BUILT_REACH_M = 12000;
export const BUILT_MOST = 60;

const plain = <T>(v: unknown): T => JSON.parse(JSON.stringify(v)) as T;

/** The parts a build uses that the campaign's packs bring, by the packs' own order; the parts every page has are left out. */
export function packPartsOf(session: Pick<ViewSession, "stack">, build: unknown): Part[] {
  const used = new Set(((build as { parts?: { part?: string }[] } | null)?.parts ?? []).map((p) => p.part));
  if (!used.size) return [];
  const packs = session.stack().base.filter((p) => (p as { id?: string }).id !== "sse.base-parts");
  // A pack may keep its parts in files of its own; a part laid over another keeps the later one.
  const all = [...heldBuilds(packs).parts, ...stackPalette({ parts: [] } as unknown as Parameters<typeof stackPalette>[0], packs).parts] as Part[];
  return [...new Map(all.filter((p) => used.has(p.id)).map((p) => [p.id, p])).values()];
}

/**
 * What a construct's model is rebuilt from: the build kept with it, else the build of the design it names, else its nav
 * ship's record (or `nav`, a party ship's) with its design's style. Null when it says none of them: it has a place,
 * and no picture.
 */
export async function builtFrom(session: ViewSession, subject: PlayerSubject | undefined, nav: string | NavShip | null, now_s = Infinity): Promise<BuiltFrom | null> {
  const fact = subject ? factOf(subject, DESIGN_FIELD) : undefined;
  const own = subject ? buildOf(fact) : null;
  const ref = designRefOf(fact);
  const named = !own && ref ? await designById(session as Parameters<typeof designById>[0], ref) : null;
  const made = named?.design.made as { build?: unknown; stated?: unknown } | undefined;
  const plan = own ?? (made?.build as Record<string, unknown> | undefined) ?? null;
  // A door asked to open by itself stands so, whatever its build or its state says (DK2).
  const states = named?.design.states;
  const kept = craftStateOf(subject ? factOf(subject, STATE_FIELD) : undefined)?.state;
  const { poses } = doorsStand(subject ? factOf(subject, DOORS_FIELD) : undefined, (states?.find((s) => s.id === kept) ?? states?.[0])?.id ?? null, now_s);
  const parts_of = plan as { parts: { key: string }[] } | null;
  const build = parts_of?.parts ? (withDoorsAs(parts_of, null, poses).build as Record<string, unknown>) : plan;
  const brought = packPartsOf(session, build);
  const parts = brought.length ? { parts: brought } : {};
  if (nav === null) return build ? plain<BuiltFrom>({ build, ...parts }) : null;
  const r = await shipRecordOf(session, nav);
  if (!r.ok) return build ? plain<BuiltFrom>({ build, ...parts }) : null;
  // A design from a pack brings its own paint and states; one that gives no paint is somebody's known craft, so no
  // stripe or number is made up for it (livery.ts `standardLivery`).
  const paint = named ? { look: { bands: [], number: null, ...lookOf(named.design) }, ...(states ? { states: states.map((s) => (parts_of?.parts ? withDoorsAs(parts_of, s, poses).state! : s)) } : {}) } : {};
  const recipe = subject ? designOf(fact) : null;
  const sums = build ? null : await session.shipSums({ ship: r.ship }).catch(() => null);
  return plain<BuiltFrom>({ ship: r.ship, needs: sums?.ok ? sums.sums.needs : null, style: recipe?.style ?? "", seed: recipe?.seed ?? 1, ...(recipe?.overrides ? { overrides: recipe.overrides } : {}), ...(build ? { build } : {}), ...parts, ...paint });
}

/** A craft in orbit: its address, and the design it names or the build kept with it. */
export interface Overhead {
  construct: string;
  design?: string;
  build?: unknown;
}

/** The craft in orbit of a world, in the kernel's order, each by the design it names or the build kept with it; `skip` is the party's ship. */
export async function craftOverhead(session: ViewSession, a: { system: string; body: string; since_present_s: number; skip?: string }): Promise<Overhead[]> {
  if (!session.shipsAt) return [];
  const [ships, scene] = await Promise.all([session.shipsAt({ at_s: a.since_present_s, system: a.system }), session.scene(a.system).catch(() => null)]);
  if (!ships.ok || !scene?.ok) return [];
  return ships.ships.ships.flatMap((s) => {
    const c = !s.ground && !s.aloft && s.with === a.body && s.construct !== a.skip ? scene.scene.subjects.find((x) => x.address === s.construct) : undefined;
    const fact = c ? factOf(c, DESIGN_FIELD) : undefined;
    const [design, build] = [designRefOf(fact), buildOf(fact)];
    return design || build ? [{ construct: s.construct, ...(design ? { design } : {}), ...(build ? { build } : {}) }] : [];
  });
}

/**
 * The ship in the record that a landing is of, by its address: the party's own, else the craft overhead the picked
 * design is flown for. Of several alike, one the table does not know of, so that her landing never gives her away.
 * Undefined: a lander that is nothing in the record.
 */
export async function whoLanded(session: Pick<ViewSession, "knownTo">, party: string | undefined, design: { id: string; made: object } | null, above: readonly Overhead[]): Promise<string | undefined> {
  if (party || !design) return party;
  const alike = above.filter((a) => flownAs(design, a)).map((a) => a.construct);
  for (const c of alike) {
    const known = await session.knownTo?.(c);
    if (known?.ok && tableOf(known.value)?.landmark === "gm_only") return c;
  }
  return alike[0];
}

import type { AirWay, HeldThere, ShipState } from "../../../ui-contract/src/index.ts";

/** A design's own lander, as the descent sums take it. */
export type Lander = Record<string, unknown> & { name: string; mass_kg: number; area_m2: number };

/** Something afloat in a world's air, and what its model is rebuilt from (none: it has a level, and no picture). */
export interface Afloat {
  id: string;
  name: string;
  p_bar: number;
  z_m: number;
  lat_deg: number;
  model: BuiltFrom | null;
  /** It does not float: held there on its engines with a line let down (HL1), by the design it is flown as. */
  held?: HeldThere & { design: string; stands: ShipState | null };
  /** On its way down into the air, or up out of it (DV1): `p_bar` is then nothing, `z_m` where it is at the date asked. */
  goes?: AirWay;
  /** It stays there on its engines, with nothing let down (DV1): how hard the air presses on its hull, its makers' rating being 1. */
  stays?: { strain: number };
  /** What it is flown down as. */
  lander?: Lander;
  /** The states of a craft that flies belly down. */
  belly?: ShipState[];
  /** What is docked with it there. */
  docked?: Pick<Afloat, "id" | "name" | "model" | "belly">[];
}

/** The campaign's constructs in a world's air, highest first (BM4): afloat, held on their engines, or on their way through it. `goes`: one to be shown on a way it is not on yet. */
export async function afloatIn(session: ViewSession, a: { system: string; body: string; since_present_s: number; choices: readonly ShipChoice[]; goes?: { id: string; way: AirWay } | null }): Promise<Afloat[]> {
  if (!session.shipsAt) return [];
  const [ships, scene] = await Promise.all([session.shipsAt({ at_s: a.since_present_s, system: a.system }), session.scene(a.system).catch(() => null)]);
  if (!ships.ok) return [];
  const subjects = scene?.ok ? scene.scene.subjects : [];
  const here = ships.ships.ships.flatMap((s) => (s.aloft && s.with === a.body ? [{ s, at: s.aloft }] : [])).sort((x, y) => x.at.p_bar - y.at.p_bar).slice(0, BUILT_MOST);
  const modelOf = (id: string) => {
    const c = subjects.find((x) => x.address === id);
    return builtFrom(session, c, c ? navShipOf(factOf(c, "construct.nav_ship"), a.choices) : null);
  };
  /** What a craft is drawn from, and how it flies. */
  const craftOf = async (id: string): Promise<Pick<Afloat, "model" | "belly" | "lander">> => {
    const c = subjects.find((x) => x.address === id);
    const ref = c ? designRefOf(factOf(c, DESIGN_FIELD)) : undefined;
    const d = ref ? (await designById(session as Parameters<typeof designById>[0], ref))?.design : undefined;
    const lands = (d as { lander?: Lander & { belly_down?: boolean } } | undefined)?.lander;
    return { model: await modelOf(id), ...(lands ? { lander: lands } : {}), ...(lands?.belly_down ? { belly: d?.states ?? [] } : {}) };
  };
  const going = ships.ships.ships.flatMap((s) => {
    const air = s.construct === a.goes?.id ? a.goes.way : s.with === a.body ? s.hop?.air : undefined;
    return air ? [{ s, air }] : [];
  });
  const ways = going.map(async ({ s, air }): Promise<Afloat> => ({ id: s.construct, name: s.name, p_bar: Number.NaN, z_m: heightOn(air.path, air.gone_s), lat_deg: s.hop?.lat_deg ?? 0, ...(await craftOf(s.construct)), goes: air }));
  const floating = await Promise.all(
    here.filter(({ s }) => s.construct !== a.goes?.id).map(async ({ s, at }): Promise<Afloat> => {
      // Nothing let down: a craft that dived there and stays on its engines.
      if (at.held && !(at.held.line.length_m > 0)) return { id: s.construct, name: s.name, p_bar: at.p_bar, z_m: at.z_m, lat_deg: at.lat_deg, ...(await craftOf(s.construct)), stays: { strain: at.strain ?? 0 } };
      const c = subjects.find((x) => x.address === s.construct);
      const moored = ships.ships.ships.filter((x) => x.kind === "docked" && x.with === s.construct && x.construct !== a.goes?.id);
      const docked = await Promise.all(moored.map(async (x) => ({ id: x.construct, name: x.name, ...(await craftOf(x.construct)) })));
      const design = c && at.held ? designRefOf(factOf(c, DESIGN_FIELD)) : undefined;
      return { ...(at.held && design ? { held: { ...at.held, design, stands: ((await designById(session as Parameters<typeof designById>[0], design))?.design.states ?? []).find((q) => q.id === at.held!.state) ?? null } } : {}), id: s.construct, name: s.name, p_bar: at.p_bar, z_m: at.z_m, lat_deg: at.lat_deg, model: await modelOf(s.construct), ...(docked.length ? { docked } : {}) };
    }),
  );
  return [...(await Promise.all(ways)), ...floating];
}

/** Whether a model is of a thing that rolls: some part of its build is a wheel by name. */
const onWheels = (m: BuiltFrom) => ((m.build as { parts?: { part?: string }[] } | undefined)?.parts ?? []).some((p) => /wheel/.test(p.part ?? ""));

/** The campaign's landed constructs within reach of a site, nearest first; `skip` is the party's ship, drawn as the lander. */
export async function builtRound(
  session: ViewSession,
  a: { system: string; body: string; radius_m: number; site: { lat: number; lon: number }; since_present_s: number; choices: readonly ShipChoice[]; skip?: string },
): Promise<LandingBuilt[]> {
  if (!session.shipsAt) return [];
  const [ships, scene] = await Promise.all([session.shipsAt({ at_s: a.since_present_s, system: a.system }), session.scene(a.system).catch(() => null)]);
  if (!ships.ok) return [];
  const rad = Math.PI / 180;
  const away = (g: { lat_deg: number; lon_deg: number }) => {
    const c = Math.sin(g.lat_deg * rad) * Math.sin(a.site.lat * rad) + Math.cos(g.lat_deg * rad) * Math.cos(a.site.lat * rad) * Math.cos((g.lon_deg - a.site.lon) * rad);
    // By the chord, so metres apart do not vanish in the cosine's rounding.
    const s = Math.sqrt(Math.sin(((g.lat_deg - a.site.lat) * rad) / 2) ** 2 + Math.cos(g.lat_deg * rad) * Math.cos(a.site.lat * rad) * Math.sin(((g.lon_deg - a.site.lon) * rad) / 2) ** 2);
    return (c > 0.9 ? 2 * Math.asin(Math.min(1, s)) : Math.acos(Math.max(-1, Math.min(1, c)))) * a.radius_m;
  };
  const near = ships.ships.ships
    .flatMap((s) => (s.ground && s.with === a.body && s.construct !== a.skip ? [{ s, g: s.ground, d: away(s.ground) }] : []))
    .filter((x) => x.d <= BUILT_REACH_M)
    .sort((x, y) => x.d - y.d)
    .slice(0, BUILT_MOST);
  const subjects = scene?.ok ? scene.scene.subjects : [];
  const out = await Promise.all(
    near.map(async ({ s, g }): Promise<LandingBuilt | null> => {
      const c = subjects.find((x) => x.address === s.construct);
      const model = await builtFrom(session, c, c ? navShipOf(factOf(c, "construct.nav_ship"), a.choices) : null, a.since_present_s);
      const known = session.knownTo ? await session.knownTo(s.construct) : null;
      const hidden = !!known?.ok && tableOf(known.value)?.landmark === "gm_only";
      // Its own drives are read only for a thing that has wheels to drive on.
      const log = model && c?.facts.length && onWheels(model) ? await session.flightLog({ construct: s.construct }).catch(() => null) : null;
      const driven_m = log?.ok ? Math.round(drivenIn(log.log, a.radius_m, a.since_present_s)) : 0;
      return model ? { id: s.construct, name: s.name, lat_deg: g.lat_deg, lon_deg: g.lon_deg, ...(g.wrecked !== undefined ? { wrecked: g.wrecked } : {}), ...(g.faces_deg !== undefined ? { faces_deg: g.faces_deg } : {}), ...(g.buried !== undefined ? { buried: g.buried } : {}), ...(driven_m ? { driven_m } : {}), ...(hidden ? { gm_only: true } : {}), model } : null;
    }),
  );
  return out.filter((x) => x !== null) as LandingBuilt[];
}
