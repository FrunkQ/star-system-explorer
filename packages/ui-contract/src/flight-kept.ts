// The party's ship picked up as its flight log has it (P3D1): a ship made the party's while it waits, flies or drifts
// keeps the flight it is on. Where it is comes from the kernel's `flight_now`; the flight's legs are read back from the
// log `commit_flight` wrote (its pieces and stops carry the flight's id), so nothing is solved or written here.
import type { Json } from "./json.ts";
import type { Flight, FlightLeg } from "./flight.ts";
import type { RecordRead } from "./constructs.ts";
import { FUEL_FIELDS } from "./manifest.ts";
import { fromPresent } from "./present.ts";

type Row = { from_s?: number; to_s?: number | null; at_s?: number; src?: string; type?: string; place_id?: string; state?: { kind?: string; course?: { kind?: string }; leg?: { means?: string } } };

/** A steady burn is planned as a torch and written, once solved, as the two burns it is. */
const plannedAs = (kind?: string) => (kind === "two_burns" ? "torch" : kind);

/** The flight a log has the ship on at `now_s`, or waiting for next; null once the last one has arrived. */
export function flightInLog(log: Json, ship: string, now_s: number): Flight | null {
  const o = (log ?? {}) as { pieces?: Row[]; events?: Row[] };
  const flights = new Map<string, { legs: FlightLeg[]; from: string }>();
  const ids = [...new Set((o.pieces ?? []).map((p) => p.src).filter((x): x is string => !!x?.startsWith("flight:")))];
  for (const id of ids) {
    const mine = (o.events ?? []).filter((e) => e.src === id).sort((a, b) => Number(a.at_s) - Number(b.at_s));
    const moving = (o.pieces ?? []).filter((p) => p.src === id && (p.state?.kind === "course" || p.state?.kind === "between_stars")).sort((a, b) => Number(a.from_s) - Number(b.from_s));
    const out = mine.find((e) => e.type === "depart");
    const legs: FlightLeg[] = [];
    let from = out?.place_id ?? "";
    let start = Number(out?.at_s);
    for (const e of mine.filter((x) => x.type === "arrive")) {
      const to_s = Number(e.at_s);
      const first = moving.find((p) => Number(p.from_s) >= start && Number(p.from_s) < to_s);
      if (!first || !e.place_id) break;
      legs.push({ from, to: e.place_id, from_s: start, leave_s: Number(first.from_s), to_s, course: plannedAs(first.state?.course?.kind) ?? first.state?.leg?.means ?? "" });
      from = e.place_id;
      start = to_s;
    }
    if (out && legs.length) flights.set(id, { legs, from: out.place_id ?? "" });
  }
  const live = [...flights].filter(([, f]) => now_s < f.legs[f.legs.length - 1]!.to_s).sort(([, a], [, b]) => a.legs[0]!.from_s - b.legs[0]!.from_s)[0];
  if (!live) return null;
  const [id, f] = live;
  return { id, ship, from: f.from, stops: f.legs.map((l) => l.to), depart_s: f.legs[0]!.from_s, arrive_s: f.legs[f.legs.length - 1]!.to_s, legs: f.legs };
}

/** What `whereShipIs` asks of the session: the kernel's word on where it is, and the log as written. */
export interface WhereDoor {
  flightNow?(ask: { construct: string; at_s: number; system?: string }): Promise<{ ok: true; now: Json } | { ok: false }>;
  flightLog?(ask: { construct: string; system?: string }): Promise<{ ok: true; log: Json } | { ok: false }>;
  record?(address: string, at_s?: number | bigint): Promise<{ ok: true; record: RecordRead } | { ok: false }>;
}

/** The flight with what each leg leaves in the tanks, as the ship's record holds it for that arrival. */
async function withTanks(door: WhereDoor, f: Flight): Promise<Flight> {
  if (!door.record) return f;
  const fuels = Object.values(FUEL_FIELDS) as string[];
  const legs = await Promise.all(
    f.legs.map(async (l) => {
      const r = await door.record!(f.ship, fromPresent(l.to_s));
      const left = r.ok ? r.record.kept.flatMap((k) => (fuels.includes(k.kind) && typeof k.value === "number" ? [[k.kind, k.value] as const] : [])) : [];
      return left.length ? { ...l, tanks: Object.fromEntries(left) } : l;
    }),
  );
  return { ...f, legs };
}

const parentOf = (a: string) => a.slice(0, a.lastIndexOf("/"));
const UNDER_WAY = new Set(["burning", "before_capture", "between_stars", "adrift"]);

/**
 * Where a ship is as the party takes it up: its place (empty while it is between places) and the flight it is on. A ship
 * with no log of its own is at the place its address says; one that is docked is where the craft that holds it is.
 */
export async function whereShipIs(door: WhereDoor, ship: string, system: string, now_s: number | null): Promise<{ at: string; flight?: Flight }> {
  const home = { at: parentOf(ship) };
  if (now_s === null || !door.flightNow || !door.flightLog) return home;
  const at_s = Math.round(now_s);
  const r = await door.flightNow({ construct: ship, at_s, system });
  if (!r.ok) return home;
  const now = r.now as { stage?: string; at?: string | null };
  const kept = await door.flightLog({ construct: ship, system });
  const live = kept.ok ? flightInLog(kept.log, ship, now_s) : null;
  const flight = live && (await withTanks(door, live));
  // Round the star with no flight ahead: put there by hand it is at the system, left there by a flight it drifts.
  const flown = kept.ok && ((kept.log as { pieces?: Row[] }).pieces ?? []).some((p) => p.src?.startsWith("flight:"));
  if (UNDER_WAY.has(now.stage ?? "") || (now.stage === "coasting" && (flight || flown || home.at !== system))) return { at: "", ...(flight ? { flight } : {}) };
  if ((now.stage === "docked" || now.stage === "mounted") && now.at && now.at !== ship) {
    const held = await whereShipIs(door, now.at, system, now_s);
    return { at: held.at, ...(flight ? { flight } : {}) };
  }
  return { at: now.at || home.at, ...(flight ? { flight } : {}) };
}
