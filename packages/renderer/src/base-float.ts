// A base held up in a world's air (BM4; Alex, 26 Dec 2026: "gas stations floting habs with harvested gas in pressure tanks",
// "same as orbit in many ways, just deeper", "option for aerostat to hold higher in dense atmo"): one round envelope with
// everything hung under it in a column, lightest and most lived in at the top: the homes on their decks, the plant that takes
// in the air round it, the tanks it fills, and arms at the foot where ships come in below it all. How big the envelope is,
// what fills it and what the air is like there are the kernel's (`base_sums` with `aloft_bar`); this only hangs things on it.
// The same seed gives the same station. Pure numbers.
import { SIMPLE_LIGHTS } from "./running-lights.ts";
import { constant, sayNumber, type BaseDesignRules, type BaseSums, type PartsPalette } from "../../ui-contract/src/index.ts";
import { arms, dishesOf, plantDeck, plantOf, racks, tanksOf } from "./base-farm.ts";
import { linkWords, programme, storeWords } from "./base-maker.ts";
import type { MadeOrbital, OrbitOrder } from "./base-orbit.ts";
import type { BuildRecipe, BuiltPart } from "./ship-build.ts";

/** Authored for the picture (fudge register, BM4-float), as shares of the envelope's radius where they grow with it: how far
 * it rides above what hangs from it, how wide the frame its lines run from is, and how many lines; the most rooms on one
 * deck, and how far a deck's floor is over the one below, with room for pitched roofs, or for the stalks and
 * shards of a base that was grown; how steep the roof over them all is; and how big it is drawn where the
 * kernel says nothing so filled could float; and the most dishes round its top, how wide one may be and how far out they
 * stand. */
const FLOAT = { clear: 0.16, yoke: 0.24, lines: 10, deck_most: 6, storey_m: 9.5, stalks_m: 15, pitch: 0.28, sinks_m: 60, dishes: 8, dish: 0.12, ring: 0.36 } as const;
/** What its rooms do without: ships come to its arms, its reactor rides overhead, and its tanks and plant have places of
 * their own. */
const ELSEWHERE = new Set(["airlock", "bay", "garage", "power", "plant", "stores"]);
const near = (x: number) => Math.round(x * 100) / 100;

/** Lay a floating base out. `s` is the kernel's sums for it at its level. */
export function makeFloating(o: OrbitOrder, rules: BaseDesignRules, palette: PartsPalette, s: BaseSums): MadeOrbital {
  const people = Math.max(1, Math.round(o.people));
  const purpose = rules.purposes.find((p) => p.id === o.purpose) ?? rules.purposes[0];
  const styles = (palette.room_styles ?? []).filter((x) => !x.suits?.includes("strange"));
  // It rains in a cloud, and there is no ground for it to soak into: roofs are pitched unless the air presses so hard that
  // walls must be round (Alex, 26 Dec 2026: "its gonna rain in the cloud - maybe need a sloped roof").
  const suits = styles.filter((x) => (s.round ? x.suits?.includes("round") : x.gable));
  const style = palette.room_styles?.find((x) => x.id === o.style) ?? suits[o.seed % Math.max(1, suits.length)] ?? styles[0] ?? null;
  const paints = style?.paints ?? ["#C9C5B8", "#C98A35", "#8E9291"];
  const tint = (k: number) => paints[k % paints.length]!;
  // What was grown is one stuff all over: its floors and its envelope too.
  const plate = style?.masses ? tint(2) : "#8E9291";
  const storey = style?.masses ? FLOAT.stalks_m : FLOAT.storey_m;
  const parts = new Map(palette.parts.map((p) => [p.id, p]));
  const out: BuiltPart[] = [];

  // From the foot up: the arms, the tanks, the plant.
  const tanks = tanksOf(s, tint).reverse();
  const berths = Math.max(1, Math.min(8, o.pads ?? purpose?.pads ?? 1));
  const foot = arms(null, berths, tanks);
  const held = racks(foot.nose, tanks);
  out.push(...foot.parts, ...held.parts);
  const deck = plantDeck(held.nose, 3, plantOf(purpose, people, palette, { in_space: true }), palette, tint);
  out.push(...deck.parts);
  let nose = deck.nose;

  // The rooms: the same modular units a base on the ground is put together from ("would prob be made of modular units"),
  // so many to a deck, round a stair that joins the decks.
  const jobs = programme(rules, purpose, people, false, 0, () => 0).filter((r) => parts.has(r.part) && !ELSEWHERE.has(r.id));
  const stair = parts.get("room-rotunda")!;
  let wide = 0;
  for (let i = 0, floor = 1; i < jobs.length; i += FLOAT.deck_most, floor++) {
    const here = jobs.slice(i, i + FLOAT.deck_most).map((r) => ({ r, p: parts.get(r.part)! }));
    // Each stands with its long side to the stair.
    const [across, deep] = [Math.max(...here.map(({ p }) => (p.shape.span_m ?? 0) / 2)), Math.max(...here.map(({ p }) => p.shape.radius_m))];
    const hole = Math.max(stair.shape.radius_m, here.length > 2 ? across / Math.tan(Math.PI / here.length) : 0);
    const edge = near(Math.hypot(hole + 2 * deep, across) + 1.5);
    wide = Math.max(wide, edge);
    const on = `deck-${floor}`;
    out.push({ key: on, part: "slab", radius_m: edge, paint: plate, on: nose, place: "front" });
    const walls = (key: string, part: string, tone: number): Omit<BuiltPart, "on"> => ({ key, part, paint: tint(tone), ...(style ? { style: style.id } : {}), place: "front" });
    out.push({ ...walls(`stair-${floor}`, stair.id, 0), on });
    here.forEach(({ r, p }, k) => {
      const clock = (360 * k) / here.length;
      out.push({ ...walls(`${r.id}-${i + k + 1}`, r.part, r.id === "command" || r.id === "mess" ? 1 : 0), on, ring_m: near(hole + p.shape.radius_m), clock_deg: clock, turn_deg: 90 - clock });
      // A short covered way where the room stands off from the stair.
      if (hole > stair.shape.radius_m + 0.5) out.push({ ...walls(`way-${i + k + 1}`, "room-cell", 2), on, ring_m: near((stair.shape.radius_m + hole) / 2), clock_deg: clock, turn_deg: 90 - clock });
    });
    nose = `spine-${floor}`;
    out.push({ key: nose, part: "truss", length_m: storey, radius_m: 1.6, on, place: "front" });
  }

  // A pitched roof over all of it that sheds the rain, the frame its lines run up from, and the envelope over that.
  const lift = s.lift;
  const R = lift?.radius_m ?? FLOAT.sinks_m;
  const yoke = near(Math.max(wide, FLOAT.yoke * R));
  const mast = near(FLOAT.clear * R);
  const roof = near(FLOAT.pitch * yoke);
  out.push({ key: "yoke", part: "hull-section-flat", length_m: roof, radius_m: yoke, ends: [1, 0.1], paint: tint(1), on: nose, place: "front" });
  out.push({ key: "mast", part: "truss", length_m: mast, radius_m: near(Math.max(0.8, 0.02 * R)), on: "yoke", place: "front" });
  out.push({ key: "envelope", part: "envelope", length_m: near(2 * R), radius_m: near(R), paint: style?.masses ? tint(0) : lift?.fill === "hot" ? "#D9B48A" : "#E6E2D6", on: "mast", place: "front" });
  const at = Math.min(0.95 * yoke, 0.8 * R);
  // Each line meets the skin where the ball has risen to over it.
  const rise = near(roof + mast + R - Math.sqrt(R * R - at * at));
  for (let k = 0; k < FLOAT.lines; k++) out.push({ key: `line-${k + 1}`, part: "truss", length_m: rise, radius_m: near(Math.max(0.15, 0.003 * R)), on: nose, place: "front", ring_m: near(at), clock_deg: (360 * k) / FLOAT.lines });
  // Its reactor rides on top, with the whole envelope between it and anyone.
  out.push({ key: "reactor", part: "tech-fission-reactor", on: "envelope", place: "front" }, { key: "beacon", part: "beacon", on: "reactor", place: "front" });
  // Its dishes stand in a ring round that, where nothing is over them but sky; the biggest where there are more than fit.
  const bowl = parts.get("aerial-dish");
  const top = dishesOf(s.links).slice(0, FLOAT.dishes);
  if (bowl) top.forEach(({ id, r }, i) => {
    const wide = near(Math.min(r, FLOAT.dish * R));
    out.push({ key: id, part: bowl.id, radius_m: wide, length_m: near((wide * bowl.shape.length_m) / bowl.shape.radius_m), on: "envelope", place: "front", ring_m: near(FLOAT.ring * R), clock_deg: near((360 * i) / top.length), turn_deg: near((360 * i) / top.length), sink_m: near(R - Math.sqrt(R * R - (FLOAT.ring * R + wide / 2) ** 2)) });
  });

  const count = new Map<string, number>();
  for (const j of jobs) count.set(j.id, (count.get(j.id) ?? 0) + 1);
  const why = [...aloftWords(s), `It runs on ${s.reactor === "fusion" ? "a fusion reactor" : "a reactor"} on top of the envelope, as far from anyone as it can be.`, ...storeWords(s, "racks"), ...linkWords(s)];
  if (berths > 1) why.push(`${sayNumber(berths)} ships can hang at its arms at once.`);
  return { name: o.name, recipe: { format: "sse.build/1", name: o.name, crew: people, parts: out, running_lights: SIMPLE_LIGHTS }, station: null, style, rooms: rules.rooms.map((r) => ({ id: r.id, name: r.name, count: count.get(r.id) ?? 0 })).filter((r) => r.count), why };
}

/** A build of any kind hung under an envelope of its own, nose up (DV2): on a mast from the foremost thing in its middle
 * line, as big as the kernel says its weight takes there. */
export function hungUnder(r: BuildRecipe, lift: BaseSums["lift"]): BuildRecipe {
  const R = lift?.radius_m ?? FLOAT.sinks_m;
  const taken = new Set(r.parts.map((p) => p.key));
  const own = (key: string): string => (taken.has(key) ? own(`${key}-up`) : key);
  const [mast, bag] = [own("mast"), own("envelope")];
  // Up the middle line from what the rest is built on.
  let top = r.parts.find((p) => !p.on)?.key;
  for (let n = top; n; n = r.parts.find((p) => p.on === n && p.place === "front" && !p.ring_m)?.key) top = n;
  return {
    ...r,
    parts: [
      ...r.parts,
      { key: mast, part: "truss", length_m: near(FLOAT.clear * R), radius_m: near(Math.max(0.8, 0.02 * R)), ...(top ? { on: top } : {}), place: "front" },
      { key: bag, part: "envelope", length_m: near(2 * R), radius_m: near(R), paint: lift?.fill === "hot" ? "#D9B48A" : "#E6E2D6", on: mast, place: "front" },
    ],
  };
}

/** What the air is like where it floats, what holds it up in it, and what that takes. */
export function aloftWords(s: Pick<BaseSums, "aloft" | "lift">): string[] {
  const [a, l] = [s.aloft, s.lift];
  const out: string[] = [];
  if (a && Math.abs(a.wind_m_s) >= 1) out.push(`The wind there, ${sayNumber(Math.abs(a.wind_m_s), 2)} m/s, carries it ${a.wind_m_s > 0 ? "east" : "west"}, once round the world in ${sayNumber(Math.abs(360 / a.drift_deg_day), 2)} days.`);
  if (!l) return out;
  if (l.radius_m === undefined) return [...out, `Filled with ${l.name}, it would sink: that is no lighter than the air there. It is kept where you put it, and marked implausible.`];
  const size = `an envelope ${sayNumber(2 * l.radius_m, 2)} m across`;
  if (l.fill === "air") out.push(`The air its people breathe is lighter than the air there, so ${size} of it holds up all ${sayNumber(l.hung_kg / 1000, 2)} t, and could be lived in.`);
  else out.push(`It hangs its ${sayNumber(l.hung_kg / 1000, 2)} t under ${size}, filled with ${l.name}.`);
  if (l.heat_w > 0) out.push(`Keeping that at ${sayNumber(l.inside_k - constant("T0C"), 3)} °C takes ${sayNumber(l.heat_w / 1e6, 2)} MW of heat, which its reactor gives.`);
  if (l.implausible) out.push(`That is implausibly big: a denser level, or a lighter filling, would need less.`);
  return out;
}

/** What hangs, without the envelope and what rides on it: a picture close enough to see the rooms. */
export function belowTheRoof(r: BuildRecipe): BuildRecipe {
  const roof = r.parts.findIndex((p) => p.key === "yoke");
  return roof < 0 ? r : { ...r, parts: r.parts.slice(0, roof + 1) };
}
