// What stands on the ground round a landing site (GC1): the campaign's landed constructs near it, each with what its
// model is rebuilt from, so the game master's screen and every seat draw the same things. Reads only.
import { buildOf, designById, designOf, designRefOf, DESIGN_FIELD, factOf, navShipOf, shipRecordOf, type BuiltFrom, type Json, type LandingBuilt, type NavShip, type PlayerSubject, type ShipChoice, type ViewSession } from "../../../ui-contract/src/index.ts";
import { lookOf, type BuildRecipe } from "../../../renderer/src/index.ts";
import { packParts } from "./held-here.ts";

/** How far off things are drawn, and the most of them: nearest first. */
export const BUILT_REACH_M = 12000;
export const BUILT_MOST = 40;

const plain = <T>(v: unknown): T => JSON.parse(JSON.stringify(v)) as T;

/**
 * What a construct's model is rebuilt from: the build kept with it, else the build of the design it names, else its nav
 * ship's record (or `nav`, a party ship's) with its design's style. Null when it says none of them: it has a place,
 * and no picture.
 */
export async function builtFrom(session: ViewSession, subject: PlayerSubject | undefined, nav: string | NavShip | null): Promise<BuiltFrom | null> {
  const fact = subject ? factOf(subject, DESIGN_FIELD) : undefined;
  const own = subject ? buildOf(fact) : null;
  const ref = designRefOf(fact);
  const named = !own && ref ? await designById(session as Parameters<typeof designById>[0], ref) : null;
  const made = named?.design.made as { build?: unknown; stated?: unknown } | undefined;
  const build = own ?? (made?.build as Record<string, unknown> | undefined) ?? null;
  if (nav === null) return build ? plain<BuiltFrom>({ build }) : null;
  const r = await shipRecordOf(session, nav);
  if (!r.ok) return build ? plain<BuiltFrom>({ build }) : null;
  // A design from a pack brings its own paint and states; one that gives no paint is somebody's known craft, so no
  // stripe or number is made up for it (livery.ts `standardLivery`).
  const paint = named ? { look: { bands: [], number: null, ...lookOf(named.design) }, ...(named.design.states ? { states: named.design.states } : {}) } : {};
  const recipe = subject ? designOf(fact) : null;
  const sums = build ? null : await session.shipSums({ ship: r.ship }).catch(() => null);
  return plain<BuiltFrom>({ ship: r.ship, needs: sums?.ok ? sums.sums.needs : null, style: recipe?.style ?? "", seed: recipe?.seed ?? 1, ...(recipe?.overrides ? { overrides: recipe.overrides } : {}), ...(build ? { build } : {}), ...paint });
}

/** The craft in orbit of a world, in the kernel's order, each by the design it names or the build kept with it; `skip` is the party's ship. */
export async function craftOverhead(session: ViewSession, a: { system: string; body: string; since_present_s: number; skip?: string }): Promise<{ design?: string; build?: unknown }[]> {
  if (!session.shipsAt) return [];
  const [ships, scene] = await Promise.all([session.shipsAt({ at_s: a.since_present_s, system: a.system }), session.scene(a.system).catch(() => null)]);
  if (!ships.ok || !scene?.ok) return [];
  return ships.ships.ships.flatMap((s) => {
    const c = !s.ground && !s.aloft && s.with === a.body && s.construct !== a.skip ? scene.scene.subjects.find((x) => x.address === s.construct) : undefined;
    const fact = c ? factOf(c, DESIGN_FIELD) : undefined;
    const [design, build] = [designRefOf(fact), buildOf(fact)];
    return design || build ? [{ ...(design ? { design } : {}), ...(build ? { build } : {}) }] : [];
  });
}

/** Something afloat in a world's air, and what its model is rebuilt from (none: it has a level, and no picture). */
export interface Afloat {
  id: string;
  name: string;
  p_bar: number;
  z_m: number;
  lat_deg: number;
  model: BuiltFrom | null;
}

/** The campaign's constructs afloat in a world's air, highest first (BM4). */
export async function afloatIn(session: ViewSession, a: { system: string; body: string; since_present_s: number; choices: readonly ShipChoice[] }): Promise<Afloat[]> {
  if (!session.shipsAt) return [];
  const [ships, scene] = await Promise.all([session.shipsAt({ at_s: a.since_present_s, system: a.system }), session.scene(a.system).catch(() => null)]);
  if (!ships.ok) return [];
  const subjects = scene?.ok ? scene.scene.subjects : [];
  const here = ships.ships.ships.flatMap((s) => (s.aloft && s.with === a.body ? [{ s, at: s.aloft }] : [])).sort((x, y) => x.at.p_bar - y.at.p_bar).slice(0, BUILT_MOST);
  return Promise.all(
    here.map(async ({ s, at }) => {
      const c = subjects.find((x) => x.address === s.construct);
      return { id: s.construct, name: s.name, p_bar: at.p_bar, z_m: at.z_m, lat_deg: at.lat_deg, model: await builtFrom(session, c, c ? navShipOf(factOf(c, "construct.nav_ship"), a.choices) : null) };
    }),
  );
}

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
  // What a pack's own design uses that the app's parts pack has not got goes with it.
  const partsFor = near.length ? await packParts(session.stack().base) : null;
  const out = await Promise.all(
    near.map(async ({ s, g }): Promise<LandingBuilt | null> => {
      const c = subjects.find((x) => x.address === s.construct);
      const model = await builtFrom(session, c, c ? navShipOf(factOf(c, "construct.nav_ship"), a.choices) : null);
      const own = model?.build ? (partsFor?.(model.build as unknown as BuildRecipe) ?? []) : [];
      if (model && own.length) model.parts = plain<Json[]>(own);
      return model ? { id: s.construct, name: s.name, lat_deg: g.lat_deg, lon_deg: g.lon_deg, ...(g.wrecked !== undefined ? { wrecked: g.wrecked } : {}), model } : null;
    }),
  );
  return out.filter((x) => x !== null) as LandingBuilt[];
}
