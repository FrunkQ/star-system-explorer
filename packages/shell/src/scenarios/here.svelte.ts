// What a mission plan made by hand picks from (MS5): the open system's worlds, every ship design here, and the second
// in view. The Mission scenarios screen keeps it; the kinds table reads it.
import type { PlanHere } from "../../../ui-contract/src/index.ts";

export const planHere: { -readonly [K in keyof PlanHere]: PlanHere[K] } = $state({ worlds: [], ships: [], at_s: 0 });
