// A face from moment to moment (SF1): from one expression to the next in a third of a second, blinking now and then. Its
// eyes shut on the way wherever a line takes an eye's place, as cartoons do it, so nothing pops. Pure numbers.
import { between, blinked, CALM, type FacePose } from "./face-look.ts";

/** How long a change of expression takes, seconds. */
const TURN_S = 0.35;
/** A blink about every `EVERY_S` seconds, `BLINK_S` long; the wait before each differs, so two craft do not blink together. */
const EVERY_S = 4.2;
const BLINK_S = 0.16;

const ease = (t: number) => t * t * (3 - 2 * t);
const strokes = (a: FacePose, b: FacePose) => a.stroke !== b.stroke || (a.left.shut > 0.5) !== (b.left.shut > 0.5) || (a.right.shut > 0.5) !== (b.right.shut > 0.5);

/** How far the lids are down in a blink at a moment, 0 to 1. `seed`: the craft's own. */
export function blinkAt(t_s: number, seed: number): number {
  const n = Math.floor(t_s / EVERY_S);
  const h = Math.abs(Math.sin((n + 1) * 12.9898 + seed * 78.233) * 43758.5453) % 1;
  const into = t_s - n * EVERY_S - h * (EVERY_S - BLINK_S);
  return into > 0 && into < BLINK_S ? 1 - Math.abs((2 * into) / BLINK_S - 1) : 0;
}

export class FacePlay {
  #from: FacePose = CALM;
  #to: FacePose | null = null;
  #since = 0;
  #seed: number;
  constructor(seed: string) {
    this.#seed = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7) / 9973;
  }
  /** Whether it is on its way to another expression. */
  turning(t_s: number): boolean {
    return t_s - this.#since < TURN_S;
  }
  /** The face to draw at a moment, `want` the expression it should wear (the same object while it is the same one). `still`: no movement, for those who asked for less. */
  at(want: FacePose, t_s: number, still = false): FacePose {
    if (this.#to === null || still) (this.#from = this.#to = want), (this.#since = -Infinity);
    else if (want !== this.#to) (this.#from = this.#on(t_s)), (this.#to = want), (this.#since = t_s);
    return still ? want : blinked(this.#on(t_s), blinkAt(t_s, this.#seed));
  }
  #on(t_s: number): FacePose {
    const k = Math.min(1, Math.max(0, (t_s - this.#since) / TURN_S));
    if (k >= 1 || !this.#to) return this.#to ?? this.#from;
    const p = between(this.#from, this.#to, ease(k));
    return strokes(this.#from, this.#to) ? blinked(p, 1 - Math.abs(2 * k - 1)) : p;
  }
}
