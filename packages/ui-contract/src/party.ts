// The party's ship (landing run-through, blocker 4): the one construct the
// table travels in, carried from Ships and stations to Voyages to Land. The GM
// picks it; Voyages starts where it is and moves it on arrival; Land offers it
// as the lander, flown on its own numbers (plan_descent `{ship}`). Kept with
// the campaign save. Where it is will move to the construct's flight log in
// the record; until then `at` is the table's own note of it.
import { systemOf } from "./address.ts";
import type { Json } from "./json.ts";
import { FUEL_FIELDS, KG_PER_T, fuelNow, shipRecordOf, tonnesWords, type FuelShip } from "./manifest.ts";
import { pushWords, type NavShip, type ShipChoice } from "./route.ts";

export interface PartyShip {
  /** The construct's address. */
  ship: string;
  /** Its name, as the table calls it. */
  name: string;
  /** Its nav ship: a stock id or the pack's ship object, as Voyages sends it. */
  nav: string | NavShip;
  /** The body (or system) it is at now. */
  at: string;
  /** The last voyage flown, for the players' screens. */
  voyage?: { from: string; to: string; days: number; depart_yr?: number };
  /** The flight it is on (TV10): `at` follows it on the campaign clock, empty while the ship is between places. */
  flight?: import("./flight.ts").Flight;
  /** The GM has handed the players the flight controls (TV15): a player seat may pick a course. */
  flight_controls?: boolean;
}

/** The nav ship a construct names (`construct.nav_ship`), among the picker's rows; null when it names none known. */
export function navShipOf(navShip: unknown, choices: readonly ShipChoice[]): string | NavShip | null {
  if (typeof navShip !== "string") return null;
  const c = choices.find((x) => x.id === navShip);
  return c ? (c.ship ?? c.id) : null;
}

/** The lander to send plan_descent for the party's ship. */
export function partyLander(p: PartyShip): Json {
  return { ship: p.nav as Json };
}

/**
 * Where a voyage starts: the party's ship if it is in this system, else the
 * GM's selected world if it is one of the places, else the fallback.
 */
export function voyageStart(places: readonly string[], party: PartyShip | null | undefined, selection: string | null | undefined, fallback: string): string {
  if (party && places.includes(party.at)) return party.at;
  if (selection) {
    // A moon or a construct picks the world it belongs to.
    const hit = places.filter((p) => selection === p || selection.startsWith(`${p}/`)).sort((a, b) => b.length - a.length)[0];
    if (hit) return hit;
  }
  return fallback;
}

/** The system a place is in: its address up to the `sys:` part (a system's own address is its own). */
export function systemOfPlace(address: string): string | null {
  return systemOf(address);
}

/** The ship-picker rows with the party's ship first, when the campaign has one (Voyages, in a system and between stars). */
export const PARTY_CHOICE = "party";
export function withPartyChoice<R extends ShipChoice>(rows: R[], party: PartyShip | null): (R | ShipChoice)[] {
  if (!party) return rows;
  const like = typeof party.nav === "string" ? rows.find((r) => r.id === party.nav) : undefined;
  const drive = like?.drive ?? (typeof party.nav === "string" ? "" : rows.find((r) => r.ship === party.nav)?.drive ?? pushWords(party.nav.accel_g));
  return [{ id: PARTY_CHOICE, name: `${party.name} (the party's ship)`, drive, ...(typeof party.nav === "string" ? {} : { ship: party.nav }) } as ShipChoice, ...rows];
}

/**
 * The party's ship as it is now, for planning (fuel gauges, MC4): its own numbers from the kernel with the tanks at the
 * levels kept on its record at `at_s` (full when never set). Null when the kernel cannot resolve it.
 */
export async function partyShipNow(
  session: Parameters<typeof shipRecordOf>[0] & { record?: (a: string, at_s?: bigint) => Promise<{ ok: true; record: { kept: { kind: string; value: Json }[] } } | { ok: false }> },
  party: PartyShip,
  at_s?: bigint | null,
): Promise<FuelShip | null> {
  // At the campaign's now (`campaignSecond`): a committed flight keeps each arrival's levels dated at that arrival.
  const read = session.record ? session.record(party.ship, at_s ?? undefined) : Promise.resolve({ ok: false as const });
  const [r, own] = await Promise.all([shipRecordOf(session, party.nav), read]);
  if (!r.ok) return null;
  const kept: Record<string, unknown> = own.ok ? Object.fromEntries(own.record.kept.map((k) => [k.kind, k.value])) : {};
  return fuelNow(r.ship as unknown as FuelShip, (k) => kept[k]);
}

/** What the tanks hold after a draw-down, in words for the voyage panel ("Tanks now: reaction mass 25.6 t, jump fuel 40.0 t."). */
export function tanksWords(writes: readonly { kind: string; value: number }[]): string | null {
  if (!writes.length) return null;
  return `Tanks now: ${writes.map((w) => `${w.kind === FUEL_FIELDS.jump ? "jump fuel" : "reaction mass"} ${tonnesWords(w.value / KG_PER_T)}`).join(", ")}.`;
}
