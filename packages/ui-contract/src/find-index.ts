// Everything in the campaign that Find can take you to (FA1): every system's stars, planets, moons and belts, its ships,
// stations, bases and hand-made places, and the worlds of the star systems its packs carry and nobody has opened yet.
//
// Plain functions over reads the kernel already gives: the scene at the universe's root (one call; for a player's screen,
// the scene it was sent, so nothing it has not been told can be listed) and where the craft are now (`ships_at`).
import { keyOf, kindOf, parentAddress, systemOf } from "./address.ts";
import { factOf, PLACED_KINDS } from "./constructs.ts";
import { subjectName, type PlayerScene, type PlayerSubject } from "./player-scene.ts";
import { systemKnown } from "./player-system.ts";
import { sceneFromResolved } from "./make.ts";
import { subjectItems, subjectKinds, type PickItem } from "./picker.ts";
import type { SceneSubject } from "./scene.ts";
import type { ShipsAt } from "./ships.ts";
import type { SolSheet } from "./sol.ts";

/** Where a press takes you: a world's own level; a craft or a belt, framed in its system; on the ground beside it; or a pack's system, opened. */
export type FoundAt = "system" | "world" | "frame" | "ground" | "pack";

export interface FoundItem extends PickItem {
  /** Its address; of a thing in a pack not opened yet, `<system id>|<row id>`. */
  id: string;
  /** The system it is in, by address; "" when it is between the stars. */
  system: string;
  at: FoundAt;
  /** In words, for a list that is not standing beside it: "in Sol", "orbiting Mars, in Sol". */
  where: string;
}

export interface FoundSystem {
  system: string;
  title: string;
  /** The pack that carries it, when it is not opened yet. */
  pack?: { id: string; title: string };
  items: FoundItem[];
}

const PLACE_KIND = "Places on the ground";
/** What has a level of its own to go to; a belt or a zone is seen in its system. */
const WORLD_KINDS = ["Stars", "Planets", "Moons", "Other"];
const CRAFT_KIND = subjectKinds({ kind: "construct" });
const gone = (s: PlayerSubject) => factOf(s, "retired") === true || factOf(s, "withdrawn") === true;
/** A ship, station, base or other thing people put there. */
const isCraft = (s: PlayerSubject) => PLACED_KINDS.includes(kindOf(s.address)) || s.tags.includes("construct") || /^(construct|craft)$/.test(kindOf(s.address));
/** A place someone marked on a world's ground (points-of-interest.ts). */
const isPlace = (s: PlayerSubject) => kindOf(s.address) === "feature" && keyOf(s.address).startsWith("@");

/** What a craft is doing where it is, with no name: "orbiting", "on the ground on". */
const DOING: Record<string, string> = { orbit: "orbiting", landed: "on the ground on", docked: "docked at", mounted: "carried by", aloft: "in the air of", hop: "in the air of" };
const DOING_ALONE: Record<string, string> = { orbit: "in orbit", landed: "on the ground", docked: "docked", mounted: "carried", aloft: "in the air", hop: "in the air", course: "under way", between_stars: "between the stars", adrift: "adrift between the stars" };

export interface FindReads {
  /** The scene at the universe's root, for the audience this list is for. */
  scene: PlayerScene;
  /** The campaign's systems and what they are called. */
  systems: readonly { system: string; title: string }[];
  /** Subjects already drawn, by system: what the picture shows is what the list says. */
  drawn?: Readonly<Record<string, readonly SceneSubject[]>>;
  /** Where the craft are now, asked at the system `ships_of`; null when it cannot be said. */
  ships?: ShipsAt | null;
  ships_of?: string;
}

/** Everything the scene holds, by system, in the systems' own order; what is between the stars comes last. */
export function findIndex(r: FindReads): FoundSystem[] {
  const by = new Map<string, PlayerSubject[]>();
  for (const s of r.scene.subjects) {
    const sys = systemOf(s.address);
    if (sys && !gone(s)) (by.get(sys) ?? by.set(sys, []).get(sys)!).push(s);
  }
  const now = new Map([...(r.ships?.ships ?? []).map((s) => ({ s, sys: r.ships_of ?? null })), ...(r.ships?.elsewhere ?? []).map((s) => ({ s, sys: null as string | null }))].map((x) => [x.s.construct, x]));
  const out = r.systems.map(({ system, title }): FoundSystem => {
    const rows = by.get(system) ?? [];
    const seen = r.drawn?.[system];
    const subjects = seen?.length ? seen : sceneFromResolved(systemKnown({ audience: r.scene.audience, scope: system, subjects: rows }), title).subjects;
    // A moon known to be there, but not where, is still its own world's moon.
    const listed = new Set(subjects.map((x) => x.address));
    const hung = subjects.map((x) => (x.unplaced && listed.has(parentAddress(x.address)) ? { ...x, parent: parentAddress(x.address) } : x));
    return { system, title, items: subjectItems(hung).map((i) => ({ ...i, system, at: i.kinds.some((k) => WORLD_KINDS.includes(k)) ? ("world" as const) : ("frame" as const), where: `in ${title}` })) };
  });
  const systems = new Map(out.map((s) => [s.system, s]));
  const labels = new Map(out.flatMap((s) => s.items.map((i) => [i.id, i.label] as const)));
  const craft = r.scene.subjects.filter((s) => !gone(s) && isCraft(s));
  for (const c of craft) labels.set(c.address, now.get(c.address)?.s.name || subjectName(c));
  const between: FoundItem[] = [];
  const stoodAt = new Set<string>();
  for (const c of craft) {
    const seat = now.get(c.address);
    const s = seat?.s;
    const kind = s?.kind ?? "";
    const near = s?.with && labels.has(s.with) ? s.with : undefined;
    if (s && "ground" in s && s.ground?.place) stoodAt.add(s.ground.place);
    // With no log it is where it was made: at what its address is under.
    if (near && kind === "landed") stoodAt.add(`${near}|${labels.get(c.address)}`);
    const up = near ?? (s ? undefined : labels.has(parentAddress(c.address)) ? parentAddress(c.address) : undefined);
    const alone = kind === "between_stars" || kind === "adrift";
    const home = alone ? undefined : systems.get((s?.with ? systemOf(s.with) : null) ?? seat?.sys ?? systemOf(c.address) ?? "");
    const doing = near && DOING[kind] ? `${DOING[kind]} ${labels.get(near)}` : s ? (DOING_ALONE[kind] ?? kind.replace(/_/g, " ")) : up ? `at ${labels.get(up)}` : "";
    const item: FoundItem = { id: c.address, label: labels.get(c.address)!, parent: up ?? null, kinds: [...CRAFT_KIND], order: Number.MAX_VALUE, system: home?.system ?? "", at: kind === "landed" ? "ground" : "frame", where: [doing, home ? `in ${home.title}` : ""].filter(Boolean).join(", "), ...(doing ? { caption: doing } : {}), ...(c.tags.length ? { tags: c.tags } : {}) };
    if (!home) {
      if (alone) between.push({ ...item, parent: null });
      continue;
    }
    // A craft the picture already lists keeps its place there, and gains what it is doing.
    const have = home.items.findIndex((i) => i.id === item.id);
    if (have >= 0) home.items[have] = { ...home.items[have]!, kinds: item.kinds, ...(doing ? { caption: doing, where: item.where } : {}), at: item.at };
    else home.items.push(item);
  }
  // A place made for a craft that still stands on it (it carries its name) is the same thing to anyone looking for it.
  for (const p of r.scene.subjects) {
    if (gone(p) || !isPlace(p) || stoodAt.has(p.address)) continue;
    const home = systems.get(systemOf(p.address) ?? "");
    const world = parentAddress(p.address);
    if (!home || stoodAt.has(`${world}|${subjectName(p)}`)) continue;
    home.items.push({ id: p.address, label: subjectName(p), parent: labels.has(world) ? world : null, kinds: [PLACE_KIND], order: Number.MAX_VALUE, caption: labels.has(world) ? `on ${labels.get(world)}` : undefined, system: home.system, at: "ground", where: labels.has(world) ? `on ${labels.get(world)}, in ${home.title}` : `in ${home.title}` });
  }
  if (between.length) out.push({ system: "", title: "Between the stars", items: between });
  return out;
}

const SHEET_KINDS: Record<string, string> = { star: "star", moon: "moon", belt: "belt", ring: "ring" };

/** The worlds of a star system a pack carries and nobody has opened: read from its sheet, before anything is entered. */
export function packWorlds(p: { id: string; title: string; pack: string; sheet: SolSheet }, packTitle: string): FoundSystem {
  const ids = new Set(p.sheet.bodies.map((b) => b.id));
  const where = `in ${p.title}, not opened yet`;
  const row = (id: string, label: string, host: string | null, kind: string, order: number): FoundItem => ({ id: `${p.id}|${id}`, label, parent: host && ids.has(host) ? `${p.id}|${host}` : null, kinds: subjectKinds({ kind: SHEET_KINDS[kind] ?? "planet" } as never), order, system: p.id, at: "pack", where });
  return { system: p.id, title: p.title, pack: { id: p.pack, title: packTitle }, items: [...p.sheet.bodies.map((b, i) => row(b.id, b.name, b.host, b.kind, i)), ...p.sheet.regions.map((b, i) => row(b.id, b.name, b.host, b.kind ?? "belt", p.sheet.bodies.length + i))] };
}

/** How far off, and how high, the eye stands to see a thing on the ground, metres. */
const STAND_OFF_M = 60;
const STAND_UP_M = 12;

/** Where to stand to look at a thing at a place on a world's ground: a little to the south of it, facing it. */
export function standBeside(lat_deg: number, lon_deg: number, radius_m: number): { lat_deg: number; lon_deg: number; arrive: { height_m: number; heading_deg: number; pitch_deg: number } } {
  const off = ((STAND_OFF_M / Math.max(radius_m, 1000)) * 180) / Math.PI;
  const south = lat_deg - off >= -90;
  return { lat_deg: south ? lat_deg - off : lat_deg + off, lon_deg, arrive: { height_m: STAND_UP_M, heading_deg: south ? 0 : 180, pitch_deg: -8 } };
}
