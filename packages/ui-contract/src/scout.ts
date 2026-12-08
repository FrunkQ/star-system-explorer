// DN5: who may go down to a world's ground without landing (Alex, 7 Dec 2026: "great on a GM view... player view should
// not allow it by default - they need to land... for GMs 'scouting for locations' it is a great tool").
//
// It is a need in the one permission check (access.ts, AC1): the GM, and any seat with full control, hold every need;
// a player holds it only when their seat lists the role. Until that check is on main this reads the seat's authority,
// which is what `holds(caller, NEED_SCOUT)` answers for every seat that lists no roles.
import type { Seat } from "./seat.ts";

/** The need for the zoom down to the ground and a press on a map that puts the eye there (`groundPlace`). */
export const NEED_SCOUT = "scout";

/** May this seat go down to the ground without landing? */
export function mayScout(seat: Pick<Seat, "authority"> & { roles?: readonly string[] } | null | undefined): boolean {
  return !!seat && (seat.authority === "gm" || (seat.roles ?? []).includes(NEED_SCOUT));
}
