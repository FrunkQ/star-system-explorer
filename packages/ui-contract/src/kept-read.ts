import { newestOnly } from "./newest.ts";

/**
 * What a place was last said to be (its clouds, its haze, its sea), kept while it is asked again. An answer is thrown
 * away only when the place it is for changes: asked again about the same place, the old one stands until the new one is
 * in. One read at a time, and only the newest of those waiting, so a clock running fast still has an answer now and then.
 */
export class KeptRead {
  private at: string | null = null;
  private turn = 0;
  private readonly ask = newestOnly();

  /**
   * Ask what `place` is like now (null: nowhere, and nothing is kept). `run` is given a test of whether the place is
   * still wanted, for a read of several parts. `set` hears the answer, and null when the place changes; `busy` whether
   * the newest ask is still out.
   */
  read<A>(place: string | null, run: (wanted: () => boolean) => Promise<A | null>, set: (answer: A | null) => void, busy: (b: boolean) => void = () => {}): void {
    const turn = ++this.turn;
    if (place !== this.at) {
      this.at = place;
      set(null);
    }
    busy(place !== null);
    if (place === null) return;
    const wanted = () => this.at === place;
    this.ask(async () => {
      try {
        if (!wanted()) return;
        const answer = await run(wanted);
        if (wanted()) set(answer);
      } finally {
        if (turn === this.turn) busy(false);
      }
    });
  }
}
