// What two craft being joined are told by, measured from their builds: how each is built for the sums of their turn (AT2),
// and where one coming in starts from (AT3). The card's rows share it.
import { buildOf, craftStateOf, designRefOf, DESIGN_FIELD, factOf, FUEL_FIELDS, fuelGauges, sincePresent, STATE_FIELD, type FuelGauge, type FuelShip, type HeadingSaid, type LineEnds, type LineMade, type ShipNow, type ShipsAt, type ViewSession } from "../../../ui-contract/src/index.ts";
import { comeFrom, dockPlaces, lineEnd, turning, usualPlace, type Berth, type BuildRecipe, type Come, type SpaceModel } from "../../../renderer/src/index.ts";
import { standing } from "../../system-3d/src/crafts.ts";
import { CraftModels } from "../../system-chart/src/crafts-here.ts";

interface Advance {
  id: string;
  name: string;
  mark?: string;
  sets?: Record<string, number>;
}
export interface Cable {
  id: string;
  name: string;
  strength_j_kg: number;
  mark: string;
}
/** What a line can be made of: the tech advances in force that say their strength for their weight. */
export async function cablesOf(session: ViewSession): Promise<Cable[]> {
  const r = await session.settingsOfEach(["tech"]);
  const mark = (m: string | undefined) => (m === "built" ? "" : m === "not yet built" ? " (not yet made)" : ` (${m ?? "unsourced"})`);
  // A setting with a ladder of its own has what is on that and above it, not the built-in one's.
  const all = (r.tech ?? []) as { ladder?: unknown; advances?: Advance[] }[];
  return all.slice(Math.max(0, all.map((t) => !!t.ladder).lastIndexOf(true))).flatMap((t) => t.advances ?? []).flatMap((a) => (a.sets?.strength_for_weight ? [{ id: a.id, name: a.name, strength_j_kg: a.sets.strength_for_weight, mark: mark(a.mark) }] : []));
}
/** The line two are joined by until another is chosen. */
export const USUAL_CABLE = "aramid";
export const USUAL_KG_M = 20;
export async function usualLine(session: ViewSession): Promise<LineMade | null> {
  const all = await cablesOf(session);
  const c = all.find((x) => x.id === USUAL_CABLE) ?? all[0];
  return c ? { name: c.name, strength_j_kg: c.strength_j_kg, kg_m: USUAL_KG_M } : null;
}

/** Both as the sums take them: each one's weight, where it is, and the door it is held by. Null when either has no build to weigh. */
export async function endsOf(session: ViewSession, on: SpaceModel, held: SpaceModel, recipeOf: (m: SpaceModel) => BuildRecipe | null, doors: { on: string | null | undefined; held: string | null | undefined }): Promise<LineEnds | null> {
  const one = async (m: SpaceModel, door: string | null | undefined) => {
    const build = recipeOf(m);
    if (!build) return null;
    const r = await session.shipSums({ build });
    const places = dockPlaces(m);
    const at = places.find((p) => p.id === door) ?? usualPlace(places);
    return r.ok && r.sums.totals ? lineEnd(m, r.sums.totals, at.at, at.facing) : null;
  };
  const [a, b] = await Promise.all([one(on, doors.on), one(held, doors.held)]);
  return a && b ? { on: a, held: b } : null;
}

/** Does it turn by itself: told to, or by the state it stands in? One of a pair does not: the pair does. */
export const turnsAlone = (s: ShipNow, m: SpaceModel, all: readonly ShipNow[]): boolean => !s.held && !all.some((x) => x.held?.on === s.construct && x.held.line) && (!!s.heading?.turn || !!m.pose?.spin);

/** The turn a state gives, as a heading, so that what comes in to it can match it. Null where it has none, or is told its own. */
export function spinHeading(s: ShipNow, m: SpaceModel, at_s: number): HeadingSaid | null {
  const spin = m.pose?.spin;
  if (!spin || s.heading?.turn) return null;
  const [x, y] = turning(spin, [1, 0, 0], [0, 1, 0], 0);
  return { of: "orbit", x, y, turn: { hz: spin.rpm / 60, axis: spin.axis as [number, number, number], from_s: at_s } };
}

/** Where `ship` starts from as it comes in to its berth on `on`, both as they stand at `at_s`; null when they are not round the same world. */
export function comes(now: ShipsAt, ship: string, on: string, models: { ship: SpaceModel; on: SpaceModel }, berth: Berth, over_s: number): Come | null {
  const two = CraftModels.placed({ ...now, ships: now.ships.filter((s) => s.construct === ship || s.construct === on), elsewhere: now.elsewhere.filter((s) => s.construct === ship || s.construct === on) });
  const at = standing(two.map((c) => ({ ...c, model: c.id === ship ? models.ship : models.on })), 0);
  const [own, carrier] = [at.find((c) => c.id === ship), at.find((c) => c.id === on)];
  if (!own?.axes || !carrier?.axes || own.with !== carrier.with) return null;
  return comeFrom({ r_m: carrier.near.r_m, axes: carrier.axes }, { r_m: own.near.r_m, axes: own.axes }, berth, models.on.radius_m + models.ship.radius_m, over_s);
}
/** The campaign's second a date is, as the kernel counts them. */
export const secondsNow = (at_s: bigint): number => Math.round(Number(sincePresent(at_s)));

/** One craft's propellant tanks: what is in them now, of how much, and whether the record keeps a level yet. Null with no build or no tanks. */
export type Tanks = FuelGauge & { kept: boolean };
export async function tanksOf(session: ViewSession, system: string, id: string, at_s: bigint): Promise<Tanks | null> {
  const [r, own] = await Promise.all([session.scene(system), session.record?.(id, at_s)]);
  const subject = r.ok ? r.scene.subjects.find((s) => s.address === id) : undefined;
  if (!subject) return null;
  const made = factOf(subject, DESIGN_FIELD);
  const [design, build] = [designRefOf(made), buildOf(made)];
  if (!design && !build) return null;
  const state = craftStateOf(factOf(subject, STATE_FIELD))?.state;
  const ask = design ? { design } : { build };
  let sums = await session.shipSums({ ...ask, ...(state ? { state } : {}) });
  // A state its design no longer names counts for nothing.
  if (!sums.ok && state) sums = await session.shipSums(ask);
  if (!sums.ok) return null;
  const kept = own?.ok ? Object.fromEntries(own.record.kept.map((k) => [k.kind, k.value])) : {};
  const g = fuelGauges(sums.sums.record as unknown as FuelShip, (k) => kept[k]).find((x) => x.tank === "propellant");
  return g ? { ...g, kept: typeof kept[FUEL_FIELDS.propellant] === "number" } : null;
}
/** What crosses when so much is asked for: no more than there is, nor than there is room for. */
export const crosses = (t: number, from: Pick<FuelGauge, "now_t">, to: Pick<FuelGauge, "now_t" | "full_t">): number => Math.max(0, Math.min(Number.isFinite(t) ? t : 0, from.now_t, to.full_t - to.now_t));
