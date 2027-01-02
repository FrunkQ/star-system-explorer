// SD1, YD0: one design record (`sse.design/1`, ships, stations and land structures alike, kernel crates/sse-nav/src/design.rs): what a ship is, apart from
// what is aboard it now. The campaign keeps its designs through the one logged door (`keep_design`, read `designs`),
// placed on a craft or not; a craft points at one by `construct.design` `{ design: <id> }` and keeps its own crew,
// cargo and propellant, which `ship_sums` takes as `aboard`. A design says only what its parts do: nothing rides beside
// them as notes (Alex 7 Dec, on V3 ships).
import { FUEL_FIELDS, KG_PER_T } from "./manifest.ts";
import { readPartsFile, type DesignGroup } from "./built-in-designs.ts";
import { deskDoc, type Desk } from "./desk.ts";
import { sayNumber } from "./figures.ts";
import type { ShipSpinSums } from "./ship-sums.ts";

export const SHIP_DESIGN_FORMAT = "sse.design/1";

/** On wheels or tracks over the ground; on wings, blades or gas through an air; or on its own engines' push, air or none. */
export type VehicleMoves = "rolls" | "flies_on_air" | "flies_on_thrust" | "floats";

export interface ShipDesign {
  format: typeof SHIP_DESIGN_FORMAT;
  id: string;
  name?: string;
  /** A label ("ship", "station", "vehicle", "probe"); never a rule. */
  class?: string;
  /** A sentence or two about it. */
  about?: string;
  /** Exactly one: a build recipe (`sse.build/1`), a stated ship record (no parts yet; `marks` says of each figure
   *  whether it is "authored" or "imported"), or a pack ship's id. */
  made: { build: unknown } | { stated: unknown } | { of: string };
  /** The year its parts are read at; sums are never stored in a design. */
  year?: number;
  ladder?: string;
  level?: number;
  /** The packs its parts come from, pinned (a kept build fills this). */
  parts_from?: { id: string; version: string; fingerprint?: string }[];
  fit_out?: { crew?: number; fittings?: Record<string, number>; shield_g_cm2?: number };
  /** A ship of ships or a station of modules. */
  compound?: unknown;
  /** What the descent sums ask of a lander (sse-nav `Lander`), for a design that can be flown down. */
  lander?: Record<string, unknown> & { mass_kg: number };
  /** A ground vehicle: how it moves. A choice of the design's; what it can do that way follows from its parts and the world. */
  vehicle?: { moves: VehicleMoves };
  /** Presentation only. */
  paint?: unknown;
  /** The designer's drawing recipe: presentation only. */
  look?: unknown;
  /** A model asset: presentation only. */
  model?: string;
  /** Its named states (YD19): mounts joined, released or let out, poses, spin, and the changes between them. */
  states?: ShipState[];
  /** What its build measures, and its doors (renderer door-sizes.ts), written when it is kept; none: not known yet. */
  sizes?: DesignSizes;
}

/** A door's clear way in and the room behind it, in the door's own directions (along the opening, up it, out through it).
 * Mirrors sse-nav `doors::Doorway`. */
export interface Doorway {
  /** From and to along the opening, then from and to up it, metres. */
  open_m: [number, number, number, number];
  face_m: number;
  floor_m?: number;
  /** The flats the room lies behind: each one's way out, and how far out it is. */
  walls: [number, number, number, number][];
  rim?: [number, number, number, number][];
  /** The states its part turns by itself in, so nothing goes in. */
  turns_in?: string[];
}
/** What a design measures. Mirrors sse-nav `doors::Sizes`. */
export interface DesignSizes {
  /** Long, wide and high over everything, metres, by state id; under "" for a design with no states. */
  across_m: Record<string, [number, number, number]>;
  /** By the key of the part each door is in. */
  doors?: Record<string, Doorway>;
}

/** One named state of a ship (YD19, Shipyard design section 21). Mirrors sse-nav `states::State`. */
/** A turn about `axis`, set by its rate or by the gravity wanted at the floor (then the kernel works the rate out). */
export interface ShipSpin {
  rpm?: number;
  felt_g?: number;
  axis?: [number, number, number];
  /** One distance from the axis for every deck, where a design states it. */
  radius_m?: number;
  /** Each crew room's own floor from the axis, m, by build key, as the builder measures it (`withFloors`). */
  floors_m?: Record<string, number>;
}
/** Parts turning together, each with what it carries (renderer `carriedBy`), about the line of what the first is clipped to. */
export interface ShipSection {
  parts: string[];
  spin: ShipSpin;
}
/** Weights people know, one press each: surface gravity in standard gravities (Williams, NASA Planetary Fact Sheets). */
export const GRAVITIES: readonly { name: string; g: number }[] = [
  { name: "Moon", g: 0.166 },
  { name: "Mars", g: 0.379 },
  { name: "Earth", g: 1 },
];
/** Whether a spin turns at all. */
export const turns = (s: ShipSpin | null | undefined): boolean => (s?.rpm ?? 0) > 0 || (s?.felt_g ?? 0) > 0;

export interface ShipState {
  id: string;
  name?: string;
  /** Mounts that differ from joined, by the clipped part's build key. Releasing takes what hangs off it too. */
  mounts?: Record<string, "joined" | "released" | { let_out_m: number }>;
  /** Poses of moving parts, by build key: a pose name on the part's `motion`. */
  poses?: Record<string, string>;
  /** The whole ship turning. */
  spin?: ShipSpin;
  /** Parts that turn while the rest of the ship does not: crew wheels on arms, a drum, a dish. */
  sections?: ShipSection[];
  /** The states it can change to, and how long each change takes (seconds). */
  to?: { state: string; s: number }[];
}

/** What a craft has aboard now. */
export interface ShipAboard {
  crew?: number;
  cargo_t?: number;
  propellant_t?: number;
  fuel_shares?: Record<string, number>;
}

/** A design the campaign keeps, as `designs` lists it. */
export interface KeptDesign {
  address: string;
  id: string;
  name?: string;
  design: ShipDesign;
  since_s: number;
  until_s?: number;
  writer: string;
  reason?: string;
  source?: string;
  event: string;
}

/** The design a `ship_sums` answer was made from (`sums.design`). */
export interface ShipDesignAbout {
  id: string;
  name: string;
  class: string;
  look: unknown;
  model: string | null;
  made: "build" | "stated" | "of";
  year: number | null;
  /** Its state ids, when it has states. */
  states?: string[];
  parts_from: { id: string; version: string; fingerprint?: string }[];
}

/** The design a craft points at (`construct.design` `{ design: <id> }`), or null. */
export function designRefOf(v: unknown): string | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const d = (v as Record<string, unknown>).design;
  return typeof d === "string" && d ? d : null;
}

/** What a craft has aboard, from its kept values: crew (`construct.crew`) and propellant (`fuel.propellant`, kept in kg). */
export function aboardOf(facts: readonly { field: string; value?: unknown }[]): ShipAboard {
  const num = (field: string) => {
    const v = facts.find((f) => f.field === field)?.value;
    return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined;
  };
  const crew = num("construct.crew");
  const kg = num(FUEL_FIELDS.propellant);
  return { ...(crew !== undefined ? { crew: Math.round(crew) } : {}), ...(kg !== undefined ? { propellant_t: kg / KG_PER_T } : {}) };
}

/** A design id from a name: lower case words joined by hyphens. */
export function designIdOf(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "ship";
}

/** Every design the campaign's packs bring (`provides.other.designs`), by id, a later pack's winning. */
export function packDesigns(packs: readonly { id: string }[]): { pack: string; design: ShipDesign }[] {
  const out = new Map<string, { pack: string; design: ShipDesign }>();
  for (const p of packs) {
    const all = (p as { provides?: { other?: { designs?: unknown } } }).provides?.other?.designs;
    for (const d of Array.isArray(all) ? (all as ShipDesign[]) : []) if (typeof d?.id === "string" && d.made) out.set(d.id, { pack: p.id, design: d });
  }
  return [...out.values()];
}

/** Every set of designs the campaign's packs put down in one press (`provides.other.groups`), by id, a later pack's winning. */
export function packGroups(packs: readonly { id: string }[]): { pack: string; group: DesignGroup }[] {
  const out = new Map<string, { pack: string; group: DesignGroup }>();
  for (const p of packs) {
    const all = (p as { provides?: { other?: { groups?: unknown } } }).provides?.other?.groups;
    for (const g of Array.isArray(all) ? (all as DesignGroup[]) : []) if (typeof g?.id === "string" && Array.isArray(g.things) && g.things.length) out.set(g.id, { pack: p.id, group: g });
  }
  return [...out.values()];
}

/** What the Shipyard opens among them: the ships and the ground vehicles. */
export const packShipDesigns = (packs: readonly { id: string }[]) => packDesigns(packs).filter((d) => d.design.class === "ship" || d.design.class === "vehicle");

/** The fact a craft's state is kept in (YD19). */
export const STATE_FIELD = "construct.state";

/** The state a craft is in, as its `construct.state` fact holds it: the state, the one it came from, when the change
 * began (seconds from the universe's present) and how long it takes. */
export interface CraftState {
  state: string;
  from?: string;
  since_s?: number;
  s?: number;
}

/** A craft's kept state, or null when it was never put in one. */
export function craftStateOf(v: unknown): CraftState | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const x = v as Record<string, unknown>;
  if (typeof x.state !== "string" || !x.state) return null;
  const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? n : typeof n === "bigint" ? Number(n) : undefined);
  const since_s = num(x.since_s);
  const s = num(x.s);
  return { state: x.state, ...(typeof x.from === "string" && x.from ? { from: x.from } : {}), ...(since_s !== undefined ? { since_s } : {}), ...(s !== undefined ? { s } : {}) };
}

/** Where a craft is on its way from one state to the next at `now_s` (seconds from the present): 1 once it is there. */
export function changeProgress(c: CraftState | null, now_s: number): number {
  if (!c?.from || c.since_s === undefined || !c.s || c.s <= 0) return 1;
  return Math.min(1, Math.max(0, (now_s - c.since_s) / c.s));
}

/** The fact its doors are kept in once they are asked to open or shut one by one (DK2). */
export const DOORS_FIELD = "construct.doors";

/** One door as it was asked to stand (mirrors sse-nav `doors::Asked`): it wins over the craft's state, for as long as the
 * craft stands in the state it was asked in. Dates are seconds from the universe's present. */
export interface DoorAsk {
  /** How long it takes to open or to shut. */
  s: number;
  /** As it was left by hand. */
  hand?: { open: boolean; since_s: number; in?: string };
  /** The craft it opens for, each by a code that does not name it: from when, and when each is through (nothing: it stands in the way until it says so). */
  visits?: Record<string, { from_s: number; until_s?: number; in?: string }>;
}

/** How one door stands at `now_s`, by what was asked of it: open or shut, whether it is on its way there, and until when
 * that is so. Null where nothing asked says: its state then does. The kernel's `doors::stands`, and held to it by a test. */
export function doorStand(x: DoorAsk, state: string | null, now_s: number): { open: boolean; moving: boolean; due_s: number } | null {
  const [s, here] = [Math.ceil(Number(x.s)), (v: { in?: string }) => (v.in ?? null) === state];
  const hand = x.hand && here(x.hand) ? x.hand : null;
  const there_s = hand ? Number(hand.since_s) + s : 0;
  const left = hand && { open: hand.open, moving: now_s < there_s, due_s: now_s < there_s ? there_s : Infinity };
  if (left?.open && !left.moving) return left;
  // One opening for all whose stays touch, shut after the last.
  let g: [number, number] | null = null;
  const stays = Object.values(x.visits ?? {}).filter((v) => here(v) && Number(v.from_s) <= now_s);
  for (const v of stays.sort((a, b) => Number(a.from_s) - Number(b.from_s))) {
    const from = Number(v.from_s);
    const end = v.until_s === undefined ? Infinity : Math.max(Number(v.until_s), from + s);
    g = g && from <= g[1] ? [g[0], Math.max(g[1], end)] : [from, end];
  }
  const held = !g || now_s >= g[1] + s ? null : now_s < g[0] + s ? { open: true, moving: true, due_s: g[0] + s } : now_s < g[1] ? { open: true, moving: false, due_s: g[1] } : { open: false, moving: true, due_s: g[1] + s };
  return left?.open && !(held?.open && !held.moving) ? left : (held ?? left);
}

/** How a craft's doors that were asked one by one stand at `now_s`, by the part each is in, and when the next has finished.
 * One on its way is drawn as it was until it is there. `state` is the state the craft stands in, if its design has any. */
export function doorsStand(v: unknown, state: string | null, now_s: number): { poses: Record<string, "open" | "shut">; due_s: number } {
  const poses: Record<string, "open" | "shut"> = {};
  let due_s = Infinity;
  for (const [key, x] of Object.entries((v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, DoorAsk | null>)) {
    const d = x && typeof x === "object" ? doorStand(x, state, now_s) : null;
    if (!d) continue;
    due_s = Math.min(due_s, d.due_s);
    poses[key] = d.open !== d.moving ? "open" : "shut";
  }
  return { poses, due_s };
}

/** A build, and the state it is drawn in, with these doors open or shut whatever either says. */
export function withDoorsAs<B extends { parts: readonly { key: string }[] }>(build: B, state: ShipState | null, poses: Readonly<Record<string, "open" | "shut">>): { build: B; state: ShipState | null } {
  if (!Object.keys(poses).length) return { build, state };
  const parts = build.parts.map((p) => (poses[p.key] ? { ...p, shut: poses[p.key] === "shut" } : p));
  return { build: { ...build, parts }, state: state && { ...state, poses: { ...state.poses, ...Object.fromEntries(Object.entries(poses).filter(([k]) => parts.some((p) => p.key === k))) } } };
}

/** A state's name as a screen says it. */
export const stateName = (s: Pick<ShipState, "id" | "name">): string => s.name || s.id.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Whether going from `a` to `b` cannot be taken back: it lets a part go (as the kernel's `states::one_way`). */
export function letsGo(a: ShipState | undefined, b: ShipState | undefined): string[] {
  return Object.entries(b?.mounts ?? {}).flatMap(([k, m]) => (m === "released" && a?.mounts?.[k] !== "released" ? [k] : []));
}

/** A state with these parts turning by themselves, at a weight to start from, and in no other section. */
export function spinSection(s: ShipState, parts: readonly string[]): ShipState {
  const others = (s.sections ?? []).map((x) => ({ ...x, parts: x.parts.filter((k) => !parts.includes(k)) })).filter((x) => x.parts.length);
  return { ...s, sections: [...others, { parts: [...parts], spin: { felt_g: GRAVITIES[1]!.g } }] };
}

/** What to say of a spin that is too quick for comfort, so too small for the weight wanted: how far out the floor would
 * have to be for that weight at the quickest turn people get used to (it goes with the square of the rate), or what
 * this floor gives at it. Null where it is comfortable, or not known. */
export function comfortWords(said: Pick<ShipSpinSums, "rpm" | "comfort_rpm" | "comfortable" | "decks"> | null | undefined): string | null {
  if (!said || said.comfortable !== false || !said.comfort_rpm) return null;
  const far = said.decks.reduce<ShipSpinSums["decks"][number] | null>((a, d) => (a && a.radius_m >= d.radius_m ? a : d), null);
  const over = said.rpm === null ? NaN : (Math.abs(said.rpm) / said.comfort_rpm) ** 2;
  const most = `${sayNumber(said.comfort_rpm, 2)} turns a minute`;
  if (!far || !(over > 1)) return `Faster than most people get used to (${most}). A floor further out needs fewer.`;
  return `Faster than most people get used to (${most}). It would be comfortable with its floor ${sayNumber(far.radius_m * over, 2)} m out, or at ${sayNumber(far.felt_g / over, 2)} g.`;
}

/** A new state's id from its name, unlike any already used. */
export function stateIdOf(name: string, taken: readonly string[]): string {
  const base = designIdOf(name) || "state";
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

/** States kept true to the build after an edit: a mount or a pose of a part that is no longer there (or no longer
 * clipped to anything) is dropped, and so is a change to a state that is gone. */
export function statesFor(states: readonly ShipState[], parts: readonly { key: string; on?: string }[]): ShipState[] {
  const keys = new Map(parts.map((p) => [p.key, p]));
  const ids = new Set(states.map((s) => s.id));
  return states.map((s) => {
    const mounts = Object.fromEntries(Object.entries(s.mounts ?? {}).filter(([k]) => keys.get(k)?.on !== undefined));
    const poses = Object.fromEntries(Object.entries(s.poses ?? {}).filter(([k]) => keys.has(k)));
    const sections = (s.sections ?? []).map((x) => ({ ...x, parts: x.parts.filter((k) => keys.has(k)) })).filter((x) => x.parts.length);
    const { mounts: _m, poses: _p, sections: _s, to, ...rest } = s;
    const next = to?.filter((t) => ids.has(t.state));
    return { ...rest, ...(Object.keys(mounts).length ? { mounts } : {}), ...(Object.keys(poses).length ? { poses } : {}), ...(sections.length ? { sections } : {}), ...(next?.length ? { to: next } : {}) };
  });
}

/** The design a craft or a postcard names, from the campaign's own designs, else a pack's. Null when neither has it. */
export async function designById(
  session: { designs(): Promise<{ ok: true; designs: KeptDesign[] } | { ok: false; message: string }>; stack(): { base: readonly { id: string }[] } },
  id: string,
): Promise<{ id: string; name: string; design: ShipDesign } | null> {
  const r = await session.designs();
  const kept = r.ok ? r.designs.find((x) => x.id === id) : undefined;
  const design = kept?.design ?? packDesigns(session.stack().base).find((x) => x.design.id === id)?.design ?? (await readPartsFile())?.designs.find((d) => d.id === id);
  return design ? { id, name: kept?.name || design.name || id, design } : null;
}

/** Every ship design a ship here can be built to: the campaign's own, then its packs', then the app's own parts pack's. */
export async function shipDesignsHere(session: Parameters<typeof designById>[0]): Promise<{ id: string; name: string }[]> {
  const [r, file] = await Promise.all([session.designs(), readPartsFile()]);
  const out = new Map<string, string>(r.ok ? r.designs.map((d) => [d.id, d.name || d.design.name || d.id]) : []);
  for (const d of [...packShipDesigns(session.stack().base).map((x) => x.design), ...(file?.designs ?? []).filter((x) => x.class === "ship")]) if (!out.has(d.id)) out.set(d.id, d.name || d.id);
  return [...out].map(([id, name]) => ({ id, name }));
}

/** What a press on a craft's State row does: look, set how it stands, begin the change on the clock, or (a player, for
 * their own ship) ask the game master. */
export type StateWay = "look" | "set" | "begin" | "ask";

/** The State row's way on a desk, from what the desk writes: a try is a look, the campaign is set, play begins it. */
export function stateWay(desk: Desk | undefined, gm: boolean): StateWay {
  if (!gm || !desk) return "look";
  return ({ try: "look", campaign: "set", play: "begin" } as const)[deskDoc(desk).writes];
}
