// What a reader can work out from what they already know (reports brought up to date, AT17). The record keeps what was
// measured or made: a mass, a radius, an orbit, gases one by one. A report also says what follows from those: how
// strong the gravity is, how long the year is, what the air is called. Each line here is worked out only from facts in
// the same audience's own scene, so a page can never hold more than its reader could find with a pencil. A band is not
// a number and a placeholder is not a value: with either behind it, the line is not worked out and its gap stays.
//
// Three rules keep secrets: an input must be a value this scene gives; a field the scene already carries in any form,
// a placeholder included, is left as it is (what the table was told, or not told, wins); and nothing is read from
// anywhere but the scene, except on the GM's own copy, where the GM's card is read too.
import { formulaOf } from "../air.ts";
import { say } from "../figures.ts";
import { fact, type PlayerFact, type PlayerScene, type PlayerSubject } from "../player-scene.ts";
import type { SystemScene } from "../scene.ts";
import { constant } from "../sheet.ts";

/** A fact in a book: the scene's own, or one worked out from it. */
export interface BookFact extends PlayerFact {
  /** What it was worked out from, in words ("its mass and its size"). */
  worked?: string;
  /** The star it is really about, when a system's page says its star's figures. */
  of?: string;
}

/** How a fact in a book came to be there beyond the scene, or undefined for the scene's own. */
export function bookFact(book: PlayerScene | null, address: string, field: string): BookFact | undefined {
  const s = book?.subjects.find((x) => x.address === address);
  return s ? (fact(s, field) as BookFact | undefined) : undefined;
}

const num = (s: PlayerSubject | undefined, field: string): number | undefined => {
  const v = s && fact(s, field)?.value;
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
};
const text = (s: PlayerSubject, field: string): string | undefined => {
  const v = fact(s, field)?.value;
  return typeof v === "string" && v ? v : undefined;
};

const GAS = "atmosphere.composition.";
/** A gas with at least this share names the air ("N2-O2"); the page's list goes down to the smaller share. */
const NAMES_THE_AIR = 0.1;
const LISTED = 0.001;

function airOf(s: PlayerSubject): BookFact[] {
  const gases = s.facts
    .filter((f) => f.field.startsWith(GAS) && typeof f.value === "number" && f.value > 0)
    .map((f) => ({ id: f.field.slice(GAS.length), x: f.value as number }))
    .sort((a, b) => b.x - a.x || (a.id < b.id ? -1 : 1));
  if (!gases.length) return [];
  const worked = "the gases found in its air";
  const main = gases.filter((g) => g.x >= NAMES_THE_AIR);
  const listed = gases.filter((g) => g.x >= LISTED);
  return [
    ...(main.length ? [{ field: "atmosphere.composition_label", value: main.map((g) => formulaOf(g.id).replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080))).join("-"), worked }] : []),
    ...(listed.length ? [{ field: "atmosphere.makeup", value: listed.map((g) => `${formulaOf(g.id)} ${say(g.x, "share", {}, {}).text}`).join(", "), worked }] : []),
  ];
}

function bulkOf(s: PlayerSubject): BookFact[] {
  const m = num(s, "body.mass");
  const r = num(s, "body.radius");
  const kind = text(s, "body.kind");
  if (!m || !r || m <= 0 || r <= 0 || kind === "star") return [];
  const gm = constant("G") * m;
  const worked = "its mass and its size";
  return [
    { field: "body.surface_gravity", value: gm / (r * r), worked },
    { field: "body.bulk_density", value: m / ((4 / 3) * Math.PI * r * r * r), worked },
    { field: "body.escape_velocity", value: Math.sqrt((2 * gm) / r), worked },
  ];
}

function yearOf(scene: PlayerScene, s: PlayerSubject): BookFact[] {
  const a = num(s, "orbit.semi_major_axis");
  const host = text(s, "orbit.host") ?? text(s, "parent");
  const mh = num(scene.subjects.find((x) => x.address === host), "body.mass");
  if (!a || a <= 0 || !mh || mh <= 0) return [];
  return [{ field: "orbit.period", value: 2 * Math.PI * Math.sqrt((a * a * a) / (constant("G") * (mh + (num(s, "body.mass") ?? 0)))), worked: "its orbit and the mass of what it goes round" }];
}

const STAR_FIELDS = (f: string) => f.startsWith("star.") || f === "body.mass" || f === "body.radius";

/** The star a system's page speaks for: the one that goes round nothing, else the first. */
function mainStar(scene: PlayerScene): PlayerSubject | undefined {
  const stars = scene.subjects.filter((s) => s.address !== scene.scope && fact(s, "body.kind")?.value === "star");
  return stars.find((s) => !text(s, "orbit.host")) ?? stars[0];
}

/** A star's type as written, or where nobody wrote one the class the kernel reads off the star, for a surveyed star (AT17). */
function typeOf(s: PlayerSubject): BookFact[] {
  const v = text(s, "star.spectral_class");
  return v ? [{ field: "star.spectral_type", value: v, worked: "its heat, its mass and its size" }] : [];
}

/** What the GM's card works out that the record does not keep, by the card's own field names. */
const FROM_CARD: readonly (readonly [card: string, field: string])[] = [
  ["spectral", "star.spectral_type"],
  ["surface_k", "planet.surface_temperature"],
];

/**
 * The scene as a book reads it: the same subjects, each with what follows from its own known facts. `card` is the GM's
 * system scene, read only when the book is the GM's own; for any other audience it is ignored.
 */
export function readBook(scene: PlayerScene, card?: SystemScene | null): PlayerScene {
  const mine = scene.audience === "gm" ? card : null;
  const cards = mine ? new Map(mine.subjects.map((s) => [s.address, s])) : null;
  const add = (s: PlayerSubject, more: readonly BookFact[]): PlayerSubject => {
    const fresh = more.filter((m) => !fact(s, m.field));
    return fresh.length ? { ...s, facts: [...s.facts, ...fresh] } : s;
  };
  const read: PlayerScene = {
    ...scene,
    subjects: scene.subjects.map((s) => {
      const c = cards?.get(s.address);
      const title = s.address === mine?.system ? mine.title : c?.label;
      const fromCard: BookFact[] = [
        ...(title && !fact(s, "name.common") ? [{ field: "name", value: title }] : []),
        ...FROM_CARD.flatMap(([k, field]) => {
          const v = c?.facts.find((f) => f.field === k)?.value;
          return v === undefined || v === null ? [] : [{ field, value: v }];
        }),
      ];
      return add(s, [...fromCard, ...airOf(s), ...typeOf(s), ...bulkOf(s), ...yearOf(scene, s)]);
    }),
  };
  const top = read.subjects.find((s) => s.address === scene.scope);
  const star = top && fact(top, "body.kind")?.value !== "star" ? mainStar(read) : undefined;
  if (!top || !star) return read;
  const lent = star.facts.filter((f) => STAR_FIELDS(f.field) && (f.value !== undefined || f.band)).map((f): BookFact => ({ ...f, of: star.address }));
  return { ...read, subjects: read.subjects.map((s) => (s === top ? add(s, lent) : s)) };
}
