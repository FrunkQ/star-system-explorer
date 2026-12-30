// The colours of the ship's tube, in the shape every display takes (`TubeInks`, ui-contract tube.ts, when the campaign's
// second colour lands). Until then: the landing display's own green and red.
import { ALERT_GROUND, SCREEN_RED, SHIP_SCREEN } from "../../../renderer/src/index.ts";

export interface DisplayInks {
  ink: string;
  /** What the flight is after. */
  target: string;
  alert: string;
  /** The picture's own lines in a red alert. */
  alertPicture: string;
  ground: string;
  /** Words written on the alert's own colour. */
  alertWords: string;
}
export const GREEN_AND_RED: DisplayInks = { ink: SHIP_SCREEN.ink, target: SCREEN_RED, alert: SCREEN_RED, alertPicture: ALERT_GROUND, ground: SHIP_SCREEN.ground, alertWords: SHIP_SCREEN.ground };
