// One question at a time (LP3b). A page asks again whenever its own copy of the world is refreshed, which says nothing
// has changed as often as not: the answer on its way must be kept, or a page refreshed often enough never has one.

/** Asks a question and hears its answer: only the latest question's, and the same question asked again waits on the one. */
export class OneAsk {
  private key: string | null = null;
  private again = false;
  private turn = 0;

  /**
   * Ask `key`. Asked while that very question is out, its answer still counts, and it is asked once more afterwards in
   * case what it was asked about had changed. Another question takes its place. `first` is false for that once more.
   */
  async ask<A>(key: string, run: (first: boolean) => Promise<A>, got: (answer: A) => void): Promise<void> {
    if (this.key === key) return void (this.again = true);
    const turn = ++this.turn;
    this.key = key;
    try {
      let first = true;
      do {
        this.again = false;
        const answer = await run(first);
        if (turn !== this.turn) return;
        got(answer);
        first = false;
      } while (this.again);
    } finally {
      if (turn === this.turn) this.key = null;
    }
  }
  /** Nobody wants the answer any more. */
  drop() {
    this.turn++;
    this.key = null;
    this.again = false;
  }
}
