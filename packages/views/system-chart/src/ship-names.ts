// Where ships' names go, on the chart and in 3D: craft at one world lie on one spot of it, so their names are set in lines one
// under another, the chosen one's first, and past a few lines the rest are counted. A name never lies on another.

export interface Named {
  id: string;
  name: string;
  x: number;
  y: number;
  /** Chosen: its name is always written. */
  sel: boolean;
}
export interface NameLine {
  id: string;
  text: string;
  x: number;
  y: number;
}

/** A letter's width and a line's height at the chart's 11 px, chart units. */
const LETTER = 6.2;
const LINE = 13;
/** Lines under one spot before the rest are counted. */
const LINES = 4;

/** A line of writing already on the picture: from `x0` to `x1`, `y` its middle. */
export interface Written {
  x0: number;
  x1: number;
  y: number;
}

/** The names to write and where, `NameLine.id` the ship each belongs to (the first of them, for a count). `taken`: other
 * things' names, which a ship's steps past. */
export function shipNames(ships: readonly Named[], taken: readonly Written[] = []): NameLine[] {
  const set: Written[] = taken.map((t) => ({ ...t }));
  const free = (x: number, y: number, text: string) => !set.some((b) => x < b.x1 && x + text.length * LETTER > b.x0 && Math.abs(y - b.y) < LINE - 1);
  const out: NameLine[] = [];
  const over: { x: number; y: number; ships: Named[] }[] = [];
  const write = (s: Named, text: string, lines: number): boolean => {
    for (let i = 0; i < lines; i++) {
      const [x, y] = [s.x + 9, s.y + 14 + i * LINE];
      if (!free(x, y, text)) continue;
      set.push({ x0: x, x1: x + text.length * LETTER, y });
      out.push({ id: s.id, text, x, y });
      return true;
    }
    return false;
  };
  for (const s of [...ships].sort((a, b) => Number(b.sel) - Number(a.sel))) {
    if (write(s, s.name, s.sel ? LINES * 3 : LINES)) continue;
    const spot = over.find((o) => Math.abs(o.x - s.x) < LINE * 2 && Math.abs(o.y - s.y) < LINE * 2);
    if (spot) spot.ships.push(s);
    else over.push({ x: s.x, y: s.y, ships: [s] });
  }
  for (const o of over) write(o.ships[0]!, `and ${o.ships.length} more`, LINES * 3);
  return out;
}
