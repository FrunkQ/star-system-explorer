// The walks the app ships (GW1, GW2): one document each in documents/walks/, read here and nowhere else, in the
// front page's order (Edit, Play, Explore). A pack can add its own later through the same `sse.guide/1` shape.
import type { GuideDoc } from "../../../ui-contract/src/index.ts";
import buildAShip from "../documents/walks/build-a-ship.walk.json";
import buildAWorld from "../documents/walks/build-a-world.walk.json";
import runAGame from "../documents/walks/run-a-game.walk.json";
import planATrip from "../documents/walks/plan-a-trip.walk.json";
import findAStory from "../documents/walks/find-a-story.walk.json";
import ageTheSun from "../documents/walks/age-the-sun.walk.json";
import sendAPostcard from "../documents/walks/send-a-postcard.walk.json";
import zoomOut from "../documents/walks/zoom-out.walk.json";
import askWhy from "../documents/walks/ask-why.walk.json";
import landOnAWorld from "../documents/walks/land-on-a-world.walk.json";
import jungleDrop from "../documents/walks/jungle-drop.walk.json";
import growASystem from "../documents/walks/grow-a-system.walk.json";

export const WALKS: readonly GuideDoc[] = [buildAShip, buildAWorld, runAGame, planATrip, findAStory, ageTheSun, sendAPostcard, zoomOut, askWhy, landOnAWorld, jungleDrop, growASystem].map((w) => w as GuideDoc);

export function walkById(id: string): GuideDoc | null {
  return WALKS.find((w) => w.id === id) ?? null;
}
