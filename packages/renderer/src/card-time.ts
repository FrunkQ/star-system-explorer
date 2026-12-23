// The card's own time for a picture, from three.js's timestamp queries. `resolveTimestampsAsync` answers with the last
// frame it knows alone, however many were drawn since it was last read, so dividing that by their number told the
// quality governor a third of the truth on a busy card and it never acted (RTX 4070, 23 Dec 2026: 6 ms told, 18 to 21
// taken). The pool keeps every pass it read, by name: their sum over the pictures they drew is a picture's time.

/** What is read of three's renderer: its backend's query pool for drawing. */
interface Timed {
  backend: { timestampQueryPool?: { render?: { timestamps?: ReadonlyMap<string, number> } | null } };
}

/** The mean card time of the `pictures` drawn since the last read, ms, once `last` (the read's own answer) is in; null
 * where the card said nothing. */
export function cardTime(renderer: unknown, last: unknown, pictures: number): number | null {
  const passes = (renderer as Timed).backend?.timestampQueryPool?.render?.timestamps;
  if (!passes || passes.size === 0) return typeof last === "number" && last > 0 ? last : null;
  let sum = 0;
  for (const ms of passes.values()) sum += ms;
  return sum > 0 ? sum / Math.max(1, pictures) : null;
}
