// Where a plate's marks and names go (track AT; report 1566): the subject's children in book order on one line. The line
// runs across while every name clears the next one and the edges; past that it runs down the page, a row for each
// name, so a system with many worlds never prints its names over each other. Pure: lengths in the plate's own units.

export const PLATE_W = 300;
/** The lettering's size, and a generous width for one letter of it in any edition's face (a fixed-width face is 0.6). */
export const PLATE_FONT = 11;
const LETTER_W = PLATE_FONT * 0.62;
const GAP = 6;
/** The longest name a row can hold beside its mark; a longer one is cut here and said whole to a pointer or a reader. */
const LONGEST = Math.floor((PLATE_W - 40 - 4) / LETTER_W);

export interface PlateMark {
  x: number;
  y: number;
  /** Where the name is written, and the name as it fits. */
  tx: number;
  ty: number;
  text: string;
}
export interface PlatePlan {
  down: boolean;
  height: number;
  star: { x: number; y: number };
  marks: PlateMark[];
}

const widthOf = (name: string) => [...name].length * LETTER_W;

export function platePlan(names: readonly string[]): PlatePlan {
  const n = names.length;
  const left = 70;
  const span = PLATE_W - left - 24;
  const xs = n <= 1 ? names.map(() => PLATE_W / 2) : names.map((_, i) => left + (span * i) / (n - 1));
  const fits = names.every((name, i) => {
    const half = widthOf(name) / 2;
    const clear = i === 0 || xs[i]! - xs[i - 1]! >= half + widthOf(names[i - 1]!) / 2 + GAP;
    return clear && xs[i]! - half >= 0 && xs[i]! + half <= PLATE_W;
  });
  if (fits) return { down: false, height: 120, star: { x: 24, y: 56 }, marks: names.map((text, i) => ({ x: xs[i]!, y: 56, tx: xs[i]!, ty: 84, text })) };
  const row = n > 24 ? 15 : 20;
  const top = 54;
  const marks = names.map((name, i) => {
    const y = top + row * i;
    const letters = [...name];
    return { x: 24, y, tx: 40, ty: y + 4, text: letters.length > LONGEST ? `${letters.slice(0, LONGEST - 1).join("")}…` : name };
  });
  return { down: true, height: top + row * (n - 1) + 16, star: { x: 24, y: 22 }, marks };
}
