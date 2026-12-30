// The kinds table (track MK): what can be made by hand from parts. A new kind is a row here, whose record module says
// its blank, its sheets and its check. Pages are the first (PP2), mission plans the second (MS5).
import { pageKind, planKind, type FieldChoice, type MakeKind, type PlanHere } from "../../../ui-contract/src/index.ts";

/** `screens`: the app's screens by name, for a page's "opens". `here`: the worlds and ships a plan can pick. */
export const makeKinds = (screens: readonly FieldChoice[], here: () => PlanHere): readonly MakeKind[] => [pageKind(screens), planKind(here)];
