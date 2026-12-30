// A works wrapped round a small asteroid (BM2; Alex, 26 Dec 2026: "can you try wrapping a base on a small asteroid? A refinary
// plant"). A rock this size pulls on nothing, so nothing stands on it: belts go right round it, and the rooms and the tanks
// are strapped to the belts. One end is cut flat, a pit goes down from it with lifts in it, and the plant is bolted round the
// pit (BM5); ships and power keep to the other end. What it is for
// says how much is kept (the kernel's `base_sums`), and the rock is as big as all of that needs. Pure numbers.
import { SIMPLE_LIGHTS } from "./running-lights.ts";
import { say, sayNumber, type BaseDesignRules, type BaseSums, type PartsPalette, type StationSums } from "../../ui-contract/src/index.ts";
import { linkWords, storeWords } from "./base-maker.ts";
import { boomDishes, boomDishesRoom, plantOf, tanksOf, type Held } from "./base-farm.ts";
import type { MadeOrbital, OrbitOrder } from "./base-orbit.ts";
import type { BuiltPart } from "./ship-build.ts";
import { faceReach, pitFor, pitWalls, plainRock, rockLength, rockPaint, rockReach, type RockShape } from "./mined-rock.ts";
import type { SmallFigure } from "./small-body.ts";

/** Authored for the picture (fudge register, BM2-works): where along a rock its belts lie, how full a belt is, the least a rock
 * is across the middle, m from its axis, and how wide a belt is. */
const ROCK = { belts: [0.5, 0.31, 0.69, 0.16, 0.84], full: 0.86, least_m: 32, belt_m: 5 } as const;
/** Authored for the picture (fudge register, BM5-pit): where a rock is cut flat, as a share of its long half; how wide the pit is for the
 * flat where nobody says how much was mined; the most of a rock that is mined before a bigger one is taken; how far the lifts' heads stand
 * out of the pit, as a share of its rim. */
const MINED = { face: 0.72, pit: 0.45, most: 0.12, head: 0.3 } as const;

/** Lay a works out round a rock. `sums` is the kernel's for its people, `s` for what it keeps, what it digs and what it runs on;
 * `lump` is whose rock it is (the kernel's `small_shape`), made as big as the works needs. */
export function makeRock(o: OrbitOrder, rules: BaseDesignRules, palette: PartsPalette, sums: StationSums, s: BaseSums, lump?: { seed: string; figure: SmallFigure } | null): MadeOrbital {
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
  const homes: Held[] = Array.from({ length: cans }, (_, i) => ({ key: `can-${i + 1}`, part: can.id, length_m: can.shape.length_m, radius_m: can.shape.radius_m, paint: paint(i % 5 === 4 ? 1 : 0) }));
  const near = (x: number) => Math.round(x * 100) / 100;
  // Largest first, so a belt is filled from its big tanks down and no belt is all of one thing by chance.
  const kept = tanksOf(s, paint);

  const works = plantOf(purpose, people, palette);
  const reachOf = (id: string) => Math.hypot(parts.get(id)!.shape.radius_m, (parts.get(id)!.shape.span_m ?? 0) / 2);
  const widest = Math.max(2, ...works.map(reachOf));
  // The plant stands round the pit, none of it over the edge and none in its neighbour.
  const dug = s.pit_m3 ? pitFor(s.pit_m3) : null;
  const ringOf = (rim: number) => Math.max(rim + widest + 2, works.length > 1 ? (1.05 * widest) / Math.sin(Math.PI / works.length) : 0);

  // As big a rock as the belts and the plant need: each belt as full as it may be, none under its neighbour.
  const wide = (x: Held) => 2 * x.radius_m + 1.2;
  const total = [...homes, ...kept].reduce((t, x) => t + wide(x), 0);
  const longest = Math.max(...[...homes, ...kept].map((x) => x.length_m));
  // The rock at one metre to its middle's half width: everything about it grows with that.
  const own = lump ?? plainRock(2.3, 1);
  const sized = (k: number): RockShape => {
    const b = own.figure.axes_m[1];
    const axes = own.figure.axes_m.map((x) => near((x / b) * k)) as [number, number, number];
    return { seed: own.seed, figure: { ...own.figure, axes_m: axes, lobes: [] }, face_m: near(MINED.face * axes[0]) };
  };
  const one = sized(100);
  const [flat, along, room] = [faceReach(one) / 100, rockLength(one) / 100, (4 / 3) * Math.PI * one.figure.axes_m.reduce((v, x) => (v * x) / 100, 1)];
  const w = Math.ceil(Math.max(
    ROCK.least_m,
    total / (3.6 * ROCK.full * 2 * Math.PI),
    (longest + 3) / (0.15 * along),
    ringOf(dug?.rim_m ?? 0) / flat + widest / flat,
    dug ? Math.cbrt(s.pit_m3! / (MINED.most * room)) : (2 * widest + 3) / ((1 - MINED.pit) * flat),
  ));
  const bare = sized(w);
  const cut = dug ?? { rim_m: MINED.pit * flat * w, deep_m: 1.4 * MINED.pit * flat * w, benches: 4 };
  const pit = { rim_m: near(cut.rim_m), deep_m: near(cut.deep_m), benches: cut.benches };
  const rock: RockShape = { ...bare, pit };
  const long = near(rockLength(rock));
  const out: BuiltPart[] = [{ key: "rock", part: "works-rock", length_m: long, radius_m: w, paint: rockPaint(rock.figure), rock }];

  // Belts from the middle out, and what each carries.
  let left = [...homes, ...kept];
  const alone = kept.length > 5;
  let belts = 0;
  for (const t of ROCK.belts) {
    if (!left.length) break;
    // A belt stands clear of the face all the way round, over its whole width.
    const half = ROCK.belt_m / 2 / long;
    const r = Math.ceil(1.5 + Math.max(...[t - half, t, t + half].flatMap((x) => Array.from({ length: 36 }, (_, i) => rockReach(rock, x, i * 10)))));
    const round = 2 * Math.PI * r;
    const mine: Held[] = [];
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

  // The plant on the flat at its nose, round the pit.
  works.forEach((id, i) => out.push({ key: `works-${i + 1}`, part: id, paint: paint(i), on: "rock", place: "front", ring_m: near(ringOf(pit.rim_m)), clock_deg: near((360 * i) / works.length) }));
  // Lifts from the pit's floor to past its rim, and lamps on its walls.
  const walls = pitWalls(pit);
  out.push({ key: "lifts", part: "works-lift", length_m: near(pit.deep_m + MINED.head * pit.rim_m), radius_m: near(0.88 * walls.at(-1)!.r_m), paint: paint(1), on: "rock", place: "front", sink_m: pit.deep_m });
  const lamp = walls[Math.floor(walls.length / 2)]!;
  for (let i = 0; i < 3; i++) out.push({ key: `pit-lamp-${i + 1}`, part: "area-light", on: "rock", place: "front", ring_m: near(0.94 * lamp.r_m), clock_deg: 60 + 120 * i, sink_m: near(lamp.from_m + 1) });

  // Astern: the mast, with where ships come in, what it runs on and what cools it.
  const area = s.source === "solar" ? sums.solar_m2 : s.source === "both" ? sums.solar_m2 / 2 : 0;
  const panel = (total_m2: number) => {
    const pairs = Math.max(1, Math.ceil(total_m2 / 2 / 400));
    const span = Math.sqrt((total_m2 / 2 / pairs) * 3);
    return { pairs, span, len: span / 3 };
  };
  const thick = (id: string, span: number) => (span * parts.get(id)!.shape.radius_m) / (parts.get(id)!.shape.span_m ?? 1);
  const rows = [...(area > 0 ? [{ id: "solar-panel", key: "array", paint: "#1B2A4E", clocks: [90, 270], ...panel(area) }] : []), { id: "radiator-panel", key: "radiator", paint: "#D8D6CF", clocks: [0, 180], ...panel(sums.radiator_m2 / 2) }];
  const dishes = boomDishesRoom(s.links);
  const mast = Math.ceil(12 + rows.reduce((t, r) => t + r.pairs * (r.len + 1.5), 0) + 0.2 * w + dishes);
  out.push({ key: "mast", part: "truss", length_m: mast, radius_m: Math.max(0.8, 0.02 * w), on: "rock", place: "behind" });
  let at = mast - 0.15 * w - 6;
  out.push(...boomDishes(s.links, "mast", mast, at));
  at -= dishes;
  for (const r of rows)
    for (let i = 0; i < r.pairs; i++) {
      at -= r.len / 2;
      r.clocks.forEach((c, k) => out.push({ key: `${r.key}-${2 * i + k + 1}`, part: r.id, paint: r.paint, on: "mast", place: "hull", along: Math.max(0.02, at / mast), clock_deg: c, length_m: r.len, radius_m: thick(r.id, r.span) }));
      at -= r.len / 2 + 1.5;
    }
  out.push({ key: "beacon", part: "beacon", on: "mast", place: "hull", along: 0.03, clock_deg: 45 });
  if (s.source !== "solar") out.push({ key: "shadow", part: "shadow-shield", on: "mast", place: "behind" }, { key: "reactor", part: "tech-fission-reactor", on: "shadow", place: "behind" });
  // Ships come to a hatch on the middle belt's first can, clear of the plant and of the reactor's rays.
  const why = [
    `It is wrapped round a rock ${say(2 * w, "length", undefined, { sig: 2 }).text} across. So small a rock pulls on almost nothing, so ${belts === 1 ? "a belt goes" : `${sayNumber(belts)} belts go`} right round it and everything is strapped to ${belts === 1 ? "that" : "those"}.`,
    `One end is cut flat, and ${dug ? "what its people have dug leaves" : "what was mined there first leaves"} a pit ${say(2 * pit.rim_m, "length", undefined, { sig: 2 }).text} across and ${say(pit.deep_m, "length", undefined, { sig: 2 }).text} deep, with lifts down it${works.length ? " and the plant round its edge" : ""}. Its power and its radiators are on a mast at the other end.`,
    ...storeWords(s),
    ...linkWords(s),
  ];
  return { name: o.name, recipe: { format: "sse.build/1", name: o.name, crew: people, parts: out, running_lights: SIMPLE_LIGHTS }, station: null, style, rooms: [], why };
}
