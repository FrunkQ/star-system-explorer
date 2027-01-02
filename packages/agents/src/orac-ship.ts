// Orac's target for whole ships (OS1; Alex, 28 Dec 2026: "make sure orac can so they can just ask an llm to use it to
// design a ship"). He writes a short document: a job for the ship broker, or a design to start from, and the parts to
// add or change. Everything else is what the Shipyard itself does: the broker (renderer ship-broker.ts) sizes tanks and
// engines from the kernel's planner and `ship_sums`, `placeBuild` clips the parts, the kernel sums the build in every
// state, and Accept keeps it through the one logged door (`keep_design`), so it opens, changes and flies like any other
// design. Orac never states a mass, a push or a spin gravity: those come back to him as figures.
import { SHIP_DESIGN_FORMAT, comfortWords, constant, designIdOf, flownBy, gapWords, navFromScene, packShipDesigns, readPartsFile, sayNumber, seenFromPresent, type Part, type PartsFile, type PartsPalette, type ShipDesign, type ShipState, type ShipSums, type SystemScene, type ViewSession, type Workspace } from "../../ui-contract/src/index.ts";
import { withSizes, addCrewWheel, brokerDoors, brokerDrives, buildSize, crewWheelOf, drawUp, everyPart, legsFor, movingHits, PARTS_YEAR, placeBuild, readFuelRecipes, setCrewWheel, spinCrewWheel, stance, standOnLegs, withFloors, type BrokerCourse, type BrokerJob, type BuildRecipe, type BuiltPart, type PlacedPart, type WheelSettings } from "../../renderer/src/index.ts";
import type { Entry, LiveLookup, OracTarget } from "./orac.ts";

/** What Orac writes for one part: a built part's own fields, and how many copies go round. */
type AskedPart = BuiltPart & { copies?: number };

/** The job he hands the broker. */
interface AskedTrip {
  from?: string;
  to?: string;
  back?: boolean;
  delta_v_km_s?: number;
  crew?: number;
  cargo_t?: number;
  what?: string;
  loaded?: BrokerJob["loaded"];
  refuel?: boolean;
  pace?: BrokerJob["pace"];
  /** The engine to use, by part id; else the broker takes the year's fastest exhaust, however large. */
  engine?: string;
}

/** A ready-made crew wheel to clip on, or (by `key`) one the ship has to change. */
interface AskedWheel extends Partial<WheelSettings> {
  key?: string;
  on?: string;
  place?: BuiltPart["place"];
  along?: number;
  clock_deg?: number;
  /** The weight at the floor, in Earth's; 0 holds it still. */
  felt_g?: number;
}

/** Legs to stand on: where she lands, which sets how many. Their spread and length are the ship's own. */
export interface AskedLegs {
  world?: string;
  gravity_g?: number;
  on?: string;
}

export interface ShipDoc {
  name?: string;
  about?: string;
  class?: string;
  year?: number;
  trip?: AskedTrip;
  design?: string;
  replace?: boolean;
  remove?: string[];
  parts?: AskedPart[];
  wheel?: AskedWheel;
  legs?: AskedLegs;
  fuels?: string[];
  crew?: number;
  /** Hours or days aboard, not months: a cabin smaller than the crew rule asks for is said, not sent back. */
  short_stay?: boolean;
  cargo_t?: number;
  shield_g_cm2?: number;
  fittings?: Record<string, number>;
  states?: ShipState[];
  must?: { delta_v_km_s?: number; push_g?: number };
}

/** A checked ship: the design to keep, what it does in words, and the design it takes the place of. */
export interface ShipDraft {
  design: ShipDesign;
  lines: string[];
  warns: string[];
  was: ShipDesign | null;
}

const PLACES = ["front", "behind", "hull", "bay", "port"];
/** The fields of a built part Orac may set. Not `drive` or `mass_in`: a stated push, or a mass left out of the sum,
 * would be a figure of his own. */
const NUMBERS = ["length_m", "radius_m", "lean_m", "lean_nose_m", "along", "clock_deg", "out_m", "tip_m", "turn_deg", "ring_m", "sink_m", "copies"] as const;
const WORDS = ["key", "part", "on", "place", "point", "fuel", "paint", "sym"] as const;
const FLAGS = ["flip", "across", "unlit"] as const;
/** The broker's own parts in a trip: the physics sizes them, so Orac may only paint them. */
const SIZED = /^(tank|engine)\d+$/;

/** The pull at the surface of one Earth mass and radius: GM over R squared. */
const EARTH_M_S2 = (constant("G") * constant("M_earth")) / constant("R_earth_mean") ** 2;
const factOf = (s: SystemScene["subjects"][number], field: string) => {
  const v = s.facts?.find((f) => f.field === field)?.value;
  return num(v) ? v : undefined;
};

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const n1 = (x: number) => sayNumber(x, 0, { decimals: Math.abs(x) >= 100 || Number.isInteger(x) ? 0 : 1 });
const tonnes = (x: number) => `${n1(x)} t`;

/** Can go on a ship: not a room of a base, a landing marking or a walker's lamp. */
const forShips = (p: Part) => !p.carried && p.shape.look !== "room" && p.shape.look !== "marking";

/** The parts pack as a reader gives it (`readPartsFile` in a page). */
type PartsReader = () => Promise<Pick<PartsFile, "palette" | "designs"> | null>;

/** The parts the campaign has, as the Shipyard offers them. */
async function paletteOf(session: ViewSession, read: PartsReader): Promise<PartsPalette | null> {
  const file = await read();
  return file ? everyPart(file.palette, session.stack().base) : null;
}

// ---------------------------------------------------------------- what he can look up

const figureWords = (p: Part) =>
  Object.entries(p.figures)
    .slice(0, 6)
    .map(([k, f]) => `${k} ${Number(f.v.toPrecision(4))}`)
    .join(", ");

/** A part as one line of a lookup's answer. */
export function partLine(p: Part): string {
  const size = `${n1(p.shape.length_m)} m long, ${n1(2 * p.shape.radius_m)} m across`;
  const grows = p.scale.stretch && p.scale.widen ? "any size" : p.scale.stretch ? "stretches" : p.scale.widen ? "widens" : "fixed size";
  return [`part:${p.id} ${p.name} (${p.kind}): ${size}, ${grows}`, figureWords(p), p.year !== undefined ? `flew ${p.year}` : "", p.advance ? `needs the advance ${p.advance}` : ""].filter(Boolean).join("; ");
}

function partFull(p: Part): string {
  const ports = p.points.map((c) => `${c.id} (${c.place}, ${n1(c.size_m)} m)`).join(", ");
  return [`-- ${partLine(p)}`, ports ? `Joins: ${ports}` : "", p.mix ? `Burns: ${p.mix}` : "", p.motion ? `Moves (${p.motion.kind}); poses: ${Object.keys(p.motion.poses).join(", ")}` : ""].filter(Boolean).join("\n");
}

function designFull(d: ShipDesign, from: string): string {
  const build = "build" in d.made ? (d.made.build as BuildRecipe) : null;
  const head = `-- design:${d.id} ${d.name ?? d.id} (${from})${d.about ? `: ${d.about}` : ""}`;
  if (!build) return `${head}\nIt has no parts of its own, so it cannot be started from.`;
  const { parts, format: _, looks: __, plan: ___, ...rest } = build;
  return [head, JSON.stringify(rest), "parts:", ...parts.map((b) => JSON.stringify(b)), ...(d.states?.length ? [`states: ${JSON.stringify(d.states)}`] : [])].join("\n");
}

/** Every design with parts that can be started from, the campaign's own first. */
async function startable(session: ViewSession, read: PartsReader): Promise<{ design: ShipDesign; from: string; own: boolean }[]> {
  const kept = await session.designs();
  const own = kept.ok ? kept.designs.map((d) => ({ design: d.design, from: "the campaign's own", own: true })) : [];
  const packs = [...packShipDesigns(session.stack().base).map((d) => ({ design: d.design, from: `pack ${d.pack}`, own: false })), ...((await read())?.designs ?? []).filter((d) => d.class === "ship").map((d) => ({ design: d, from: "SSE's own", own: false }))];
  return [...own, ...packs.filter((p) => !own.some((o) => o.design.id === p.design.id))].filter((d) => "build" in d.design.made);
}

const wordsOf = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);

/** Parts and designs, read as he asks: too many to hold (a history pack alone brings over a thousand stages). */
export function shipLookup(session: ViewSession, read: PartsReader = readPartsFile): LiveLookup {
  return {
    async need(key) {
      if (!/^(parts?|designs?)(:|$)/.test(key)) return null;
      if (key === "designs") return (await startable(session, read)).map((d) => `design:${d.design.id} ${d.design.name ?? ""} (${d.from})`).join("\n") || "No designs yet.";
      if (key.startsWith("design:")) {
        const d = (await startable(session, read)).find((x) => x.design.id === key.slice(7));
        return d ? designFull(d.design, d.from) : `No such design: ${key.slice(7)}. Read designs for the list.`;
      }
      const palette = await paletteOf(session, read);
      if (!palette) return "The parts could not be read.";
      const parts = palette.parts.filter(forShips);
      if (key.startsWith("part:")) {
        const p = parts.find((x) => x.id === key.slice(5));
        return p ? partFull(p) : `No such part: ${key.slice(5)}. Search with find.`;
      }
      if (key.startsWith("parts:")) {
        const some = parts.filter((p) => p.kind === key.slice(6));
        if (!some.length) return `No parts of kind ${key.slice(6)}. Read parts for the kinds.`;
        // Generic parts first: they come in any size, and a real part is asked for by name.
        const most = [...some].sort((a, b) => Number(a.year !== undefined) - Number(b.year !== undefined)).slice(0, 60);
        return `-- ${some.length} parts of kind ${key.slice(6)}\n${most.map(partLine).join("\n")}${some.length > most.length ? `\n(${some.length - most.length} more: search with find.)` : ""}`;
      }
      const kinds = new Map<string, Part[]>();
      for (const p of parts) kinds.set(p.kind, [...(kinds.get(p.kind) ?? []), p]);
      return [`-- ${parts.length} parts, by kind (need parts:<kind> for one)`, ...[...kinds].map(([k, ps]) => `parts:${k} ${ps.length}, such as ${ps.slice(0, 3).map((p) => p.name).join(", ")}`), `Crew fittings: ${(palette.fittings ?? []).map((f) => f.id).join(", ")}`].join("\n");
    },
    async find(words) {
      const palette = await paletteOf(session, read);
      const ws = wordsOf(words);
      if (!palette || !ws.length) return null;
      const near = palette.parts
        .filter(forShips)
        .map((p) => ({ p, n: ws.filter((w) => `${p.id} ${p.name} ${p.kind}`.toLowerCase().includes(w)).length }))
        .filter((x) => x.n > 0)
        .sort((a, b) => b.n - a.n || Number(a.p.year !== undefined) - Number(b.p.year !== undefined) || a.p.id.localeCompare(b.p.id))
        .slice(0, 12);
      return near.length ? `Nearest ship parts to "${words}":\n${near.map((x) => partLine(x.p)).join("\n")}` : null;
    },
  };
}

/** Several lookups as one: the first that knows a key answers it, and each adds what it finds near some words. */
export function lookups(...all: readonly LiveLookup[]): LiveLookup {
  return {
    async need(key) {
      for (const l of all) {
        const got = await l.need(key);
        if (got !== null) return got;
      }
      return null;
    },
    async find(words) {
      const got = (await Promise.all(all.map((l) => l.find(words)))).filter((x): x is string => !!x);
      return got.length ? got.join("\n") : null;
    },
  };
}

/** The doors to the parts and designs, in the catalogue's list. */
export function shipEntries(session: ViewSession): Entry[] {
  return [
    { key: "parts", line: "every part a ship can be built from, by kind (need parts, then parts:<kind> or part:<id>, or find in plain words)", full: "Ask for parts again." },
    { key: "designs", line: "every ship design a new one can start from (need designs, then design:<id> for its parts)", full: "Ask for designs again." },
    ...packShipDesigns(session.stack().base).flatMap(({ pack, design: d }) => ("build" in d.made ? [{ key: `design:${d.id}`, line: `${d.name ?? d.id}, a ship from ${pack}`, full: designFull(d, `pack ${pack}`) }] : [])),
  ];
}

// ---------------------------------------------------------------- putting the parts together

const byCarrier = (parts: readonly BuiltPart[]): BuiltPart[] => {
  // What a part is clipped to comes before it, and otherwise the order given; what never finds its carrier goes last.
  const out: BuiltPart[] = [];
  const have = new Set<string>();
  const named = new Set(parts.map((b) => b.key));
  let left = [...parts];
  while (left.length) {
    const ready = left.filter((b) => b.on === undefined || have.has(b.on) || !named.has(b.on));
    if (!ready.length) return [...out, ...left];
    for (const b of ready) (out.push(b), have.add(b.key));
    left = left.filter((b) => !have.has(b.key));
  }
  return out;
};

const endOn = (b: BuiltPart): boolean => (b.place === "front" || b.place === "behind") && !b.ring_m;
const OPPOSITE = { front: "behind", behind: "front" } as const;

/** Clip a new part on. At an end that is taken it goes in between: what was there moves along to the new part's end,
 * so "a wheel behind the crew's room" lengthens the ship instead of landing inside the next part. */
export function clipOn(parts: readonly BuiltPart[], b: BuiltPart): BuiltPart[] {
  const carrier = parts.find((x) => x.key === b.on);
  if (!carrier || !endOn(b)) return [...parts, b];
  let on = carrier.key;
  let place = b.place as "front" | "behind";
  // The end that faces the part this one is itself clipped to.
  if (carrier.on !== undefined && endOn(carrier) && !carrier.flip && carrier.place === OPPOSITE[place]) ((on = carrier.on), (place = OPPOSITE[place]));
  return [...parts.map((x) => (x.on === on && x.place === place && endOn(x) ? { ...x, on: b.key } : x)), { ...b, on, place }];
}

/** Copies round a hull, a ring or a hub's ports, as "Clip on ×n" makes them. */
function copiesOf({ copies, ...b }: AskedPart): BuiltPart[] {
  const n = Math.round(copies ?? 1);
  if (n < 2) return [b];
  return Array.from({ length: n }, (_, i) => ({ ...b, key: i ? `${b.key}-${i + 1}` : b.key, sym: b.sym ?? b.key, ...(b.place === "port" ? {} : { clock_deg: Math.round((((b.clock_deg ?? 0) + (360 * i) / n) % 360) * 100) / 100 }) }));
}

/** A recipe and its states with what the document takes off, changes and adds. */
export function changed(base: BuildRecipe, doc: ShipDoc, palette: PartsPalette, was: readonly ShipState[] = []): { recipe: BuildRecipe; states: ShipState[] } {
  const gone = new Set(doc.remove ?? []);
  for (let grew = true; grew; ) {
    grew = false;
    for (const b of base.parts) if (b.on !== undefined && gone.has(b.on) && !gone.has(b.key)) (gone.add(b.key), (grew = true));
  }
  let parts = base.parts.filter((b) => !gone.has(b.key));
  const asked = byCarrier((doc.parts ?? []).flatMap((p) => (parts.some((b) => b.key === p.key) ? [p] : copiesOf(p)))) as AskedPart[];
  for (const p of asked) {
    const { copies: _, ...own } = p;
    if (parts.some((b) => b.key === own.key)) parts = parts.map((b) => (b.key === own.key ? { ...b, ...own } : b));
    // A part of the broker's named only to change it, on a pass before he has drawn it (or one he never draws: checked last).
    else if (own.part !== undefined) parts = clipOn(parts, own);
  }
  let recipe: BuildRecipe = {
    ...base,
    parts: byCarrier(parts),
    ...(doc.name ? { name: doc.name } : {}),
    ...(doc.fuels?.length ? { fuels: doc.fuels } : {}),
    ...(num(doc.crew) ? { crew: doc.crew } : {}),
    ...(num(doc.cargo_t) ? { cargo_t: doc.cargo_t } : {}),
    ...(num(doc.shield_g_cm2) ? { shield_g_cm2: doc.shield_g_cm2 } : {}),
    ...(doc.fittings ? { fittings: { ...base.fittings, ...doc.fittings } } : {}),
  };
  let states = statesOf(was, doc, recipe);
  if (doc.wheel) {
    const { key, on, place, along, clock_deg, felt_g, ...size } = doc.wheel;
    // The Shipyard's own functions, so a wheel of Orac's is the wheel a press there gives, and reads back as one.
    if (key) {
      ({ build: recipe, states } = setCrewWheel(recipe, states, palette, key, size));
      if (felt_g !== undefined) states = spinCrewWheel(recipe, states, palette, key, null, felt_g > 0 ? { felt_g } : null);
    } else {
      const got = addCrewWheel(recipe, states, palette, on ? { on, place: place ?? "behind", ...(along !== undefined ? { along } : {}), ...(clock_deg !== undefined ? { clock_deg } : {}) } : null, { ...size, ...(felt_g ? { felt_g } : {}) });
      if (got) ({ build: recipe, states } = got);
    }
  }
  return { recipe, states };
}

/** What is wrong with how the document is written, before anything is built. */
function badForm(doc: ShipDoc, palette: PartsPalette, base: BuildRecipe | null): string[] {
  const out: string[] = [];
  if (doc.trip && doc.design) out.push("give trip or design, not both: trip has the broker draw a new ship, design starts from one there is");
  if (!doc.trip && !doc.design && !doc.parts?.length && !doc.wheel) out.push("it needs a trip, a design to start from, or parts");
  if (doc.parts !== undefined && !Array.isArray(doc.parts)) return [...out, "parts must be a list"];
  if (doc.states !== undefined && !Array.isArray(doc.states)) return [...out, "states must be a list"];
  if (doc.remove !== undefined && !Array.isArray(doc.remove)) return [...out, "remove must be a list of keys"];
  for (const k of ["year", "crew", "cargo_t", "shield_g_cm2"] as const) if (doc[k] !== undefined && !(num(doc[k]) && doc[k]! >= 0)) out.push(`${k} must be a number, zero or more`);
  const w = doc.wheel;
  if (w) {
    if (!palette.wheels?.length) out.push("the parts in force have no ready-made crew wheel");
    for (const [k, v] of Object.entries(w)) {
      const kind = { key: "string", on: "string", place: "string", pair: "boolean", floor_m: "number", pods: "number", pod_m: "number", across_m: "number", felt_g: "number", along: "number", clock_deg: "number" }[k];
      if (!kind) out.push(`wheel: ${k} is not one of its settings`);
      else if (typeof v !== kind || (kind === "number" && !num(v))) out.push(`wheel: ${k} cannot be ${JSON.stringify(v)}`);
    }
    if (w.key && !(base && crewWheelOf(base, palette, w.key))) out.push(`wheel: there is no crew wheel ${w.key} to change; leave key out to add one`);
    if (!w.key && !w.on && (doc.trip || base?.parts.length || doc.parts?.length)) out.push("wheel: say what it is on, and its place there (behind the crew's room is usual)");
    if (w.place !== undefined && !PLACES.includes(w.place)) out.push(`wheel: place is one of ${PLACES.join(", ")}`);
  }
  if (doc.legs) {
    if (!palette.legs) out.push("the parts in force have no landing legs that size themselves");
    for (const [k, v] of Object.entries(doc.legs)) {
      const kind = { world: "string", gravity_g: "number", on: "string" }[k];
      if (!kind) out.push(`legs: ${k} is not one of its settings (their number, spread and length follow from the ship)`);
      else if (typeof v !== kind || (kind === "number" && !(num(v) && v > 0))) out.push(`legs: ${k} cannot be ${JSON.stringify(v)}`);
    }
  }
  const seen = new Set<string>();
  for (const [i, p] of (doc.parts ?? []).entries()) {
    if (!p || typeof p !== "object" || typeof p.key !== "string" || !/^[\w.-]{1,40}$/.test(p.key)) {
      out.push(`part ${i + 1} needs a key: letters, digits and hyphens`);
      continue;
    }
    if (seen.has(p.key)) out.push(`the key ${p.key} is used twice`);
    seen.add(p.key);
    const old = base?.parts.find((b) => b.key === p.key);
    for (const [k, v] of Object.entries(p)) {
      if ((NUMBERS as readonly string[]).includes(k) ? !num(v) : (FLAGS as readonly string[]).includes(k) ? typeof v !== "boolean" : (WORDS as readonly string[]).includes(k) ? typeof v !== "string" : k !== "ends") out.push(`${p.key}: ${k} ${[...NUMBERS, ...FLAGS, ...WORDS].includes(k as never) ? `cannot be ${JSON.stringify(v)}` : "is not something a part has here"}`);
    }
    if (doc.trip && SIZED.test(p.key)) {
      const extra = Object.keys(p).filter((k) => !["key", "paint"].includes(k));
      if (extra.length) out.push(`${p.key}: the trip's tanks and engines are sized by the physics, so only paint can be set on them (${extra.join(", ")} cannot)`);
      continue;
    }
    if (p.place !== undefined && !PLACES.includes(p.place)) out.push(`${p.key}: place is one of ${PLACES.join(", ")}`);
    if (p.on !== undefined && p.place === undefined && !old) out.push(`${p.key}: say its place on ${p.on} (${PLACES.join(", ")})`);
    if ((p.copies ?? 1) > 12) out.push(`${p.key}: at most 12 copies round one part`);
    for (const k of ["length_m", "radius_m"] as const) if (num(p[k]) && p[k]! <= 0) out.push(`${p.key}: ${k} must be more than zero`);
    if (p.part === undefined ? !old && !doc.trip : !palette.parts.some((x) => x.id === p.part)) {
      const want = wordsOf(p.part ?? p.key);
      const near = palette.parts.filter((x) => forShips(x) && want.some((w) => `${x.id} ${x.name}`.toLowerCase().includes(w))).slice(0, 5).map((x) => x.id);
      out.push(p.part === undefined ? `${p.key} is new, so it needs a part` : `${p.key}: there is no part ${p.part}${near.length ? `; near it: ${near.join(", ")}` : "; search with find"}`);
    }
  }
  for (const k of doc.remove ?? []) if (base && !base.parts.some((b) => b.key === k)) out.push(`there is no part ${k} to remove`);
  for (const [id, n] of Object.entries(doc.fittings ?? {})) if (!palette.fittings?.some((f) => f.id === id) || !num(n)) out.push(`there is no fitting ${id} by number; the fittings are ${(palette.fittings ?? []).map((f) => f.id).join(", ")}`);
  return out;
}

/** What is wrong with how the parts are clipped. */
function badJoins(r: BuildRecipe, placed: readonly PlacedPart[], notes: readonly string[]): string[] {
  const out = [...notes];
  const roots = r.parts.filter((b) => b.on === undefined);
  if (roots.length > 1) out.push(`${roots.map((b) => b.key).join(", ")} are clipped to nothing: only the first part of a ship is; give the others on and place`);
  const ends = new Map<string, string>();
  for (const b of r.parts) {
    if (b.on === undefined || !endOn(b)) continue;
    const end = `${b.on} ${b.place}`;
    if (ends.has(end)) out.push(`${ends.get(end)} and ${b.key} are both ${b.place === "front" ? "in front of" : "behind"} ${b.on}: clip one to the other, or give both a ring_m to stand side by side`);
    ends.set(end, b.key);
  }
  if (placed.length && !out.length && placed.length < r.parts.length) out.push(`${r.parts.filter((b) => !placed.some((q) => q.key === b.key)).map((b) => b.key).join(", ")} could not be placed`);
  return out;
}

/** The pull where she lands, or what to put right. */
function landingG(chart: SystemScene | null, legs: AskedLegs, to: string | undefined): { m_s2: number } | string {
  if (legs.gravity_g !== undefined) return { m_s2: legs.gravity_g * constant("g0") };
  const want = (legs.world ?? to)?.trim().toLowerCase();
  const worlds = (chart?.subjects ?? []).filter((s) => s.kind !== "star" && factOf(s, "mass_earth") && factOf(s, "radius_earth"));
  const on = worlds.find((s) => s.address.toLowerCase() === want || s.label.toLowerCase() === want);
  if (!on) return `legs: say the world she lands on${want ? `; ${legs.world ?? to} is not on the chart` : ""} (${worlds.slice(0, 40).map((s) => s.label).join(", ") || "none on this chart"}), or its gravity_g`;
  return { m_s2: (factOf(on, "mass_earth")! / factOf(on, "radius_earth")! ** 2) * EARTH_M_S2 };
}

/** The states with what is no longer aboard taken out, and the document's own in place of any with the same id. */
function statesOf(was: readonly ShipState[], doc: ShipDoc, r: BuildRecipe): ShipState[] {
  const aboard = new Set(r.parts.map((b) => b.key));
  const only = <T>(o: Record<string, T> | undefined) => (o ? Object.fromEntries(Object.entries(o).filter(([k]) => aboard.has(k))) : undefined);
  const kept = was.map((s) => {
    const { mounts, poses, sections, ...rest } = s;
    const left = sections?.map((x) => ({ ...x, parts: x.parts.filter((k) => aboard.has(k)) })).filter((x) => x.parts.length);
    return { ...rest, ...(mounts ? { mounts: only(mounts)! } : {}), ...(poses ? { poses: only(poses)! } : {}), ...(left?.length ? { sections: left } : {}) };
  });
  const own = doc.states ?? [];
  return [...kept.filter((s) => !own.some((o) => o.id === s.id)), ...own];
}

// ---------------------------------------------------------------- the check

/** The ship in figures, each the kernel's. */
function sayShip(design: ShipDesign, r: BuildRecipe, placed: readonly PlacedPart[], palette: PartsPalette, sums: ShipSums, courses: readonly BrokerCourse[], placeName: (a: string) => string): string[] {
  const t = sums.totals!;
  const size = buildSize(placed);
  const engines = new Map<string, number>();
  for (const q of placed) if (q.part.kind === "engine") engines.set(q.part.name, (engines.get(q.part.name) ?? 0) + 1);
  const drive = sums.needs.drive;
  const out = [
    `${design.name}: ${placed.length} parts, ${n1(size.length_m)} m long and ${n1(size.across_m)} m across${r.crew ? `, crew of ${r.crew} with ${n1(t.habitat_m3)} m³ to live in` : ""}${r.cargo_t ? `, ${tonnes(r.cargo_t)} of cargo` : ""}.`,
    `${tonnes(t.dry_t)} dry and ${tonnes(t.propellant_t)} of propellant${engines.size ? `, pushed by ${[...engines].map(([name, n]) => `${n} × ${name}`).join(" and ")}` : ", with no engine"}${drive.delta_v_m_s > 0 ? `: ${n1(drive.delta_v_m_s / 1e3)} km/s in all, starting at ${sayNumber(sums.record.accel_g, 2)} g` : ""}.`,
    ...courses.filter((c) => c.days > 0).map((c) => `${placeName(c.from)} to ${placeName(c.to)}: ${n1(c.dv_m_s / 1e3)} km/s, ${n1(c.days)} days.`),
  ];
  const feet = stance(placed);
  if (feet) out.push(`Stands on ${feet.count} legs, ${n1(feet.across_m)} m from pad to pad: she can lean ${sayNumber(feet.tips_deg, 0, { decimals: 0 })}° before she goes over.`);
  const turns = new Set<string>();
  for (const s of sums.states ?? [])
    for (const turn of [...(s.spin ? [s.spin] : []), ...(s.sections ?? [])]) {
      const deck = [...turn.decks].sort((a, b) => b.felt_g - a.felt_g)[0];
      if (deck && turn.rpm !== null) turns.add(`${s.name}: ${sayNumber(deck.felt_g, 2)} g in ${deck.name}, ${n1(deck.radius_m)} m from the middle, at ${n1(turn.rpm)} turns a minute.`);
    }
  return [...out, ...turns];
}

const FORM = [
  '{"name": "<her name>", "about": "<a sentence>", "year": <parts flown by this year; leave out for today>,',
  ' "trip": {"from": "<world>", "to": "<world>", "back": <bool>, "refuel": <true to refuel there>, "crew": <n>, "cargo_t": <t>, "what": "<cargo in a word>", "loaded": "out"|"back"|"both", "pace": "cheap"|"fast", "engine": "<part id, to choose it yourself>"}',
  '   or {"delta_v_km_s": <push she must have>, "crew": <n>, ...} where the GM gives a push, or a world that is not on the chart,',
  ' or "design": "<id, without design:>", with "replace": true only when the GM asks to change one of the campaign\'s own designs rather than make another,',
  ' "remove": ["<key>"], "parts": [{"key": "<new or existing>", "part": "<id, without part:>", "on": "<key>", "place": "front"|"behind"|"hull"|"port"|"bay", ...}],',
  ' "wheel": {"on": "<key>", "place": "front"|"behind", "felt_g": <weight at its floor, in Earth\'s>, "floor_m": <axis to floor>, "pods": 2|3|4|6|12, "pod_m": <each room\'s length>, "across_m": <2 to 10>, "pair": <two turning opposite ways>}, or with "key" to change one she has,',
  ' "legs": {"world": "<where she lands>", "on": "<key>"},',
  ' "short_stay": <true for hours or days aboard>, "crew": <n>, "cargo_t": <t>, "shield_g_cm2": <n>, "fittings": {"<id>": <n>},',
  ' "states": [{"id": "<lower-case>", "name": "<words>", "poses": {"<key>": "<pose>"}, "sections": [{"parts": ["<key>"], "spin": {"felt_g": <g at the floor>} or {"rpm": <n>}}]}],',
  ' "must": {"delta_v_km_s": <n>, "push_g": <n>}}',
  "Use trip for a new ship: the broker draws the crew's room (key crew), a docking port (port), a spine (spine) with cargo pods, tanks (tank1, tank2...) and engines (engine1...), and sizes tanks and engines by the physics to carry everything you add, so never add or size those yourself. Then add what she still needs: radiators, solar panels, a dish, shielding. Read guide:ships before you add parts, and parts (need parts) before you name one.",
  "legs stand her on her tail: SSE sets how many, how long and how far out from her weight, engine and height, so never draw a tail-lander's legs as parts. world is where she lands, a planet or moon on the chart; gravity_g only for a world that is not on it. on is what carries them, her last tank if left out.",
  "A part with a key the ship already has changes that part: give only what changes. A new part at an end that is taken goes in between. wheel clips on the ready-made spinning crew wheel, already turning: use it for any wheel or ring of crew rooms, and leave out what the GM did not ask about. \"copies\": n puts n of it evenly round. On a hull, along is 0 (stern) to 1 (nose) and clock_deg is 0 up, 90 to the side; length_m and radius_m only where the part comes in any size.",
  "Never state a mass, a push or a gravity: SSE works them out and tells you. If it says she falls short, change the ship, not the number the GM asked for.",
].join("\n");

export function shipTarget(session: ViewSession, ws: Workspace, o: { chart: () => SystemScene | null; opened?: (id: string) => void; parts?: PartsReader }): OracTarget<ShipDraft> {
  const read = o.parts ?? readPartsFile;
  return {
    kind: "ship",
    what: "A whole ship, or a change to one: kept as a design the Shipyard opens, the GM can change part by part, and a craft can be built to. Real parts, every figure worked out by SSE.",
    form: FORM,
    async check(raw, made) {
      const doc = raw as ShipDoc;
      const palette = await paletteOf(session, read);
      if (!palette) return { problems: ["the parts could not be read, so no ship can be drawn"] };
      const all = await startable(session, read);
      const id = doc.design?.replace(/^design:/, "");
      const start = id ? all.find((d) => d.design.id === id) : undefined;
      if (id && !start) return { problems: [`there is no design ${id} with parts to start from; the designs are ${all.map((d) => d.design.id).join(", ") || "none yet"}`] };
      if (doc.replace && !start?.own) return { problems: ["replace is only for one of the campaign's own designs: leave it out and a new design is kept"] };
      const base = start && "build" in start.design.made ? (start.design.made.build as BuildRecipe) : null;
      const form = badForm(doc, palette, base);
      if (form.length) return { problems: form };

      const year = doc.year ?? start?.design.year ?? PARTS_YEAR;
      const name = doc.name?.trim() || (doc.replace && start?.design.name) || made.title?.trim() || "New ship";
      const asked = { ...doc, name };
      const nav = navFromScene(o.chart() ?? ({ subjects: [] } as unknown as SystemScene), [], seenFromPresent(ws));
      const placeName = (a: string) => nav.bodies.find((b) => b.address === a)?.label ?? a;
      let recipe: BuildRecipe;
      let states: ShipState[] = [];
      let courses: BrokerCourse[] = [];
      const warns: string[] = [];
      // Her legs' number follows from her weight, and her weight from them: drawn with the fewest, weighed, drawn again.
      const g = doc.legs ? landingG(o.chart(), doc.legs, doc.trip?.to) : null;
      if (typeof g === "string") return { problems: [g] };
      let legs = palette.legs?.counts[0] ?? 0;
      const dressed = (r: BuildRecipe, was?: readonly ShipState[]) => {
        const got = changed(r, asked, palette, was);
        return doc.legs ? { ...got, recipe: standOnLegs(got.recipe, palette, legs, doc.legs.on) ?? got.recipe } : got;
      };
      for (;;) {
        warns.length = 0;
        if (doc.trip) {
          const t = doc.trip;
          const push = t.delta_v_km_s;
          const place = (w: string | undefined) => nav.bodies.find((b) => b.address === w || b.label.toLowerCase() === w?.trim().toLowerCase())?.address;
          const [from, to] = push === undefined ? [place(t.from), place(t.to)] : ["", ""];
          if (push !== undefined && !(num(push) && push > 0)) return { problems: ["trip.delta_v_km_s must be more than zero"] };
          if (from === undefined || to === undefined) return { problems: [`trip.from and trip.to are worlds that go round the chart's star (${nav.bodies.map((b) => b.label).join(", ") || "none on this chart"}); for anywhere else give trip.delta_v_km_s, the push the whole journey needs, and say where it comes from`] };
          if (push === undefined && from === to) return { problems: ["trip.from and trip.to are the same world"] };
          if (!palette.broker) return { problems: ["the parts in force have no ship broker's rules, so give parts, not a trip"] };
          const job: BrokerJob = { name, what: t.what ?? "cargo", cargo_t: t.cargo_t ?? doc.cargo_t ?? 0, crew: t.crew ?? doc.crew ?? 0, from, to, back: push === undefined && (t.back ?? true), loaded: t.loaded ?? "out", reuse: true, refuel: t.refuel ?? false, pace: t.pace ?? "cheap", year };
          const known = brokerDrives(palette, await readFuelRecipes(session));
          const engine = t.engine?.replace(/^part:/, "");
          const drives = engine ? known.filter((d) => d.part.id === engine) : known;
          if (engine && !drives.length) return { problems: [`trip.engine is one of the flown engines with every figure known: ${known.map((d) => `${d.part.id} (${n1(d.thrust_n / 1e3)} kN, ${n1(d.exhaust_m_s / 1e3)} km/s, ${d.year})`).join(", ")}`] };
          const got = await drawUp(job, palette, palette.broker, drives, brokerDoors(session, { year, nav: nav.nav, placeName, ...(push !== undefined ? { push_m_s: push * 1e3 } : {}) }), (r) => {
            const got = dressed(r);
            states = got.states;
            return got.recipe;
          });
          if (!got.ok) return { problems: [`${got.why}${got.outs.length ? ` Ways out: ${got.outs.map((w) => w.label.toLowerCase()).join("; ")}.` : ""}`] };
          ({ recipe, courses } = got);
          warns.push(...got.notes.filter((n) => !n.startsWith("No mass yet")));
        } else ({ recipe, states } = dressed(base ?? { format: "sse.build/1", name, parts: [] }, start?.design.states));
        if (!g || !palette.legs) break;
        const weighed = await session.shipSums({ build: recipe, year });
        if (!weighed.ok) return { problems: [weighed.message] };
        const { dry_t, propellant_t } = weighed.sums.totals!;
        // Down and up again on one load: half her push is spent when she lands, which leaves the mean of full and dry
        // that the rocket law gives, the geometric one.
        const landed_n = Math.sqrt(dry_t * (dry_t + propellant_t)) * 1e3 * g.m_s2;
        const need = legsFor(landed_n, palette.legs);
        if (need.count > legs) {
          legs = need.count;
          continue;
        }
        if (need.load > 1) warns.push(`Each of her ${legs} legs holds ${n1(need.load)} times what one of Apollo's did, and weighs no more: allow for heavier ones.`);
        break;
      }

      const { placed, notes } = placeBuild(recipe, palette);
      const joins = badJoins(recipe, placed, notes);
      for (const p of doc.parts ?? []) if (p.part === undefined && !recipe.parts.some((b) => b.key === p.key)) joins.push(`${p.key} is not one of her parts (${recipe.parts.map((b) => b.key).join(", ")}): a new part needs a part`);
      if (doc.legs && !stance(placed)) joins.push(`legs: nothing to stand them on${doc.legs.on ? ` called ${doc.legs.on}` : ""}; her parts are ${recipe.parts.map((b) => b.key).join(", ")}`);
      if (joins.length) return { problems: joins };
      states = withFloors(states, placed);
      const summed = await session.shipSums({ build: recipe, year, ...(states.length ? { states } : {}) });
      if (!summed.ok) return { problems: [summed.message] };
      const sums = summed.sums;
      const t = sums.totals!;

      // Short of what was asked, each with the figure it has: problems for Orac to mend.
      const problems: string[] = [];
      const mine = new Set((doc.parts ?? []).map((p) => p.key));
      const massless = placed.filter((q) => t.mass_from[q.key]?.how === "none");
      const own = massless.filter((q) => mine.has(q.key));
      if (own.length) problems.push(`${own.map((q) => `${q.key} (${q.part.name})`).join(", ")}: no mass is known, so the ship's figures would be wrong; choose another part`);
      const need = sums.needs.crew_m3;
      if (recipe.crew && need > t.habitat_m3 * 1.01) {
        const words = `a crew of ${recipe.crew} needs ${n1(need)} m³ to live in and she has ${n1(t.habitat_m3)} m³`;
        if (!doc.short_stay && (doc.crew !== undefined || doc.trip || !base)) problems.push(`${words}: add or lengthen a habitat, or say short_stay for hours or days aboard`);
        else warns.push(`${words[0]!.toUpperCase()}${words.slice(1)}.`);
      }
      const dv = sums.needs.drive.delta_v_m_s / 1e3;
      if (num(doc.must?.delta_v_km_s) && dv < doc.must.delta_v_km_s * 0.995) problems.push(`she must have ${n1(doc.must.delta_v_km_s)} km/s and has ${n1(dv)} km/s: ${tonnes(t.dry_t)} dry, ${tonnes(t.propellant_t)} of propellant, exhaust ${n1(t.exhaust_km_s)} km/s. More tank, less mass or a faster exhaust`);
      if (num(doc.must?.push_g) && sums.record.accel_g < doc.must.push_g * 0.995) problems.push(`she must start at ${doc.must.push_g} g and starts at ${sayNumber(sums.record.accel_g, 2)} g: more thrust or less mass`);
      for (const g of t.gaps) if (g.why === "not_on_palette" || g.why === "no_carrier") problems.push(gapWords(g));
      if (problems.length) return { problems };

      for (const g of t.gaps) warns.push(gapWords(g));
      for (const s of sums.states ?? [])
        for (const words of new Set([s.spin, ...(s.sections ?? [])].map(comfortWords))) if (words) warns.push(`${s.name}: ${words}`);
      for (const h of movingHits(placed, states)) warns.push(h.words);
      // A setting past what can be built was brought to the nearest that can: said, not hidden.
      const hub = doc.wheel && (doc.wheel.key ?? recipe.parts.filter((b) => palette.wheels?.some((k) => k.hub === b.part) && !b.key.endsWith("-pair")).at(-1)?.key);
      const wheel = hub ? crewWheelOf(recipe, palette, hub) : null;
      for (const [k, word, unit] of [["floor_m", "floor", " m out"], ["pods", "number of rooms", ""], ["pod_m", "rooms' length", " m"], ["across_m", "rooms' width", " m"]] as const) {
        const want = doc.wheel?.[k];
        if (wheel && num(want) && Math.abs(wheel[k] - want) > 0.05) warns.push(`The wheel's ${word} is ${n1(wheel[k])}${unit}: the nearest to ${n1(want)}${unit} that can be built.`);
      }
      const early = placed.filter((q) => q.part.year !== undefined && !flownBy([q.part], year).length);
      if (early.length) warns.push(`Not flown by ${year}: ${[...new Set(early.map((q) => `${q.part.name} (${q.part.year})`))].join(", ")}.`);
      const advances = [...new Set(placed.filter((q) => q.part.advance).map((q) => q.part.name))];
      if (advances.length && !t.gaps.some((g) => g.why === "advances")) warns.push(`${advances.join(", ")}: not built yet, a tech advance's part.`);
      if (doc.replace) warns.push(`It takes the place of ${start!.design.name ?? id}: every craft built to that design changes with it.`);

      const taken = new Set(all.map((d) => d.design.id));
      let newId = doc.replace ? id! : designIdOf(name);
      for (let n = 2; !doc.replace && taken.has(newId); n++) newId = `${designIdOf(name)}-${n}`;
      const { states: _, made: __, ...was } = start?.design ?? ({} as Partial<ShipDesign>);
      const design: ShipDesign = withSizes({ class: "ship", ...was, ...(doc.class ? { class: doc.class } : {}), ...(doc.about ? { about: doc.about } : {}), format: SHIP_DESIGN_FORMAT, id: newId, name, year, made: { build: recipe }, ...(states.length ? { states } : {}) }, palette);
      return { problems: [], value: { design, warns, was: doc.replace ? start!.design : null, lines: sayShip(design, recipe, placed, palette, sums, courses, placeName) } };
    },
    warns: (v) => v.warns,
    summary: (v) => v.lines.join(" "),
    async accept(v) {
      const r = await session.keepDesign(v.design, { reason: "Designed by Orac", source: "orac" });
      if (!r.ok) return r.message;
      ws.revision++;
      o.opened?.(v.design.id);
      return null;
    },
    done: (v) => `${v.design.name} is ${v.was ? "changed" : "kept with your designs"}, and open in the Shipyard: change any part there.`,
    undo: (v) => async () => {
      const r = v.was ? await session.keepDesign(v.was, { reason: "Took back Orac's change" }) : await session.withdrawDesign(v.design.id);
      if (!r.ok) return r.message;
      ws.revision++;
      if (v.was) o.opened?.(v.was.id);
      return null;
    },
  };
}
