// The kinds table (track MK): what can be made by hand from parts. A new kind is a row here, whose record module says
// its blank, its sheets and its check. Pages are the first (PP2), mission plans the second (MS5).
import { pageKind, type FieldChoice, type MakeKind } from "../../../ui-contract/src/index.ts";

/** `screens`: the app's screens by name, for a page's "opens". */
export const makeKinds = (screens: readonly FieldChoice[]): readonly MakeKind[] => [pageKind(screens)];
