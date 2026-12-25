// One picture giving way to the next as time plays: the old one goes over as the new one comes up, so what is worked out
// anew in steps (a galaxy's disc) never changes in a single frame. One that comes while another is still coming up waits
// its turn, and only the newest waits, so there are never more than two to draw.

export interface Dissolve<T> {
  /** What to draw at `now` (ms, picture time), oldest first, and the share of each. `latest` is the newest there is; with
   * `at_once` it takes over whole (another galaxy, or a picture at rest). */
  at(latest: T, now: number, at_once: boolean): { of: T; share: number }[];
  /** Whether one is still coming up, or waiting to. */
  busy(): boolean;
}

export function makeDissolve<T>(over_ms: number): Dissolve<T> {
  let old: T | null = null;
  let shown: T | null = null;
  let since = 0;
  let waits = false;
  return {
    at(latest, now, at_once) {
      if (shown === null || at_once) (shown = latest), (old = null);
      if (old !== null && now - since >= over_ms) old = null;
      if (old === null && latest !== shown) (old = shown), (shown = latest), (since = now);
      waits = latest !== shown;
      if (old === null) return [{ of: shown, share: 1 }];
      const u = Math.max(0, Math.min(1, (now - since) / over_ms));
      const share = u * u * (3 - 2 * u);
      return [{ of: old, share: 1 - share }, { of: shown, share }];
    },
    busy: () => old !== null || waits,
  };
}
