// The base maker (BM1; Alex 25 Dec 2026: "command station and living quarters then labs moe quarters, power, comms etc...
// a cool proc gen based on solid scince andplanetary conditions"). How many people a base is for and what it is for
// choose its rooms (base-ships `base_design`); the kernel's base sums say what the world asks of its walls, its cover and
// its power (`base_sums`, read here, never worked out here); this file arranges them: rooms on a grid of cells round a
// command room, joined by passages, with garages and airlocks facing out, then what stands apart (pads, a field of
// panels, a reactor over the way) and the roads between. The same seed gives the same base everywhere. Pure numbers.
import { say, sayNumber, type BaseAerial, type BaseDesignRules, type BaseLink, type BasePurpose, type BaseRoomRule, type BaseSums, type PartsPalette, type RoomStyle } from "../../ui-contract/src/index.ts";
import { cellsOf, coveredBy, joinsOf, LOOKS, quarter, buildOfPlan, shellOf, type BasePlan, type PlanRoom } from "./base-plan.ts";
import { MINE_ROOM, digReach, WAY_STOPS_M, pitOf, tipOf, type Dig } from "./base-digs.ts";
import { fleetFor } from "./base-vehicles.ts";
import { gateDoor } from "./room-pieces.ts";
import { launchPad } from "./launch-pad.ts";
import { routeWays, type Blocked } from "./base-ways.ts";
import { placeBuild, type BuildRecipe, type BuiltPart, type BuiltWay } from "./ship-build.ts";

/** What a base is asked for, and what is known of its spot past the kernel's sums. */
export interface BaseOrder {
  name: string;
  people: number;
  purpose: string;
  seed: number;
  /** A style of the palette's; missing: the one that suits the spot. */
  style?: string;
  /** Someone can walk about outside with no suit (the habitability class of the spot). */
  walkable: boolean;
  /** It rains or snows something there. */
  wet?: boolean;
  temperature_k?: number;
  /** Landing pads, over the purpose's own. */
  pads?: number;
  /** A pad that rockets stand up on and leave from (LS1), with its tower: a ring on legs for a small place, a table over a
   * trench for a big one. */
  launch?: boolean;
  /** A clear dome over all of it but the pads, the fuel and what burns: inside it people walk about with no suit. */
  dome?: boolean;
  /** How far out that dome must stand, m: on a crater's rim. It is never smaller than what it covers. */
  dome_m?: number;
  /** Whether it has a mine; missing: where what it is for digs. */
  mine?: boolean;
  /** The weight things have there, m/s²: what its vehicles are chosen by. */
  gravity_m_s2?: number;
  /** More about the people and the setting, for the look: rich, old, new, strange, garrison... */
  words?: readonly string[];
}

/** One build of the set, and where it stands from the spot chosen, metres. */
export interface SetPiece {
  id: string;
  name: string;
  /** The kept design it is one of, which says what power it draws. */
  design?: string;
  recipe: BuildRecipe;
  east_m: number;
  north_m: number;
}

/** Ground its people have worked: a pit dug out or rock heaped up, metres from the spot chosen. */
export interface SetDig {
  id: "pit" | "tip";
  name: string;
  east_m: number;
  north_m: number;
  /** In the order they are made. */
  digs: Dig[];
}

export interface MadeBase {
  /** The base itself first. */
  pieces: SetPiece[];
  /** What its mine has dug out and tipped; none for one that digs nothing. */
  digs?: SetDig[];
  plan: BasePlan;
  style: RoomStyle | null;
  /** Rooms by kind, as the programme counted them. */
  rooms: { id: string; name: string; count: number }[];
  /** The people it has beds for. */
  beds: number;
  volume_m3: number;
  shell_m2: number;
  /** Why it is built so, in sentences: each reads one figure of the kernel's. */
  why: string[];
}

/** The rocket a base's launch pad is set out for, metres: a small one while few live there, a big one past that. Authored. */
const LAUNCH = { big_from: 60, small: { length_m: 30, width_m: 3 }, big: { length_m: 60, width_m: 6 } } as const;

/** The most rooms one base is laid out with: more people than that are housed in blocks of streets round it. */
export const ROOMS_MOST = 90;

function rng32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The rooms a base of so many people wants, in the order they are built: one of each kind first, by the rules' order,
 * then the rest in turn. More quarters and stores follow until everybody has the room the rules give them. */
export function programme(rules: BaseDesignRules, purpose: BasePurpose | undefined, people: number, sealed: boolean, volume_m3: number, volumeOf: (part: string) => number): BaseRoomRule[] {
  const each = (r: BaseRoomRule) => purpose?.rooms?.[r.id] ?? r.people_each;
  const want = new Map<string, number>();
  for (const r of rules.rooms) {
    const asked = purpose?.rooms?.[r.id] !== undefined;
    const from = asked ? Math.min(r.from ?? 1, 6) : (r.from ?? 1);
    const n = people < from ? 0 : Math.ceil(people / each(r));
    want.set(r.id, Math.max(n, sealed ? (r.least_sealed ?? 0) : 0));
  }
  const total = () => rules.rooms.reduce((s, r) => s + (want.get(r.id) ?? 0) * volumeOf(r.part), 0);
  const roomy = ["quarters", "stores", "bay"].filter((id) => (want.get(id) ?? 0) > 0);
  for (let i = 0; total() < volume_m3 && roomy.length && [...want.values()].reduce((a, b) => a + b, 0) < ROOMS_MOST; i++) want.set(roomy[i % roomy.length]!, want.get(roomy[i % roomy.length]!)! + 1);
  const out: BaseRoomRule[] = [];
  for (let k = 0; out.length < ROOMS_MOST; k++) {
    const next = rules.rooms.filter((r) => (want.get(r.id) ?? 0) > k);
    if (!next.length) break;
    out.push(...next);
  }
  return out.slice(0, ROOMS_MOST);
}

/** What the spot is like, in the words a style's `suits` uses. */
export function spotWords(o: BaseOrder, s: BaseSums, purpose?: BasePurpose): Set<string> {
  const t = o.temperature_k;
  const w = new Set<string>(["any", o.purpose, ...(purpose?.words ?? []), ...(o.words ?? [])]);
  if (s.round) w.add("round");
  if (s.push === "even") w.add("even");
  if (s.push === "in" && s.round) w.add("crush");
  if (s.outside_pa !== undefined && s.outside_pa < 1000) w.add("airless");
  if ((s.cover_m ?? 0) > 0) w.add("dose");
  w.add(o.wet ? "wet" : "dry");
  if (t !== undefined && t < 250) w.add("cold");
  if (t !== undefined && t > 330) w.add("hot");
  if (s.braced) w.add("wind");
  if (o.people <= 12) w.add("small");
  if (o.people >= 60) w.add("settled");
  return w;
}

/** The style that suits a spot: the likeliest of those that fit it, with a throw of the seed so not every moon looks alike. */
export function styleFor(styles: readonly RoomStyle[], o: BaseOrder, s: BaseSums, purpose?: BasePurpose): RoomStyle | null {
  const asked = styles.find((x) => x.id === o.style);
  if (asked) return asked;
  const words = spotWords(o, s, purpose);
  const rnd = rng32(o.seed ^ 0x51f7);
  const scored = styles.map((x) => {
    const fit = (x.suits ?? []).filter((w) => words.has(w) && w !== "any").length;
    // Round walls hold air; straight ones do not want to. Something strange is only built where it is asked for.
    const wrong = (s.round && s.push === "out" && !x.suits?.includes("round") && !x.suits?.includes("dose") ? 2 : 0) + (x.suits?.includes("strange") && !words.has("strange") ? 3 : 0);
    // A look made for what the base is for comes before one that suits the ground.
    const meant = (x.suits ?? []).some((w) => purpose?.words?.includes(w)) ? 6 : 0;
    return { x, v: fit + meant - wrong + 1.6 * rnd() };
  });
  return scored.sort((a, b) => b.v - a.v)[0]?.x ?? null;
}

/** Rooms that let the world in: no soil over them. */
const OPEN_ROOMS = new Set(["airlock", "garage", "comms"]);
/** Rooms that may stand on their own where people can walk between. */
const APART = new Set(["workshop", "garage", "stores", "greenhouse", "comms", "power", "plant", "lab"]);
/** Rooms in the second colour, and in the third. */
const MARKED = new Set(["command", "comms", "medbay", "mess"]);
const WORKING = new Set(["garage", "workshop", "plant", "power", "stores"]);
const PASSAGE = ["", "room-cell", "room-passage-2", "room-passage-3", "room-passage-4"] as const;

interface Placed extends PlanRoom {
  id: string;
  passage: boolean;
}

/** The rooms laid out on the grid. */
function layOut(list: readonly BaseRoomRule[], o: BaseOrder, s: BaseSums, style: RoomStyle | null, palette: PartsPalette): Placed[] {
  const rnd = rng32(o.seed);
  const parts = new Map(palette.parts.map((p) => [p.id, p]));
  const sealed = !o.walkable;
  const rooms: Placed[] = [];
  const at = new Map<string, string>();
  /** Cells kept clear in front of a way in. */
  const clear = new Set<string>();
  const take = (r: Placed) => {
    rooms.push(r);
    for (const c of coveredBy(r, parts.get(r.part)!)) at.set(String(c), r.key);
  };
  const around = (cells: readonly [number, number][]) => cells.flatMap(([x, y]) => LOOKS.map(([e, n]) => String([x + e, y + n])));
  /** Free to stand there, touching nothing but `ok`. */
  const free = (r: PlanRoom, ok: ReadonlySet<string>) => {
    const cells = coveredBy(r, parts.get(r.part)!);
    return cells.every((c) => !at.has(String(c)) && !clear.has(String(c))) && around(cells).every((c) => !at.has(c) || ok.has(at.get(c)!));
  };
  /** The run a door needs before it. */
  const run = (r: PlanRoom, part: string, deep: number): string[] | null => {
    const p = parts.get(part)!;
    const [de, dn] = LOOKS[quarter(r.turn)]!;
    const cells = coveredBy(r, p);
    const mine = new Set(cells.map(String));
    const out: string[] = [];
    for (const [x, y] of cells) {
      if (mine.has(String([x + de, y + dn]))) continue;
      for (let k = 1; k <= deep; k++) {
        const c = String([x + de * k, y + dn * k]);
        if (at.has(c)) return null;
        out.push(c);
      }
    }
    return out;
  };
  // Round rooms stand a passage apart; square ones may share a wall. The colder or harder the outside, the closer.
  const rounded = (style?.corner?.cut_m ?? 0) > 1;
  const tight = (s.cover_m ?? 0) > 0 || (o.temperature_k ?? 290) < 230 ? 1 : 0;
  const count = new Map<string, number>();
  let ways = 0;
  for (const rule of list) {
    if (!parts.has(rule.part)) continue;
    const n = (count.get(rule.id) ?? 0) + 1;
    count.set(rule.id, n);
    const key = n > 1 ? `${rule.id}-${n}` : rule.id;
    const shape = parts.get(rule.part)!.shape;
    if (!rooms.length) {
      const [w, h] = cellsOf(parts.get(rule.part)!, 0);
      take({ key, id: rule.id, part: rule.part, e: (w % 2) / 2, n: (h % 2) / 2, turn: 0, passage: false });
      continue;
    }
    const faces_out = shape.opening === "door" || shape.opening === "gate";
    const one_round = shape.round_ends === 1;
    const mid = [0, 1].map((k) => rooms.reduce((t, r) => t + (k ? r.n : r.e), 0) / rooms.length) as [number, number];
    // Where people can walk, some of the working rooms stand on their own a few steps off, with a door of their own.
    const apart = !sealed && APART.has(rule.id) && rooms.length > 3 && rnd() < 0.45;
    let best: { score: number; room: Placed; way: Placed | null; clear: string[] } | null = null;
    for (let k = 0; k < 520; k++) {
      const from = rooms[Math.floor(rnd() * rooms.length)]!;
      if (from.passage && rnd() < 0.55) continue;
      const fp = parts.get(from.part)!;
      if (fp.shape.round_ends && !from.passage) continue;
      const side = Math.floor(rnd() * 4) as 0 | 1 | 2 | 3;
      const [de, dn] = LOOKS[side]!;
      // A way in keeps its own wall; nothing is joined to it.
      if ((fp.shape.opening === "door" || fp.shape.opening === "gate") && quarter(from.turn) === side) continue;
      const turn = (faces_out ? side : one_round ? (side + 2) % 4 : Math.floor(rnd() * 4)) * 90;
      if (faces_out && rnd() < 0.35 && shape.opening === "gate") continue;
      const gap = apart ? 2 + Math.floor(rnd() * 3) : from.passage ? 0 : rounded ? 1 + Math.floor(rnd() * (tight ? 2 : 3)) : Math.floor(rnd() * (tight ? 2 : 4));
      const face = coveredBy(from, fp).filter(([x, y]) => at.get(String([x + de, y + dn])) !== from.key);
      const start = face[Math.floor(rnd() * face.length)]!;
      // A passage carries on straight, or turns off its side at its far end.
      const [w, h] = cellsOf(parts.get(rule.part)!, turn);
      const [px, py] = [start[0] + de * (gap + 1), start[1] + dn * (gap + 1)];
      const across = side % 2 ? h : w;
      const slide = Math.floor(rnd() * across);
      const e = side % 2 ? (de > 0 ? px + w / 2 : px + 1 - w / 2) : px - slide + w / 2;
      const nn = side % 2 ? py - slide + h / 2 : dn > 0 ? py + h / 2 : py + 1 - h / 2;
      const room: Placed = { key, id: rule.id, part: rule.part, e, n: nn, turn, passage: false, ...(apart && shape.opening !== "gate" ? { opening: "door" as const } : {}) };
      // Round-ended rooms are joined by their flat end, at its middle.
      if (one_round && Math.abs(slide + 0.5 - across / 2) > 0.51) continue;
      const lane = gap > 0 && !apart ? ({ key: `way-${ways + 1}`, id: "way", part: PASSAGE[gap]!, e: start[0] + 0.5 + (de * (gap + 1)) / 2, n: start[1] + 0.5 + (dn * (gap + 1)) / 2, turn: side % 2 ? 90 : 0, passage: true } satisfies Placed) : null;
      if (lane && !free(lane, new Set([from.key]))) continue;
      if (!free(room, new Set(gap === 0 ? [from.key] : []))) continue;
      const room_faces = faces_out || apart;
      if (apart && !faces_out) room.turn = turn;
      const before = room_faces ? run(room, rule.part, shape.opening === "gate" ? 5 : 3) : [];
      if (!before) continue;
      const d = Math.hypot(e - mid[0], nn - mid[1]);
      const nearest = (id: string) => Math.min(12, ...rooms.filter((r) => (id === "hub" ? r === rooms[0] : r.id === id)).map((r) => Math.hypot(r.e - e, r.n - nn)));
      const near = (rule.near ?? []).reduce((t, id) => t + (rooms.some((r) => (id === "hub" ? r === rooms[0] : r.id === id)) ? nearest(id) : 0), 0) / Math.max(1, rule.near?.length ?? 1);
      const far = (rule.far ?? []).reduce((t, id) => t + (rooms.some((r) => r.id === id) ? Math.max(0, 8 - nearest(id)) : 0), 0);
      // A second way out, or a second store or plant, is worth most on the far side from the first.
      const spread = rule.spread && n > 1 ? -1.1 * nearest(rule.id) : 0;
      const score = (0.35 + 0.45 * tight) * d + 0.5 * near + 0.5 * far + spread + (lane ? 0.35 * gap : apart ? 0 : 1.6 - tight) + (from.passage ? 0.6 : 0) + 3.2 * rnd();
      if (!best || score < best.score) best = { score, room, way: lane, clear: before };
    }
    if (!best) continue;
    if (best.way) (take(best.way), ways++);
    take(best.room);
    for (const c of best.clear) clear.add(c);
  }

  // Where nobody can step outside to go round, a second way through: passages that close a loop between far rooms.
  if (sealed) {
    const loops = Math.floor(list.length / 6);
    for (let k = 0, made = 0; k < 600 && made < loops; k++) {
      const a = rooms[Math.floor(rnd() * rooms.length)]!;
      const p = parts.get(a.part)!;
      if (a.passage || p.shape.round_ends) continue;
      const side = Math.floor(rnd() * 4);
      if (p.shape.opening && p.shape.opening !== "blind" && quarter(a.turn) === side) continue;
      const [de, dn] = LOOKS[side]!;
      const face = coveredBy(a, p).filter(([x, y]) => at.get(String([x + de, y + dn])) !== a.key);
      const c = face[Math.floor(rnd() * face.length)]!;
      for (let gap = 1; gap <= 4; gap++) {
        const hit = at.get(String([c[0] + de * (gap + 1), c[1] + dn * (gap + 1)]));
        if (!hit) continue;
        const b = rooms.find((r) => r.key === hit)!;
        const q = parts.get(b.part)!;
        const lane: Placed = { key: `way-${ways + 1}`, id: "way", part: PASSAGE[gap]!, e: c[0] + 0.5 + (de * (gap + 1)) / 2, n: c[1] + 0.5 + (dn * (gap + 1)) / 2, turn: side % 2 ? 90 : 0, passage: true };
        const into_door = q.shape.opening && q.shape.opening !== "blind" && quarter(b.turn) === (side + 2) % 4;
        if (hit !== a.key && !b.passage && !q.shape.round_ends && !into_door && free(lane, new Set([a.key, hit])) && steps(rooms, palette, a.key, hit) >= 4) (take(lane), ways++, made++);
        break;
      }
    }
  }
  return rooms;
}

/** How many rooms lie between two, by the ways that join them. */
function steps(rooms: readonly PlanRoom[], palette: PartsPalette, a: string, b: string): number {
  const joins = joinsOf({ name: "", cell_m: 1, rooms: [...rooms], rest: [], ways: [] }, palette);
  let edge = [a];
  const seen = new Set(edge);
  for (let d = 0; edge.length; d++) {
    if (edge.includes(b)) return d;
    edge = edge.flatMap((k) => [...(joins.get(k) ?? [])]).filter((k) => !seen.has(k) && seen.add(k));
  }
  return Infinity;
}

const slab = (key: string, radius_m: number): BuiltPart => ({ key, part: "slab", radius_m, paint: "#55585A" });
const tower = (name: string): BuildRecipe => ({
  format: "sse.build/1",
  name,
  parts: [slab("slab", 1.5), { key: "mast", part: "truss", on: "slab", place: "front", length_m: 14, radius_m: 0.3 }, { key: "lamp", part: "area-light", on: "mast", place: "front" }],
});

/** Rows of panels, as near square as their number goes, their high edge away from the sun's side of the sky. */
function panelField(name: string, area_m2: number, table_m2: number, south: boolean): BuildRecipe {
  const n = Math.max(2, Math.min(160, Math.ceil(area_m2 / table_m2)));
  const cols = Math.max(1, Math.round(Math.sqrt(n / 2.4)));
  const rows = Math.ceil(n / cols);
  const [dx, dy] = [13.5, 6.2];
  const spots = Array.from({ length: n }, (_, i) => [((i % cols) - (cols - 1) / 2) * dx, (Math.floor(i / cols) - (rows - 1) / 2) * dy] as const).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  const [e0, n0] = spots[0]!;
  return {
    format: "sse.build/1",
    name,
    parts: spots.map(([e, nn], i): BuiltPart => {
      const [de, dn] = [e - e0, nn - n0];
      const own = { key: `row-${i + 1}`, part: "solar-table", ...(south ? {} : { turn_deg: 180 }) };
      return i ? { ...own, on: "row-1", place: "hull", along: 0.5, clock_deg: ((Math.atan2(de, dn) * 180) / Math.PI + 360) % 360, out_m: Math.hypot(de, dn) - 3.8 } : own;
    }),
  };
}

/** What a layout drew that its power answers to. */
export interface Drawn {
  shell_m2: number;
  loads: Record<string, number>;
  ships_fuelled: number;
  wares: string[];
  links: string[];
}

/** How many ships a base keeps fuel for, by what it is for and how many pads it has. */
export const shipsFuelled = (purpose: BasePurpose | undefined, pads: number): number => (purpose?.ships_fuelled ?? 0) * Math.max(1, pads);

/** What a base wins from where it is, by the ids the kernel is asked with (`stores.wares`). `mine`: someone asked for one, or for
 * none; a base that is there for something else then digs rock for its own use. Where nothing `solid` is (in orbit, afloat) there is nothing to dig a trial pit in. */
export function waresOf(rules: Pick<BaseDesignRules, "stores">, purpose: BasePurpose | undefined, solid: boolean, mine?: boolean): string[] {
  const own = purpose?.wares ?? [];
  const kinds = new Map((rules.stores?.wares ?? []).map((w) => [w.id, w]));
  const trial = (id: string) => !!kinds.get(id)?.dug && !(kinds.get(id)!.kg_day > 0);
  if (!solid || mine === false) return own.filter((id) => !trial(id));
  return mine && !own.some((id) => kinds.get(id)?.dug && !trial(id)) ? [...own.filter((id) => !trial(id)), OWN_ROCK] : own;
}
/** The ware a base digs that is there for something else. */
const OWN_ROCK = "rock";
/** Whether what a base is for digs. */
export const digsOf = (rules: Pick<BaseDesignRules, "stores">, purpose: BasePurpose | undefined): boolean => !!purpose?.wares?.some((id) => rules.stores?.wares?.some((w) => w.id === id && w.dug));

/** A tank's height for each metre of its radius, and the smallest worth standing on its own, m (authored for the picture,
 * fudge register BM1-stores). */
const TANK = { tall: 1.8, least_m: 0.9 } as const;
/** The upright tank that holds so much, in the base's own style. */
function tankOf(key: string, m3: number, style: RoomStyle | null, paint: number): BuiltPart {
  const r = Math.max(TANK.least_m, Math.cbrt(m3 / (TANK.tall * Math.PI)));
  const p = style?.paints?.[paint % Math.max(1, style.paints.length)];
  const near = (x: number) => Math.round(x * 100) / 100;
  return { key, part: "room-tank", radius_m: near(r), length_m: near(TANK.tall * r), ...(p ? { paint: p } : {}), ...(style ? { style: style.id } : {}) };
}
/** A few tanks side by side, the tallest first with the rest round it, their feet on one level. */
function tankFarm(name: string, tanks: readonly BuiltPart[]): BuildRecipe {
  const [root, ...rest] = [...tanks].sort((a, b) => b.length_m! - a.length_m!);
  return { format: "sse.build/1", name, parts: [root!, ...rest.map((t, i): BuiltPart => ({ ...t, on: root!.key, place: "hull", along: t.length_m! / (2 * root!.length_m!), clock_deg: 90 + 120 * i, out_m: 1.6 }))] };
}

/** How many of each thing that may draw power: rooms by kind, and what stands by them by design. */
export function loadsOf(plan: BasePlan, pieces: readonly SetPiece[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of [...plan.rooms.map((r) => r.part.replace(/^room-/, "")), ...pieces.flatMap((p) => p.design ?? (p.id.startsWith("works-") ? p.recipe.parts[0]!.part : []))]) out[id] = (out[id] ?? 0) + 1;
  return out;
}

const reaches = new WeakMap<BuildRecipe, number>();
/** How far a build reaches from its middle over the ground, m. */
export function groundReach(r: BuildRecipe, palette: PartsPalette): number {
  let v = reaches.get(r);
  if (v === undefined) reaches.set(r, (v = Math.max(3, ...placeBuild(r, palette).placed.map((q) => Math.hypot(q.y, q.z) + Math.max(q.part.shape.radius_m, (q.part.shape.span_m ?? 0) / 2)))));
  return v;
}

/** The ground round a floor plan: its doors, what is taken, and a way to stand another thing there. */
export function yardOf(plan: BasePlan, pieces: SetPiece[], palette: PartsPalette, rnd: () => number) {
  const parts = new Map(palette.parts.map((p) => [p.id, p]));
  const laid = plan.rooms.filter((r) => parts.has(r.part));
  const [root, cell] = [laid[0]!, plan.cell_m];
  const metres = laid.flatMap((r) => coveredBy(r, parts.get(r.part)!)).map(([x, y]) => [(x + 0.5 - root.e) * cell, (y + 0.5 - root.n) * cell] as const);
  const reach = Math.max(...metres.map((m) => Math.hypot(...m))) + 4;
  const blocked: Blocked[] = metres.map(([x, y]) => ({ x, y, r: cell * 0.75 }));
  const stood: Blocked[] = [{ x: 0, y: 0, r: reach }];
  const took = (p: SetPiece, r: number) => {
    stood.push({ x: p.east_m, y: p.north_m, r });
    blocked.push({ x: p.east_m, y: p.north_m, r });
  };
  for (const p of pieces) took(p, groundReach(p.recipe, palette));
  const clear = (x: number, y: number, r: number) => stood.every((q) => Math.hypot(q.x - x, q.y - y) > q.r + r + 6);
  /** The nearest clear ground for something `r` in reach, from `off` out, looking `toward` first. */
  const spot = (r: number, off: number, toward: number): { east_m: number; north_m: number } => {
    let got = { x: 0, y: 0 };
    search: for (let far = Math.max(off, reach + r + 8); ; far += 12)
      for (let k = 0; k < 24; k++) {
        const a = toward + ((k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI) / 12;
        got = { x: far * Math.sin(a), y: far * Math.cos(a) };
        if (clear(got.x, got.y, r)) break search;
      }
    return { east_m: Math.round(got.x * 10) / 10, north_m: Math.round(got.y * 10) / 10 };
  };
  const stand = (piece: Omit<SetPiece, "east_m" | "north_m">, r: number, off: number, toward: number): SetPiece => {
    const p = { ...piece, ...spot(r, off, toward) };
    took(p, r);
    pieces.push(p);
    return p;
  };
  const looks = new Map((palette.room_styles ?? []).map((s) => [s.id, s]));
  const doors = laid.flatMap((r) => {
    const op = r.opening ?? parts.get(r.part)!.shape.opening;
    if (op !== "door" && op !== "gate") return [];
    const [de, dn] = LOOKS[quarter(r.turn)]!;
    const [w, h] = cellsOf(parts.get(r.part)!, r.turn);
    const k = (quarter(r.turn) % 2 ? w : h) / 2;
    const part = parts.get(r.part)!;
    const style = looks.get(r.style!);
    // The way in and the room behind it, as the gate itself has them.
    const behind = op === "gate" ? gateDoor({ key: r.key, shape: { ...part.shape, opening: op }, x0: 0, y: 0, z: 0, turn_deg: 0, upper: false, ...(r.cover_m ? { cover_m: r.cover_m } : {}), ...(style ? { style } : {}) })?.room : undefined;
    return [{ gate: op === "gate", open: !!behind, half_m: behind?.open.u[1] ?? 0, deep_m: behind ? behind.hall[2]![1] - behind.hall[0]![1] : 0, x: (r.e - root.e + de * k) * cell + de * 3, y: (r.n - root.n + dn * k) * cell + dn * 3, a: Math.atan2(de, dn) }];
  });
  const gates = doors.filter((d) => d.gate);
  const main = gates[0] ?? doors[0];
  const hall: [number, number] = main ? [main.x, main.y] : [0, -reach];
  const links: { from: [number, number]; to: [number, number]; kind: BuiltWay["kind"] }[] = [];
  /** Ways laid straight, not looked for: a haul road's last stretch, over ground its mine may grow into. */
  const spurs: BuiltWay[] = [];
  return { doors, gates, main, hall, links, spurs, reach, blocked, clear, took, spot, stand, pieces };
}

/** Its panels, its reactor or both, as the kernel sized them. `was`: where they stood before, kept while there is room. */
function putPower(yard: ReturnType<typeof yardOf>, name: string, s: BaseSums, palette: PartsPalette, style: RoomStyle | null, latitude_deg: number, was: ReadonlyMap<string, SetPiece> = new Map()): void {
  const parts = new Map(palette.parts.map((p) => [p.id, p]));
  const ahead = yard.main?.a ?? 0;
  const put = (piece: Omit<SetPiece, "east_m" | "north_m">, r: number, off: number, toward: number, kind: BuiltWay["kind"]) => {
    const old = was.get(piece.id);
    if (old && yard.clear(old.east_m, old.north_m, r)) {
      const p = { ...piece, east_m: old.east_m, north_m: old.north_m };
      yard.took(p, r);
      return void yard.pieces.push(p);
    }
    const p = yard.stand(piece, r, off, toward);
    yard.links.push({ from: nearestDoor(yard.doors, p) ?? yard.hall, to: [p.east_m, p.north_m], kind });
  };
  // The panels go behind the door or to a side of it, whichever is farthest from the west: a base is come upon from there
  // (it is put to the east of whoever stands there), and a field of panels in front hides all of it.
  const behind = [ahead + Math.PI, ahead + Math.PI / 2, ahead - Math.PI / 2].reduce((a, b) => (Math.sin(b) > Math.sin(a) + 1e-6 ? b : a));
  const table = parts.get("solar-table")?.figures.area_m2?.v ?? 0;
  if (s.panels_m2 && table) {
    const field = panelField(`${name} solar field`, s.panels_m2, table, latitude_deg >= 0);
    put({ id: "solar", name: `${name} solar field`, recipe: field }, 0.62 * Math.sqrt(field.parts.length * 13.5 * 6.2) + 4, 0, behind, "path");
  }
  const kind = s.reactor === "fusion" && parts.has("room-fusion") ? "room-fusion" : "room-reactor";
  if (s.source !== "solar" && parts.has(kind)) {
    const paint = style?.paints?.[2];
    const house: BuildRecipe = { format: "sse.build/1", name: `${name} reactor`, parts: [{ key: "reactor", part: kind, ...(paint ? { paint } : {}), ...(style ? { style: style.id } : {}) }, { key: "beacon", part: "beacon", on: "reactor", place: "front" }] };
    // Past a day's walk the picture stops, not the rule: the sentence says how far.
    put({ id: "reactor", name: `${name} reactor`, recipe: house }, 8, Math.min(600, Math.max(40, s.standoff_m ?? 0) + yard.reach), ahead + 2.4, "track");
  }
}

/** Its tanks, as the kernel sized them: air and water in a farm on each side of the base, fuel out by the pads, every one
 * apart from the next so that a stone from the sky or a raider takes one and not all. */
function putStores(yard: ReturnType<typeof yardOf>, name: string, s: BaseSums, palette: PartsPalette, style: RoomStyle | null, was: ReadonlyMap<string, SetPiece> = new Map()): void {
  if (!palette.parts.some((p) => p.id === "room-tank")) return;
  const ahead = yard.main?.a ?? 0;
  const put = (id: string, called: string, recipe: BuildRecipe, off: number, toward: number) => {
    const r = groundReach(recipe, palette) + 1;
    const old = was.get(id);
    if (old && yard.clear(old.east_m, old.north_m, r)) {
      const p = { ...old, recipe };
      yard.took(p, r);
      return void yard.pieces.push(p);
    }
    const p = yard.stand({ id, name: called, recipe }, r, off, toward);
    yard.links.push({ from: nearestDoor(yard.doors, p) ?? yard.hall, to: [p.east_m, p.north_m], kind: "path" });
  };
  putWares(yard, name, s, palette, style, was);
  const own = s.stores.filter((x) => !x.indoors && !x.keep && x.id !== "fuel");
  const count = Math.max(0, ...own.map((x) => x.count));
  for (let i = 0; i < count; i++) {
    const tanks = own.filter((x) => i < x.count).map((x, k) => tankOf(x.id, x.each_m3, style, k));
    put(`tanks-${i + 1}`, `${name} tanks ${i + 1}`.trim(), tankFarm(`${name} tanks`.trim(), tanks), 0, ahead + 0.6 + (2 * Math.PI * i) / count);
  }
  const fuel = s.stores.find((x) => x.id === "fuel");
  // Out where a leak or a fire reaches nobody, and fanned out toward the pads.
  if (fuel) for (let i = 0; i < fuel.count; i++) put(`fuel-${i + 1}`, `${name} fuel ${i + 1}`.trim(), tankFarm(`${name} fuel`.trim(), [tankOf("fuel", fuel.each_m3, style, 2)]), yard.reach + 45, ahead + (i % 2 ? 1 : -1) * (0.7 + 0.45 * Math.floor(i / 2)));
}

/** What a base's dishes are for, by what it is for. */
export const linksOf = (rules: BaseDesignRules, purpose: BasePurpose | undefined): string[] => purpose?.links ?? rules.radio?.usual ?? [];

/** Which way from its front door a base listens, radians: away from its works and its pads; how far off, m, its listening
 * dishes stand from what hums; and the ground each dish has to itself, for each metre of its radius; and
 * the shortest post, m, that lifts one over a passer-by (fudge register, BM7-aerials). */
const LISTEN = { side: -2.3, off_m: 45, apart: 3, post_m: 3 } as const;

/** The dishes of one of its jobs, in rows: those that work as one all look one way, those that follow different things
 * each their own. */
function dishField(name: string, l: BaseLink, tall: number): BuildRecipe {
  const r = Math.round(50 * l.dish_m) / 100;
  const cols = Math.max(1, Math.round(Math.sqrt(l.count * 1.5)));
  const rows = Math.ceil(l.count / cols);
  const step = LISTEN.apart * r + 2;
  const spots = Array.from({ length: l.count }, (_, i) => {
    const row = Math.floor(i / cols);
    // Every other row stands in the gaps of the last, so none looks into another's back.
    return [((i % cols) - (cols - 1) / 2 + (row % 2 ? 0.25 : -0.25) * (rows > 1 ? 1 : 0)) * step, (row - (rows - 1) / 2) * step] as const;
  }).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  const each = Math.max(1, Math.round(l.count / l.at_once));
  const [e0, n0] = spots[0]!;
  return {
    format: "sse.build/1",
    name,
    parts: spots.map(([e, n], i): BuiltPart => {
      const [de, dn] = [e - e0, n - n0];
      const own = { key: `dish-${i + 1}`, part: "aerial-dish", radius_m: r, length_m: Math.round(100 * Math.max(tall * r, r + LISTEN.post_m)) / 100, turn_deg: (35 + 137 * Math.floor(i / each)) % 360 };
      return i ? { ...own, on: "dish-1", place: "hull", along: 0.5, clock_deg: ((Math.atan2(de, dn) * 180) / Math.PI + 360) % 360, out_m: Math.hypot(de, dn) - 2 * r } : own;
    }),
  };
}

/** Its dishes, as the kernel sized them. */
function putDishes(yard: ReturnType<typeof yardOf>, name: string, s: BaseSums, palette: PartsPalette, was: ReadonlyMap<string, SetPiece> = new Map()): void {
  const part = palette.parts.find((p) => p.id === "aerial-dish");
  if (!part) return;
  const ahead = yard.main?.a ?? 0;
  (s.links ?? []).forEach((l, k) => {
    const id = `dishes-${l.id}`;
    const recipe = dishField(`${name} ${l.count > 1 ? "dishes" : "dish"}`.trim(), l, part.shape.length_m / part.shape.radius_m);
    const r = groundReach(recipe, palette) + 1;
    const old = was.get(id);
    if (old && yard.clear(old.east_m, old.north_m, r)) {
      yard.took({ ...old, recipe }, r);
      yard.pieces.push({ ...old, recipe });
      return;
    }
    const p = yard.stand({ id, name: recipe.name, recipe }, r, l.listens ? yard.reach + r + LISTEN.off_m : 0, ahead + LISTEN.side + 0.7 * k);
    yard.links.push({ from: nearestDoor(yard.doors, p) ?? yard.hall, to: [p.east_m, p.north_m], kind: "path" });
  });
}

/** Its masts, flat panels and domed dishes. */
function putAerials(yard: ReturnType<typeof yardOf>, name: string, people: number, list: readonly BaseAerial[], palette: PartsPalette, style: RoomStyle | null): void {
  const parts = new Map(palette.parts.map((p) => [p.id, p]));
  const ahead = yard.main?.a ?? 0;
  let k = 0;
  for (const a of list) {
    const part = parts.get(a.part);
    if (!part) continue;
    const n = Math.min(a.most, Math.max(a.least ?? 1, Math.round(people / a.people_each)));
    for (let i = 0; i < n; i++, k++) {
      const paint = a.part === "aerial-radome" ? style?.paints?.[0] : undefined;
      const recipe: BuildRecipe = { format: "sse.build/1", name: part.name, parts: [{ key: "aerial", part: a.part, turn_deg: 90 * (i % 4), ...(paint ? { paint } : {}) }, ...(a.part === "aerial-mast" ? [{ key: "beacon", part: "beacon", on: "aerial", place: "front" as const }] : [])] };
      // All round it, so that no building stands between any part of the sky and one of them.
      yard.stand({ id: `${a.part}-${i + 1}`, name: `${name} ${part.name.split(",")[0]}${n > 1 ? ` ${i + 1}` : ""}`.trim(), recipe }, groundReach(recipe, palette), 0, ahead + LISTEN.side + 2.4 * k);
    }
  }
}

/** What its dishes reach and hear, a sentence for each job. */
export function linkWords(s: Pick<BaseSums, "links">): string[] {
  return (s.links ?? []).map((l) => {
    const wide = say(l.dish_m, "length", undefined, { sig: 2 }).text;
    const dishes = l.count > 1 ? `${sayNumber(l.count)} dishes, each ${wide} across,` : `One dish ${wide} across`;
    const short = l.carries_bits_s < 0.98 * l.bits_s;
    if (l.listens) return `${dishes.replace(/^./, (c) => c.toUpperCase())} ${l.count > 1 ? "listen" : "listens"} for ${l.says}, and ${l.count > 1 ? "hear" : "hears"} them out to ${say(short ? l.reach_m : l.distance_m, "length", undefined, { sig: 2 }).text}.`;
    return `${dishes.replace(/^./, (c) => c.toUpperCase())} ${l.count > 1 ? "talk" : "talks"} to ${l.says}${short ? `, at ${sayNumber(Math.max(1, (100 * l.carries_bits_s) / l.bits_s), 2)} percent of the speed its people would like` : ""}.`;
  });
}

/** How a ware's store is shaped, as its part and its height for each metre of its radius: high pressure asks for balls,
 * a liquid stands as tall as its tank's foot can bear, loose rock runs out of a silo's (fudge register, BM2-works). */
const KEEPS = {
  pressure: { part: "room-ball", tall: 2.25, solid: 4 / 3 },
  tall: { part: "room-tank", tall: 3.4, solid: 3.4 },
  silo: { part: "room-silo", tall: 4, solid: 4 },
} as const;
/** The most of them on one yard, in two rows with the pipes between, and the room round each as a share of its radius. */
const FARM = { most: 12, gap: 0.55, lane_m: 9 } as const;

/** Two rows of like stores with a pipe rack down the lane between them. */
function storeRows(name: string, n: number, each: Omit<BuiltPart, "key"> & { radius_m: number }, rack: PartsPalette["parts"][number] | undefined): BuildRecipe {
  const r = each.radius_m;
  const cols = Math.ceil(n / 2);
  const step = 2 * r * (1 + FARM.gap / 2) + 1;
  const spots = Array.from({ length: n }, (_, i) => ({ e: ((i >> 1) - (cols - 1) / 2) * step, n: (i % 2 ? 1 : -1) * (r + FARM.lane_m / 2) }));
  const first = spots[0]!;
  const by = (e: number, nn: number, own: number) => ({ on: "store-1", place: "hull" as const, clock_deg: ((Math.atan2(e - first.e, nn - first.n) * 180) / Math.PI + 360) % 360, out_m: Math.hypot(e - first.e, nn - first.n) - r - own });
  const parts: BuiltPart[] = spots.map((p, i) => ({ ...each, key: `store-${i + 1}`, ...(i ? { ...by(p.e, p.n, r), along: 0.5 } : {}) }));
  if (rack && cols > 1) {
    const long = rack.shape.span_m ?? 2 * rack.shape.radius_m;
    const many = Math.max(1, Math.round((cols * step) / long));
    for (let i = 0; i < many; i++) parts.push({ key: `rack-${i + 1}`, part: rack.id, turn_deg: 90, along: rack.shape.length_m / (2 * each.length_m!), ...by((i - (many - 1) / 2) * long, 0, rack.shape.radius_m) });
  }
  return { format: "sse.build/1", name, parts };
}

/** A town (Alex, 26 Dec 2026: "could we use this to build cities?"): past `from` people the base is its middle, with rooms
 * for `hub`, and everyone else lives in blocks of nine buildings on a grid of streets round it, taller toward the middle
 * and taller the more there are (fudge register, BM2-town). */
export const TOWN = { from: 400, hub: 150, tall_m: [14, 150], tall_each: 0.35, gap: 0.8, street_m: 16, blocks: 60 } as const;

/** A block's buildings, set out from its first. */
function blockOf(name: string, items: readonly (Omit<BuiltPart, "key" | "radius_m" | "length_m"> & { radius_m: number; length_m: number; e: number; n: number })[]): BuildRecipe {
  const first = items[0]!;
  return {
    format: "sse.build/1",
    name,
    parts: items.map(({ e, n, ...b }, i): BuiltPart => {
      const [de, dn] = [e - first.e, n - first.n];
      return { ...b, key: `home-${i + 1}`, ...(i ? { on: "home-1", place: "hull" as const, along: b.length_m / (2 * first.length_m), clock_deg: ((Math.atan2(de, dn) * 180) / Math.PI + 360) % 360, out_m: Math.hypot(de, dn) - first.radius_m - b.radius_m } : {}) };
    }),
  };
}

/** Homes for so many people round a base, and the streets between; how many homes there are and how far out they reach. */
function putTown(yard: ReturnType<typeof yardOf>, name: string, people: number, m3_each: number, palette: PartsPalette, style: RoomStyle | null, rnd: () => number): { homes: number; reach: number; streets: BuiltWay[] } {
  const parts = new Map(palette.parts.map((p) => [p.id, p]));
  const [tower, terrace] = [parts.get("block-tower"), parts.get("block-terrace")];
  if (!tower || !terrace) return { homes: 0, reach: yard.reach, streets: [] };
  /** The part of its own block of space a building fills, from its part. */
  const fills = (p: typeof tower) => (p.figures.volume_m3?.v ?? 0) / (4 * p.shape.radius_m ** 2 * p.shape.length_m);
  const tall = Math.min(TOWN.tall_m[1], Math.max(TOWN.tall_m[0], TOWN.tall_each * Math.sqrt(people)));
  const wide = Math.min(16, Math.max(6.5, tall / 7));
  const pitch = 2 * wide * (1 + TOWN.gap / 2);
  const across = 3 * pitch + TOWN.street_m;
  const room = people * m3_each;
  // Every spot of the grid whose block clears the middle, nearest first.
  const far = Math.ceil(Math.sqrt(TOWN.blocks)) + Math.ceil(yard.reach / across);
  const spots: [number, number][] = [];
  for (let i = -far; i <= far; i++) for (let k = -far; k <= far; k++) if (Math.max(Math.abs(i), Math.abs(k)) * across - (3 * pitch) / 2 > yard.reach) spots.push([i * across, k * across]);
  spots.sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || a[0] - b[0] || a[1] - b[1]);
  const typical = 9 * 4 * wide * wide * tall * fills(tower) * 0.8;
  const count = Math.min(TOWN.blocks, Math.max(1, Math.ceil(room / typical)));
  const used = spots.slice(0, count);
  const edge = Math.hypot(...used.at(-1)!) + pitch;
  const near = (x: number) => Math.round(x * 100) / 100;
  // Drawn at the heights their share of the way out gives, then all raised or lowered alike to hold everyone.
  const drawn = used.map((at) => Array.from({ length: 9 }, (_, i) => {
    const out = Math.hypot(...at) / edge;
    const low = rnd() < 0.15 + 0.35 * out;
    return { e: ((i % 3) - 1) * pitch, n: (Math.floor(i / 3) - 1) * pitch, low, tall: tall * (low ? 0.35 : 1.35 - 0.8 * out) * (0.7 + 0.6 * rnd()), paint: Math.floor(rnd() * 5) };
  }));
  const held = drawn.flat().reduce((v, b) => v + 4 * wide * wide * b.tall * fills(b.low ? terrace : tower), 0);
  const up = room / held;
  const paints = style?.paints ?? [];
  used.forEach(([e, n], i) => {
    const recipe = blockOf(`${name} homes`.trim(), drawn[i]!.map((b) => ({ part: b.low ? "block-terrace" : "block-tower", radius_m: near(wide), length_m: near(Math.max(8, b.tall * up)), e: b.e, n: b.n, ...(paints.length ? { paint: paints[b.paint === 4 ? 1 % paints.length : 0]! } : {}) })));
    // It stands where its first building does.
    const [e0, n0] = [e + drawn[i]![0]!.e, n + drawn[i]![0]!.n];
    yard.took({ id: "", name: "", recipe, east_m: e, north_m: n }, (3 * pitch) / Math.SQRT2);
    yard.pieces.push({ id: `homes-${i + 1}`, name: `${name} homes ${i + 1}`.trim(), recipe, east_m: near(e0), north_m: near(n0) });
  });
  const reach = Math.max(...used.map(([e, n]) => Math.hypot(Math.abs(e) + 1.5 * pitch, Math.abs(n) + 1.5 * pitch))) + 6;
  // A street down every gap between blocks, as far as there are blocks beside it, and round the middle.
  const streets: BuiltWay[] = [];
  const has = new Set(used.map(([e, n]) => `${Math.round(e / across)},${Math.round(n / across)}`));
  for (let i = -far; i <= far; i++)
    for (const turn of [false, true]) {
      const beside = Array.from({ length: 2 * far + 1 }, (_, k) => k - far).filter((k) => [i, i + 1].some((x) => has.has(turn ? `${k},${x}` : `${x},${k}`)));
      if (!beside.length) continue;
      const line = (i + 0.5) * across;
      const run = (a: number, b: number) => Math.abs(b - a) > 1 && streets.push({ kind: "track", points: (turn ? [[a, line], [b, line]] : [[line, a], [line, b]]) as [number, number][] });
      const [a, b] = [(beside[0]! - 0.5) * across, (beside.at(-1)! + 0.5) * across];
      // One that would run through the middle stops at its edge.
      if (Math.abs(line) < yard.reach) (run(a, -yard.reach - 4), run(yard.reach + 4, b));
      else run(a, b);
    }
  return { homes: drawn.flat().length, reach, streets };
}

/** How high a dome stands for each metre of its reach (fudge register, BM2-town). */
const DOME_RISE = 0.5;
/** A clear dome that covers so far from the middle, and what stands there. */
function domeOver(name: string, reach: number, over_m: number): BuildRecipe {
  const r = Math.ceil(reach);
  return { format: "sse.build/1", name, parts: [{ key: "dome", part: "works-dome", radius_m: r, length_m: Math.ceil(Math.max(DOME_RISE * r, over_m)) }, { key: "beacon", part: "beacon", on: "dome", place: "front" }] };
}

/** What its works have won, kept as each kind of thing must be, on the works' side of the base. */
function putWares(yard: ReturnType<typeof yardOf>, name: string, s: BaseSums, palette: PartsPalette, style: RoomStyle | null, was: ReadonlyMap<string, SetPiece>): void {
  const parts = new Map(palette.parts.map((p) => [p.id, p]));
  const near = (x: number) => Math.round(x * 100) / 100;
  s.stores.forEach((w, k) => {
    const how = w.keep && KEEPS[w.keep];
    if (!how || !parts.has(how.part)) return;
    const r = Math.max(TANK.least_m, Math.cbrt(w.each_m3 / (how.solid * Math.PI)));
    const paint = style?.paints?.[k % Math.max(1, style.paints.length)];
    for (let i = 0, left = w.count; left > 0; i++, left -= FARM.most) {
      const id = `ware-${w.id}-${i + 1}`;
      const recipe = storeRows(`${name} ${w.id} store`.trim(), Math.min(left, FARM.most), { part: how.part, radius_m: near(r), length_m: near(how.tall * r), ...(paint ? { paint } : {}), ...(style && w.keep === "tall" ? { style: style.id } : {}) }, w.keep === "silo" ? undefined : parts.get("works-rack"));
      const reach = groundReach(recipe, palette) + 1;
      const old = was.get(id);
      if (old && yard.clear(old.east_m, old.north_m, reach)) {
        yard.took({ ...old, recipe }, reach);
        yard.pieces.push({ ...old, recipe });
        continue;
      }
      const p = yard.stand({ id, name: `${name} ${w.id} store ${i + 1}`.trim(), recipe }, reach, 0, (yard.main?.a ?? 0) + WORKS_SIDE);
      yard.links.push({ from: nearestDoor(yard.doors, p) ?? yard.hall, to: [p.east_m, p.north_m], kind: "road" });
    }
  });
}
/** Its mine: the pit out past the works and the tip by it, as big as the kernel says, with a haul road from each. Both are given
 * room to grow with the base (mine-growth.ts): only the road's last stretch crosses it. */
function putMine(yard: ReturnType<typeof yardOf>, name: string, s: BaseSums): SetDig[] {
  if (!s.pit_m3) return [];
  const out: SetDig[] = [];
  const toward = (yard.main?.a ?? 0) + WORKS_SIDE;
  const put = (id: SetDig["id"], digs: Dig[], way: number, from: [number, number]): [number, number] => {
    const r = digReach(digs);
    const room = MINE_ROOM * r;
    const at = yard.spot(room, yard.reach + room + MINE_OFF_M, way);
    yard.took({ id, name: "", recipe: { format: "sse.build/1", name: "", parts: [] }, ...at }, room);
    out.push({ id, name: `${name} ${id === "pit" ? "mine pit" : "spoil tip"}`.trim(), ...at, digs });
    // The road stops at its edge, on the side it is come to from.
    const d = Math.hypot(at.east_m - from[0], at.north_m - from[1]) || 1;
    const off = (m: number): [number, number] => [at.east_m + ((from[0] - at.east_m) / d) * m, at.north_m + ((from[1] - at.north_m) / d) * m];
    const edge = off(room + WAY_STOPS_M);
    yard.links.push({ from, to: edge, kind: "road" });
    yard.spurs.push({ kind: "road", points: [edge, off(r + WAY_STOPS_M)] });
    return edge;
  };
  const lip = put("pit", pitOf(s.pit_m3), toward, yard.hall);
  if (s.spoil_m3) put("tip", [tipOf(s.spoil_m3)], toward + 0.9, lip);
  return out;
}
/** How far past the base's own ground its mine is dug at the least, m (fudge register, BM3-digs). */
const MINE_OFF_M = 40;
/** Which way from its front door a base's works lie, radians: to the side, out of the way of the pads. */
const WORKS_SIDE = 1.9;

/** Nothing new stands on ground a base has dug or heaped, and no new way crosses it. A metre inside its edge, so that what stands at it stays. */
function offMine(yard: ReturnType<typeof yardOf>, digs: readonly SetDig[] = []): void {
  for (const d of digs) yard.took({ id: d.id, name: d.name, recipe: { format: "sse.build/1", name: "", parts: [] }, east_m: d.east_m, north_m: d.north_m }, digReach(d.digs) - 1);
}

/** What the kernel sizes: its power and its tanks. */
export const isSized = (id: string) => /^(solar|reactor|tanks-\d+|fuel-\d+|ware-.+|dishes-.+)$/.test(id);
/** The same set with its power and its tanks sized afresh, for a plan changed by hand: what stood where it was stays there. */
export function withPower(set: Pick<MadeBase, "plan" | "pieces" | "style" | "digs">, s: BaseSums, palette: PartsPalette, latitude_deg = 0): { plan: BasePlan; pieces: SetPiece[] } {
  const was = new Map(set.pieces.filter((p) => isSized(p.id)).map((p) => [p.id, p]));
  const [base, ...rest] = set.pieces.filter((p) => !was.has(p.id));
  if (!base || !set.plan.rooms.length) return { plan: set.plan, pieces: [...set.pieces] };
  const yard = yardOf(set.plan, rest, palette, rng32(1));
  offMine(yard, set.digs);
  putPower(yard, "", s, palette, set.style, latitude_deg, was);
  putStores(yard, "", s, palette, set.style, was);
  putDishes(yard, "", s, palette, was);
  // Ways to what is no longer there go with it.
  const now = new Map(rest.map((p) => [p.id, p]));
  const gone = [...was.values()].filter((p) => now.get(p.id)?.east_m !== p.east_m || now.get(p.id)?.north_m !== p.north_m);
  const ends = (w: BuiltWay, p: SetPiece) => Math.hypot(w.points.at(-1)![0] - p.east_m, w.points.at(-1)![1] - p.north_m) < 8;
  const ways = [...set.plan.ways.filter((w) => !gone.some((p) => ends(w, p))), ...routeWays(yard.links, yard.blocked)];
  const plan = { ...set.plan, ways };
  return { plan, pieces: [{ ...base, recipe: { ...buildOfPlan(plan, palette), ...grownBy(base.recipe) } }, ...rest] };
}

/** What a base's build carries that says how it grows, to be kept whenever it is built again from a changed plan. */
export const grownBy = (r: BuildRecipe): Pick<BuildRecipe, "mined_m" | "fleet"> => ({ ...(r.mined_m ? { mined_m: r.mined_m } : {}), ...(r.fleet ? { fleet: r.fleet } : {}) });

/** Another thing stood by a base, clear of everything there. */
export function withPiece(set: Pick<MadeBase, "plan" | "pieces" | "digs">, design: string, recipe: BuildRecipe, palette: PartsPalette): SetPiece[] {
  const [base, ...rest] = set.pieces;
  const yard = yardOf(set.plan, rest, palette, rng32(1));
  offMine(yard, set.digs);
  const taken = new Set(rest.map((p) => p.id));
  let n = 1;
  while (taken.has(`${design}-${n}`)) n++;
  yard.stand({ id: `${design}-${n}`, design, name: n > 1 ? `${recipe.name.toLowerCase()} ${n}` : recipe.name.toLowerCase(), recipe }, groundReach(recipe, palette), 0, (yard.main?.a ?? 0) + 0.9);
  return [base!, ...rest];
}

/** Lay a base out: the whole set of it. `sums` is the kernel's first ask for this many people here; `again` asks it
 * again with the walls and what draws power drawn. `latitude_deg` is only for which way the panels look. */
export async function makeBase(asked: BaseOrder, rules: BaseDesignRules, palette: PartsPalette, sums: BaseSums, again: (drawn: Drawn) => Promise<BaseSums>, designs: ReadonlyMap<string, BuildRecipe> = new Map(), latitude_deg = 0): Promise<MadeBase> {
  if (!(asked.people > 0)) return emptyField(asked, palette, designs);
  // Under a dome the air is everywhere, so its rooms need no passages between them and no soil over them.
  const o: BaseOrder = asked.dome ? { ...asked, walkable: true } : asked;
  const hub = o.people > TOWN.from ? TOWN.hub : Math.max(1, Math.round(o.people));
  const parts = new Map(palette.parts.map((p) => [p.id, p]));
  const purpose = rules.purposes.find((p) => p.id === o.purpose) ?? rules.purposes[0];
  const style = styleFor(palette.room_styles ?? [], o, sums, purpose);
  const sealed = !o.walkable;
  const volumeOf = (id: string) => parts.get(id)?.figures.volume_m3?.v ?? 0;
  const list = programme(rules, purpose, hub, sealed, (sums.volume_m3 * hub) / Math.max(1, sums.population), volumeOf);
  const laid = layOut(list, o, sums, style, palette);
  const rnd = rng32(o.seed ^ 0x9e37);
  const cover = asked.dome ? 0 : (sums.cover_m ?? 0);
  const paints = style?.paints ?? [];
  const cell = parts.get(laid[0]!.part)!.shape.cell_m ?? 3.6;
  const plan: BasePlan = {
    name: o.name,
    cell_m: cell,
    crew: Math.max(1, Math.round(o.people)),
    rooms: laid.map(({ id, passage, ...r }) => {
      const odd = rnd() < 0.12 ? 1 + Math.floor(rnd() * 2) : 0;
      const paint = paints[(passage ? 0 : MARKED.has(id) ? 1 : WORKING.has(id) ? 2 : odd) % Math.max(1, paints.length)];
      return { ...r, ...(paint ? { paint } : {}), ...(style ? { style: style.id } : {}), ...(cover > 0 && !OPEN_ROOMS.has(id) ? { cover_m: Math.round(cover * 10) / 10 } : {}) };
    }),
    rest: [],
    ways: [],
  };
  // Lamps over the ways in.
  for (const r of laid) {
    const op = parts.get(r.part)!.shape.opening;
    if (op === "door" || op === "gate" || r.opening === "door") plan.rest.push({ key: `${r.key}-lamp`, part: "floodlight", on: r.key, place: "hull", clock_deg: [180, 270, 0, 90][quarter(r.turn)]!, along: 0.92, ...(op === "door" && r.part === "room-airlock" ? { out_m: cell } : {}) });
  }
  plan.rest.push({ key: "beacon", part: "beacon", on: laid[0]!.key, place: "front" });
  const { shell_m2, volume_m3 } = shellOf(plan, palette);

  // What stands apart, each on its own side, clear of the base and of each other.
  const pieces: SetPiece[] = [];
  const yard = yardOf(plan, pieces, palette, rnd);
  const { doors, main, hall, links, stand } = yard;
  const town = o.people > TOWN.from ? putTown(yard, o.name, o.people - hub, sums.volume_m3 / Math.max(1, sums.population), palette, style, rnd) : null;
  if (town) yard.reach = town.reach;
  if (asked.dome && parts.has("works-dome")) {
    yard.reach = Math.max(yard.reach + 8, asked.dome_m ?? 0);
    const over = Math.max(...pieces.flatMap((p) => p.recipe.parts.map((b) => b.length_m ?? 0)), 10) * 1.35 + 6;
    pieces.push({ id: "dome", name: `${o.name} dome`, recipe: domeOver(`${o.name} dome`, yard.reach, over), east_m: 0, north_m: 0 });
  }
  yard.took({ id: "", name: "", recipe: { format: "sse.build/1", name: "", parts: [] }, east_m: 0, north_m: 0 }, yard.reach);
  const reach = yard.reach;
  const ahead = main?.a ?? 0;
  const pads = Math.max(o.pads ?? 0, purpose?.pads ?? 0, o.people >= 6 ? 1 : 0, town ? Math.min(6, 1 + Math.ceil(o.people / 4000)) : 0);
  const pad = designs.get("landing-pad");
  // Dust thrown up by a landing flies far where no air stops it.
  const apart_m = (sums.outside_pa ?? 1e5) < 1000 ? 130 : 70;
  const marks = (b: BuildRecipe["parts"][number]) => parts.get(b.part)?.shape.look === "marking";
  for (let i = 0; pad && i < pads; i++) {
    const numbered = pads > 1 ? { ...pad, parts: pad.parts.map((b) => (marks(b) ? { ...b, number: i + 1 } : b)) } : pad;
    const p = stand({ id: `pad-${i + 1}`, design: "landing-pad", name: pads > 1 ? `${o.name} pad ${i + 1}` : `${o.name} landing pad`, recipe: numbered }, 14, reach + apart_m, ahead);
    links.push({ from: hall, to: [p.east_m, p.north_m], kind: pads > 1 || o.people > 40 ? "road" : "track" });
  }
  if (o.launch) {
    // As far off as a landing, and past its own tower's height, on the side of the landing pads.
    const big = o.people > LAUNCH.big_from;
    const set = launchPad({ look: big ? "modern" : "frontier", rocket: big ? LAUNCH.big : LAUNCH.small, name: `${o.name} launch pad` });
    const p = stand({ id: "launch", name: `${o.name} launch pad`, recipe: set.build }, set.radius_m, reach + Math.max(apart_m, set.clear_m), ahead + 0.6);
    links.push({ from: hall, to: [p.east_m, p.north_m], kind: "road" });
  }
  for (const k of purpose?.kit ?? []) {
    const d = designs.get(k);
    if (!d) continue;
    const p = stand({ id: k, design: k, name: `${o.name} ${d.name.toLowerCase()}`, recipe: d }, Math.max(10, groundReach(d, palette)), 0, ahead - 1.9);
    links.push({ from: hall, to: [p.east_m, p.north_m], kind: "track" });
  }
  // Its works, side by side on the side away from the pads; what burns or vents stands off from the rest.
  const works = (purpose?.works ?? []).flatMap((w) => (parts.has(w.part) ? Array.from({ length: Math.min(w.most, Math.max(1, Math.round(o.people / w.people_each))) }, (_, i) => ({ ...w, i })) : []));
  for (const w of works) {
    const called = parts.get(w.part)!.name;
    const recipe: BuildRecipe = { format: "sse.build/1", name: called, parts: [{ key: "works", part: w.part, ...(paints.length ? { paint: paints[w.i % paints.length]! } : {}) }] };
    const p = stand({ id: `${w.part}-${w.i + 1}`, name: `${o.name} ${called}${w.i ? ` ${w.i + 1}` : ""}`, recipe }, groundReach(recipe, palette), w.apart_m ? reach + w.apart_m : 0, ahead + WORKS_SIDE + (w.apart_m ? 0.7 : 0));
    links.push({ from: hall, to: [p.east_m, p.north_m], kind: w.apart_m ? "path" : "road" });
  }
  const watch = purpose?.kit?.includes("watch") ? 4 : o.people >= 10 ? 2 : 1;
  for (let i = 0; i < watch; i++) stand({ id: `light-${i + 1}`, design: "light-tower", name: `${o.name} light ${i + 1}`, recipe: tower("Light tower") }, 2, 0, ahead + 0.5 + (2 * Math.PI * i) / watch);
  putAerials(yard, o.name, o.people, purpose?.aerials ?? rules.radio?.aerials ?? [], palette, style);
  // Its power last, once everything that draws on it is there.
  const s = await again({ shell_m2, loads: loadsOf(plan, pieces), ships_fuelled: shipsFuelled(purpose, pads), wares: waresOf(rules, purpose, true, o.mine), links: linksOf(rules, purpose) });
  const digs = o.mine === false ? [] : putMine(yard, o.name, s);
  putPower(yard, o.name, s, palette, style, latitude_deg);
  putStores(yard, o.name, s, palette, style);
  putDishes(yard, o.name, s, palette);
  // A path between every way in that a person uses and the nearest other, so the base is walked round.
  if (o.walkable) for (const d of doors) if (!d.gate && d !== main) links.push({ from: [d.x, d.y], to: hall, kind: "path" });
  for (const g of yard.gates.slice(1)) links.push({ from: [g.x, g.y], to: hall, kind: "track" });
  plan.ways = [...(town?.streets ?? []), ...routeWays(links, yard.blocked), ...yard.spurs];

  // Its rooms say how many live there, so more vehicles come when more are added.
  const fleet = fleetFor(o, rules, purpose, style, s, plan, palette);
  const counted = rules.rooms.map((r) => ({ id: r.id, name: r.name, count: laid.filter((x) => x.id === r.id).length })).filter((r) => r.count);
  const beds = (town ? Math.round(o.people) - hub : 0) + laid.filter((r) => r.id === "quarters").length * (rules.rooms.find((r) => r.id === "quarters")?.people_each ?? 0);
  return {
    pieces: [{ id: "base", name: o.name, recipe: { ...buildOfPlan(plan, palette), ...(fleet ? { fleet } : {}) }, east_m: 0, north_m: 0 }, ...pieces],
    ...(digs.length ? { digs } : {}),
    plan,
    style,
    rooms: counted,
    beds,
    volume_m3,
    shell_m2,
    why: [...(town ? [`Its middle has rooms for ${sayNumber(hub)}; the rest live in ${sayNumber(town.homes)} buildings on the streets round it.`] : []), ...(asked.dome ? ["A clear dome holds the air in over all of it, so people walk about outdoors; the pads, the fuel and the reactor stand outside."] : []), ...(digs.length ? [`Its people have dug ${rock(s.pit_m3!)} of rock out of a pit ${say(2 * digReach(digs[0]!.digs), "length", undefined, { sig: 2 }).text} across${s.spoil_m3 ? ", and most of it is heaped on the tip beside it" : ""}.`] : []), ...whyWords(o, s, style)],
  };
}

/** Nobody lives there: a marked pad, its light and its beacon. */
function emptyField(o: BaseOrder, palette: PartsPalette, designs: ReadonlyMap<string, BuildRecipe>): MadeBase {
  const pad = designs.get("landing-pad") ?? { format: "sse.build/1" as const, name: "Landing pad", parts: [{ key: "pad", part: "pad-tile" }] };
  const plan: BasePlan = { name: o.name, cell_m: palette.parts.find((p) => p.id === "room-cell")?.shape.cell_m ?? 1, rooms: [], rest: [], ways: [] };
  return {
    pieces: [{ id: "base", name: `${o.name} landing pad`, recipe: pad, east_m: 0, north_m: 0 }, { id: "light-1", name: `${o.name} light`, recipe: tower("Light tower"), east_m: 24, north_m: 9 }],
    plan,
    style: null,
    rooms: [],
    beds: 0,
    volume_m3: 0,
    shell_m2: 0,
    why: ["Nobody lives here: a marked patch of ground, a light and a beacon."],
  };
}

function nearestDoor(doors: readonly { x: number; y: number }[], p: SetPiece): [number, number] | null {
  const d = [...doors].sort((a, b) => Math.hypot(a.x - p.east_m, a.y - p.north_m) - Math.hypot(b.x - p.east_m, b.y - p.north_m))[0];
  return d ? [d.x, d.y] : null;
}

/** What it runs on and why, in a sentence or two. */
export function powerWords(s: BaseSums): string[] {
  const panels = `about ${sayNumber(s.panels_m2 ?? 0, 2)} m² of panels`;
  const kind = s.reactor === "fusion" ? "a fusion reactor" : "a reactor";
  const away = s.standoff_m ? `, set ${say(s.standoff_m, "length").text} away so its rays are harmless.` : ".";
  if (s.source === "solar") return [s.panels_m2 ? `It runs on sunlight: ${panels}, with a store for the night.` : "It is asked to run on sunlight, and none reaches it."];
  if (s.source === "both") return [`Sunlight gives half its power by day, from ${panels}. ${kind.replace(/^./, (x) => x.toUpperCase())} gives the rest, and all of it at night${away}`];
  const because = { dark: "No sunlight reaches it, so it runs on ", faint: "Sunlight here is too weak, so it runs on ", long_night: "The night is too long to store power for, so it runs on " }[s.source_why as string] ?? "It runs on ";
  return [because + kind + away];
}

const rock = (m3: number) => (m3 >= 1e6 ? `${sayNumber(m3 / 1e6, 2)} million m³` : `${sayNumber(m3, 2)} m³`);
const tonnes = (kg: number) => `${sayNumber(kg / 1000, 2)} t`;
/** What it keeps in store, where that comes from and how it is shared out. */
export function storeWords(s: Pick<BaseSums, "stores">, held: "round" | "racks" = "round"): string[] {
  const out: string[] = [];
  const named = (from: string) => s.stores.filter((x) => x.from === from && x.id !== "fuel" && !x.indoors);
  const list = (xs: readonly { id: string }[]) => xs.map((x) => x.id).join(", ").replace(/, ([^,]*)$/, " and $1").replace(/^./, (c) => c.toUpperCase());
  const [kept, made, there] = [named("kept"), named("made"), named("outside")];
  const are = (xs: readonly unknown[]) => (xs.length > 1 ? "are" : "is");
  if (kept.length) out.push(`${list(kept)} cannot be had here, so it keeps ${sayNumber(kept[0]!.days!)} days of ${kept.length > 1 ? "each" : "it"}.`);
  if (made.length) out.push(`${list(made)} ${are(made)} made from what the world has, with ${sayNumber(made[0]!.days!)} days kept.`);
  if (there.length) out.push(`${list(there)} ${are(there)} there for the taking outside, so little is kept.`);
  for (const x of s.stores) if (x.indoors) out.push(`Its store rooms hold ${sayNumber(x.days!)} days of ${x.id}.`);
  const tanks = s.stores.filter((x) => !x.indoors && !x.keep);
  if (tanks.length && held === "round") out.push(`Its tanks stand in ${sayNumber(tanks[0]!.count)} places round it, and any one can be lost with enough left in the rest.`);
  const fuel = s.stores.find((x) => x.id === "fuel");
  if (fuel) out.push(`It keeps ${tonnes(fuel.mass_kg)} of fuel for ships.`);
  const kinds = { pressure: "pressure spheres", tall: "tall tanks", silo: "silos" };
  for (const x of s.stores) if (x.keep) out.push(`Its works keep ${sayNumber(x.days!)} days of ${x.id}, ${tonnes(x.mass_kg)}, in ${sayNumber(x.count)} ${kinds[x.keep]}.`);
  return out;
}

/** Why it is built so, a sentence for each thing the world asked of it. */
export function whyWords(o: BaseOrder, s: BaseSums, style: RoomStyle | null): string[] {
  const out: string[] = [];
  if (s.push === "out" && s.round) out.push(`Round walls about ${sayNumber(s.wall_m! * 1000)} mm thick hold its air in against the thin air outside.`);
  else if (s.push === "in" && s.round) out.push(`The air outside presses harder than its people can bear, so its walls are thick and round.`);
  else if (s.push === "even") out.push(`The air outside presses as hard as the air inside, so its walls only keep the weather out.`);
  if (s.dug_in) out.push(`Radiation outside is too strong for a heap of soil alone, so it is dug in as well as covered.`);
  else if ((s.cover_m ?? 0) > 0) out.push(`${sayNumber(s.cover_m!)} m of soil over the rooms keeps radiation down to what its people can live with.`);
  if (o.walkable && !o.dome) out.push(`People can walk about outside, so some buildings stand on their own.`);
  else if (!o.walkable) out.push(`Nobody can step outside without a suit, so every room is joined and there is more than one airlock.`);
  out.push(...powerWords(s));
  out.push(...storeWords(s));
  out.push(...linkWords(s));
  if (s.braced) out.push(`Gusts push hard on anything that stands up, so it keeps low.`);
  if (style) out.push(`${style.name}: ${style.about.charAt(0).toLowerCase()}${style.about.slice(1)}.`);
  return out;
}
