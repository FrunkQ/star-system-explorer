// What a craft does next once it stands (renderer belly-lander.ts `next`: its ramp let down, its knees bent): asked for
// with a press, moved at its maker's own pace, and back again the same way from wherever it has got to.

/** Called for or called back, and how far into it the craft is. `now` is the picture's clock, milliseconds. */
export class NextThing {
  on = $state(false);
  #from = 0;
  #at = -Infinity;
  #s = 1;

  /** Asked for (or called back), to take `s` seconds from end to end; 0 is at once. */
  ask(on: boolean, now: number, s: number): void {
    if (on === this.on) return;
    this.#from = this.k(now);
    this.#at = now;
    this.#s = s;
    this.on = on;
  }

  /** How far into it, 0 (standing as it landed) to 1. */
  k(now: number): number {
    const to = this.on ? 1 : 0;
    const gone = this.#s > 0 ? Math.max(0, now - this.#at) / 1000 / this.#s : 1;
    return gone >= Math.abs(to - this.#from) ? to : this.#from + Math.sign(to - this.#from) * gone;
  }

  moving(now: number): boolean {
    return this.k(now) !== (this.on ? 1 : 0);
  }

  /** A craft that is in the air, or another one: nothing is let down. */
  clear(): void {
    this.on = false;
    this.#from = 0;
    this.#at = -Infinity;
  }
}
