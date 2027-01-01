// A ship's standing orders (RO2, RF3): where it goes in turn, what it does there, and whether it goes round again. Kept
// on the ship as `orders.*`; the kernel's `route` flies them as the campaign's date moves. Nothing here plans a flight.
import type { RecordRead } from "./constructs.ts";

/** The program that flies standing orders (pack sse.base-ship-roles). */
export const ROUTE = "route";

export interface OrderStop {
  to: string;
  hold_days?: number;
  /** "refuel": fill the tanks and make up the stores there before going on, or stay and say why; "refuel_if_can": go on without. */
  do?: "refuel" | "refuel_if_can";
}

export interface ShipOrders {
  stops: OrderStop[];
  loop: boolean;
  /** It is flying them now. */
  running: boolean;
  made: number;
  /** Why it cannot go on, when it cannot. */
  stuck?: string;
}

/** The orders a ship's record holds; stops written as a bare place read as one. */
export function ordersOf(record: RecordRead, running: boolean): ShipOrders {
  const kept = new Map((record.kept as { kind: string; value: unknown }[]).map((k) => [k.kind, k.value]));
  const raw = kept.get("orders.stops");
  const stops = (Array.isArray(raw) ? raw : []).flatMap((s): OrderStop[] => {
    if (typeof s === "string") return [{ to: s }];
    const o = s as { to?: unknown; hold_days?: unknown; do?: unknown };
    if (typeof o?.to !== "string") return [];
    return [{ ...o, to: o.to, ...(typeof o.hold_days === "number" ? { hold_days: o.hold_days } : {}), ...(o.do === "refuel" || o.do === "refuel_if_can" ? { do: o.do } : {}) } as OrderStop];
  });
  const stuck = kept.get("orders.stuck");
  return {
    stops,
    loop: kept.get("orders.repeat") === "loop",
    running,
    made: Number(kept.get("orders.stops_made") ?? 0),
    ...(typeof stuck === "string" && stuck ? { stuck } : {}),
  };
}

/** What it is doing with its orders, in one line. */
export function ordersWords(o: ShipOrders, name: (address: string) => string): string {
  if (!o.stops.length) return "It has no orders: it flies when you send it.";
  if (o.stuck) return `It is waiting: ${o.stuck}.`;
  if (!o.running) return "Its orders are not started.";
  if (!o.loop && o.made >= o.stops.length) return `On its last orders, to ${name(o.stops[o.stops.length - 1]!.to)}.`;
  return o.loop ? "Flying its round." : "Flying its orders.";
}
