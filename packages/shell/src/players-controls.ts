import type { ViewControlsSpec } from "../../ui-contract/src/index.ts";

/** What the players' chart draws (LN1): every band's light as the colour of each mark. A field is drawn round a world on
 * a view, not on a mark; the chart paints one band at a time. */
export const PLAYERS_CHART_CONTROLS: ViewControlsSpec = { styles: { chart: true }, flat: true, bands: { visible: true, infrared: true, ultraviolet: true, xray: true, radio: true, mag: "The players' chart paints light on its marks: a field is drawn round a world on a view" }, composite: { chart: "The players' chart paints its marks in one band" } };
