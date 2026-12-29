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

/** Reads the card's time back after each picture, a picture late, so the pool of queries never fills. */
export interface CardClock {
  /** The card's own time for the last pictures drawn, ms; null where the device cannot say, or has not yet. */
  readonly ms: number | null;
  /** The device can say, so a time is coming. */
  readonly timed: boolean;
  /** A picture was drawn. `more`: the card also made something kept for later, so its time is not the picture's: null until
   * a read of pictures alone. */
  drawn(more?: boolean): void;
}

/** A renderer's card clock: it says nothing where timing was not asked for or the device has no timestamp queries. */
export function cardClock(renderer: { backend: unknown; resolveTimestampsAsync(type: "render"): Promise<unknown> }): CardClock {
  const timed = !!(renderer.backend as { trackTimestamp?: boolean }).trackTimestamp;
  let ms: number | null = null;
  let reading = false;
  let unread = 0;
  let mixed = false;
  return {
    timed,
    get ms() {
      return ms;
    },
    drawn(more = false) {
      if (!timed) return;
      unread++;
      if (more) (mixed = true), (ms = null);
      if (reading) return;
      reading = true;
      // The pictures since the last read are read together: their mean is a picture's time.
      const n = unread;
      unread = 0;
      const skip = mixed;
      mixed = false;
      renderer
        .resolveTimestampsAsync("render")
        .then((d) => {
          if (!skip && !mixed) ms = cardTime(renderer, d, n) ?? ms;
        })
        .catch(() => undefined)
        .finally(() => (reading = false));
    },
  };
}
