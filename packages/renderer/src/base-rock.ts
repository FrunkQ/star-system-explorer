// A works wrapped round a small asteroid (BM2; Alex, 26 Dec 2026: "can you try wrapping a base on a small asteroid? A refinary
// plant"). A rock this size pulls on nothing, so nothing stands on it: belts go right round it, and the rooms and the tanks
// are strapped to the belts. The plant is bolted to the flat at one end; ships and power keep to the other. What it is for
// says how much is kept (the kernel's `base_sums`), and the rock is as big as all of that needs. Pure numbers.
import { say, sayNumber, type BaseDesignRules, type BaseSums, type PartsPalette, type StationSums } from "../../ui-contract/src/index.ts";
import { storeWords } from "./base-maker.ts";
import type { MadeOrbital, OrbitOrder } from "./base-orbit.ts";
import type { BuiltPart } from "./ship-build.ts";
import { rockShare } from "./works-pieces.ts";

/** Authored for the picture (fudge register, BM2-works): how long a rock is for its half width, where along it the belts lie, how
 * full a belt is, and the least and the most a rock is across the middle, m from its axis. */
const ROCK = { long: 2.3, belts: [0.5, 0.31, 0.69, 0.14, 0.86], full: 0.86, least_m: 32, most_m: 900, belt_m: 5 } as const;
/** How far its flat end is as a share of its half width, less a margin: what the plant must fit on. */
const FLAT = 0.5;

interface Strapped {
  key: string;
  part: string;
  length_m: number;
  radius_m: number;
  paint?: string;
}

/** Lay a works out round a rock. `sums` is the kernel's for its people, `s` for what it keeps and what it runs on. */
export function makeRock(o: OrbitOrder, rules: BaseDesignRules, palette: PartsPalette, sums: StationSums, s: BaseSums): MadeOrbital {
  const people = Math.max(1, Math.round(o.people));
  const parts = new Map(palette.parts.map((p) => [p.id, p]));
  const purpose = rules.purposes.find((p) => p.id === o.purpose) ?? rules.purposes[0];
  const styles = palette.room_styles ?? [];
  const style = styles.find((x) => x.id === o.style) ?? styles.find((x) => x.suits?.some((w) => purpose?.words?.includes(w))) ?? styles[0] ?? null;
  const paints = style?.paints?.length ? style.paints : ["#C9C5B8", "#C98A35", "#8E9291"];
  const paint = (k: number) => paints[k % paints.length]!;

  // Everything strapped on: cans to live in, then what it keeps.
  const can = parts.get(people <= 60 ? "habitat-4m" : "habitat-10m")!;
  const cans = Math.max(3, Math.ceil(sums.volume_m3 / (can.figures.volume_m3?.v ?? 100)));
  const homes: Strapped[] = Array.from({ length: cans }, (_, i) => ({ key: `can-${i + 1}`, part: can.id, length_m: can.shape.length_m, radius_m: can.shape.radius_m, paint: paint(i % 5 === 4 ? 1 : 0) }));
  const near = (x: number) => Math.round(x * 100) / 100;
  const kept: Strapped[] = s.stores
    .filter((x) => !x.indoors)
    .flatMap((x, k) => {
      const ball = x.keep === "pressure" || x.id === "air";
      const r = near(Math.max(1.5, ball ? Math.cbrt((3 * x.each_m3) / (4 * Math.PI)) : Math.cbrt(x.each_m3 / (5 * Math.PI))));
      return Array.from({ length: x.count }, (_, i) => ({ key: `${x.id}-${i + 1}`, part: ball ? "tank-round" : "tank-10m", length_m: near(ball ? 2 * r : 5 * r), radius_m: r, paint: x.keep ? paint(1 + k) : "#D8D6CF" }));
    });
  // Largest first, so a belt is filled from its big tanks down and no belt is all of one thing by chance.
  kept.sort((a, b) => b.radius_m - a.radius_m);

  const works = (purpose?.works ?? []).flatMap((w) => (parts.has(w.part) && !w.apart_m ? Array.from({ length: Math.min(w.most, Math.max(1, Math.round(people / w.people_each))) }, () => w.part) : [])).slice(0, 5);
  const reachOf = (id: string) => Math.hypot(parts.get(id)!.shape.radius_m, (parts.get(id)!.shape.span_m ?? 0) / 2);
  const widest = Math.max(0, ...works.map(reachOf));
  const ringed = works.length > 2 ? 1.5 : 1.02;
  const flat = works.length > 1 ? widest * (ringed + 0.75) : widest;

  // As big a rock as the belts and the plant need: each belt as full as it may be, none under its neighbour.
  const wide = (x: Strapped) => 2 * x.radius_m + 1.2;
  const total = [...homes, ...kept].reduce((t, x) => t + wide(x), 0);
  const longest = Math.max(...[...homes, ...kept].map((x) => x.length_m));
  const reach = Math.min(ROCK.most_m, Math.max(ROCK.least_m, total / (3.6 * ROCK.full * 2 * Math.PI), flat / FLAT, (longest + 3) / (0.2 * ROCK.long)));
  const w = Math.ceil(reach);
  const long = Math.ceil(ROCK.long * w);
  const out: BuiltPart[] = [{ key: "rock", part: "works-rock", length_m: long, radius_m: w }];

  // Belts from the middle out, and what each carries.
  let left = [...homes, ...kept];
  const alone = kept.length > 5;
  let belts = 0;
  for (const t of ROCK.belts) {
    if (!left.length) break;
    // A belt stands clear of the face all the way round, over its whole width.
    const half = ROCK.belt_m / 2 / long;
    const r = Math.ceil(1.5 + w * Math.max(...[t - half, t, t + half].flatMap((x) => Array.from({ length: 36 }, (_, i) => rockShare(x, i * 10)))));
    const round = 2 * Math.PI * r;
    const mine: Strapped[] = [];
    let used = 0;
    // The last belt takes what is left whatever that is; the room it is short of is in the rock's size.
    // People in the middle and what is kept to each side of them, half and half, where there is enough to share out.
    const most = !alone ? 1 : belts === 0 ? 1 : 0.5 * Math.max(1, kept.reduce((v, x) => v + wide(x), 0) / round);
    for (const x of left) if ((!alone || belts > 0 || homes.includes(x)) && used + wide(x) <= round * ROCK.full * Math.min(1, most)) (mine.push(x), (used += wide(x)));
    left = left.filter((x) => !mine.includes(x));
    if (!mine.length) continue;
    belts++;
    out.push({ key: `belt-${belts}`, part: "works-hoop", length_m: ROCK.belt_m, radius_m: r, on: "rock", place: "hull", along: t, clock_deg: 0, out_m: -w - r });
    const gap = (round - used) / mine.length;
    let at = 40 * belts;
    for (const x of mine) {
      const turn = ((wide(x) + gap) / round) * 360;
      out.push({ key: x.key, part: x.part, length_m: x.length_m, radius_m: x.radius_m, ...(x.paint ? { paint: x.paint } : {}), on: "rock", place: "hull", along: t, clock_deg: near((at + turn / 2) % 360), out_m: near(r - w) });
      at += turn;
    }
  }

  // The plant on the flat at its nose, one in the middle where there are more than two.
  const ring = works.length > 2 ? works.length - 1 : works.length;
  works.forEach((id, i) => {
    const middle = works.length === 1 || (works.length > 2 && i === 0);
    out.push({ key: `works-${i + 1}`, part: id, paint: paint(i), on: "rock", place: "front", ...(middle ? {} : { ring_m: near(widest * ringed), clock_deg: (360 * i) / ring }) });
  });

  // Astern: the mast, with where ships come in, what it runs on and what cools it.
  const area = s.source === "solar" ? sums.solar_m2 : s.source === "both" ? sums.solar_m2 / 2 : 0;
  const panel = (total_m2: number) => {
    const pairs = Math.max(1, Math.ceil(total_m2 / 2 / 400));
    const span = Math.sqrt((total_m2 / 2 / pairs) * 3);
    return { pairs, span, len: span / 3 };
  };
  const thick = (id: string, span: number) => (span * parts.get(id)!.shape.radius_m) / (parts.get(id)!.shape.span_m ?? 1);
  const rows = [...(area > 0 ? [{ id: "solar-panel", key: "array", paint: "#1B2A4E", clocks: [90, 270], ...panel(area) }] : []), { id: "radiator-panel", key: "radiator", paint: "#D8D6CF", clocks: [0, 180], ...panel(sums.radiator_m2 / 2) }];
  const mast = Math.ceil(12 + rows.reduce((t, r) => t + r.pairs * (r.len + 1.5), 0) + 0.2 * w);
  out.push({ key: "mast", part: "truss", length_m: mast, radius_m: Math.max(0.8, 0.02 * w), on: "rock", place: "behind" });
  let at = mast - 0.15 * w - 6;
  for (const r of rows)
    for (let i = 0; i < r.pairs; i++) {
      at -= r.len / 2;
      r.clocks.forEach((c, k) => out.push({ key: `${r.key}-${2 * i + k + 1}`, part: r.id, paint: r.paint, on: "mast", place: "hull", along: Math.max(0.02, at / mast), clock_deg: c, length_m: r.len, radius_m: thick(r.id, r.span) }));
      at -= r.len / 2 + 1.5;
    }
  out.push({ key: "dish", part: "dish", on: "mast", place: "hull", along: 0.9, clock_deg: 45, radius_m: 2.5 }, { key: "beacon", part: "beacon", on: "mast", place: "hull", along: 0.03, clock_deg: 45 });
  if (s.source !== "solar") out.push({ key: "shadow", part: "shadow-shield", on: "mast", place: "behind" }, { key: "reactor", part: "tech-fission-reactor", on: "shadow", place: "behind" });
  // Ships come to a hatch on the middle belt's first can, clear of the plant and of the reactor's rays.
  const why = [
    `It is wrapped round a rock ${say(2 * w, "length", undefined, { sig: 2 }).text} across. So small a rock pulls on almost nothing, so ${belts === 1 ? "a belt goes" : `${sayNumber(belts)} belts go`} right round it and everything is strapped to ${belts === 1 ? "that" : "those"}.`,
    ...(works.length ? ["Its plant is bolted to the flat at one end, where the rock is cut into; its power and its radiators are on a mast at the other."] : ["Its power and its radiators are on a mast at one end."]),
    ...storeWords(s),
  ];
  return { name: o.name, recipe: { format: "sse.build/1", name: o.name, crew: people, parts: out }, station: null, style, rooms: [], why };
}
