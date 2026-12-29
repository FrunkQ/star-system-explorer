// What a craft of the campaign flies as when the party takes it (P3D1), the same from its card on the map as from Ships
// and stations: the kernel's sums of its own build or of the design it is built to, with what it has aboard, else the
// nav ship it names.
import { factOf } from "./constructs.ts";
import { navShipOf } from "./party.ts";
import { DESIGN_FIELD, buildOf } from "./picture.ts";
import type { PlayerSubject } from "./player-scene.ts";
import { IN_SYSTEM_SHIPS } from "./voyage.ts";
import { shipChoices, type NavShip } from "./route.ts";
import type { ViewSession } from "./session.ts";
import { STATE_FIELD, aboardOf, craftStateOf, designRefOf } from "./ship-design.ts";
import type { ShipSumsAsk } from "./ship-sums.ts";

/** What to ask the kernel to sum for a craft; null for one with neither a build nor a design. */
export function sumsAskOf(s: PlayerSubject): ShipSumsAsk | null {
  const v = factOf(s, DESIGN_FIELD);
  const design = designRefOf(v);
  if (design) {
    const state = craftStateOf(factOf(s, STATE_FIELD))?.state;
    return { design, aboard: aboardOf(s.facts), ...(state ? { state } : {}) } as ShipSumsAsk;
  }
  const build = buildOf(v);
  return build ? ({ build } as ShipSumsAsk) : null;
}

/** The ship record a craft flies on, or null when nothing says how it flies. */
export async function navFor(session: ViewSession, s: PlayerSubject): Promise<string | NavShip | null> {
  const ask = sumsAskOf(s);
  if (!ask) {
    const st = session.stack();
    return navShipOf(factOf(s, "construct.nav_ship"), shipChoices(IN_SYSTEM_SHIPS, [...st.base, ...(st.campaign ? [st.campaign] : [])] as unknown as Parameters<typeof shipChoices>[1]));
  }
  let r = await session.shipSums(ask);
  // A state its design no longer names counts for nothing: it flies as built (as the kernel's flights read it).
  if (!r.ok && "state" in ask && ask.state) r = await session.shipSums({ ...ask, state: undefined } as ShipSumsAsk);
  return r.ok ? (r.sums.record as unknown as NavShip) : null;
}
