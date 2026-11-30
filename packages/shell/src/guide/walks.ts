// The walks the app ships (GW1, GW2): one document each in documents/walks/, read here and nowhere else. A pack can
// add its own later through the same `sse.guide/1` shape.
import type { GuideDoc } from "../../../ui-contract/src/index.ts";
import zoomOut from "../documents/walks/zoom-out.walk.json";

export const WALKS: readonly GuideDoc[] = [zoomOut as GuideDoc];

export function walkById(id: string): GuideDoc | null {
  return WALKS.find((w) => w.id === id) ?? null;
}
