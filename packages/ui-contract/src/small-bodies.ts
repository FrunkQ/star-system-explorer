// The bodies of belts, discs and far clouds (R4): a cloud is matter and a size law until someone picks one of its
// members and names it, and from then on that one is a body of its system like any other. Comets are the same, except
// that one near its star, or due soon, shows without anyone picking it. Which there are, where they go and what they
// are made of is the kernel's (`belt_members`, `comets_near`); this file turns the answers into what the screens draw.
import { PRESENCE } from "./edit.ts";
import { smallLabel, sceneFromResolved, type SystemResolved } from "./make.ts";
import { readName } from "./rename.ts";
import type { Json } from "./json.ts";
import type { SceneSubject, SystemScene } from "./scene.ts";
import type { ViewSession } from "./session.ts";
import { constant } from "./sheet.ts";
import type { Workspace } from "./view.ts";

/** How a comet came: new from the far cloud, caught by a planet, or handed in by the giants. */
export type Came = "new" | "caught" | "handed";

export interface NearComet {
  address: string;
  cloud: string;
  came: Came;
  /** The passing star that sent it (its id), where one did. */
  sent_by: string | null;
  diameter_km: number;
  nearest_m: number;
  period_s: number;
  /** When it was last nearest its star, and is next, universe seconds. */
  last_s: number;
  next_s: number;
  distance_m: number;
  /** Near enough now for its ice to wake. */
  here: boolean;
  /** Somebody has named it: it is on record, and drawn from there. */
  kept: boolean;
  /** The record it would be kept with. */
  facts: Record<string, Json>;
}

export interface StarPass {
  id: string;
  at_s: number;
  distance_m: number;
  speed_m_s: number;
  mass_kg: number;
  by_hand: boolean;
  /** How small an orbit it shook comets loose from; null where it reached no deeper than the galaxy does. */
  reaches_m: number | null;
}

export interface CometsNear {
  at_s: number;
  within_m: number;
  comets: NearComet[];
  supplies: { cloud: string; came: Came; in_cloud: number; a_century: number; fill_from_m: number | null; sent_by: string | null }[];
  passes: StarPass[];
}

export interface BeltMember {
  address: string;
  rank: number;
  diameter_km: number;
  type_label: string;
  type_why: string;
  orbit: { a_au: number; e: number };
  kept: boolean;
}

export interface Belt {
  cloud: string;
  kind: string;
  mass_kg: number;
  /** In bodies already made real, and what is left in the cloud. */
  taken_kg: number;
  left_kg: number;
  over_1km: number;
  largest_km: number;
  kept: string[];
  members: BeltMember[];
}

/** A body of a belt or cloud, by its address. */
export const isCloudBody = (address: string): boolean => /\/cloud:[^/]+\/obj:[^/]+$/.test(address);

const YEAR_S = constant("yr_julian");
/** A span of time in round words: "7 years", "1,200 years", "3.4 million years". */
export function yearsWords(s: number): string {
  const y = Math.abs(s) / YEAR_S;
  if (y >= 1e6) return `${Number((y / 1e6).toPrecision(2))} million years`;
  const months = Math.max(1, Math.round(y * 12));
  if (y < 1.5) return months === 1 ? "a month" : `${months} months`;
  return `${Number(y.toPrecision(2)).toLocaleString("en-GB")} years`;
}

/** What a comet is, in one line: where it came from and when it is back. */
export function cometWords(c: Pick<NearComet, "came" | "sent_by" | "period_s" | "last_s" | "next_s">, at_s: number): string {
  const from =
    c.came === "new"
      ? c.sent_by
        ? "New from the far cloud, shaken loose by a passing star"
        : "New from the far cloud: it comes once"
      : c.came === "caught"
        ? `From the far cloud, caught by a giant planet: back every ${yearsWords(c.period_s)}`
        : `Passed in by the giant planets from the icy disc: back every ${yearsWords(c.period_s)}`;
  const [ago, due] = [at_s - c.last_s, c.next_s - at_s];
  const when = ago >= 0 && (c.came === "new" || ago <= due) ? `nearest its star ${yearsWords(ago)} ago` : `nearest its star in ${yearsWords(due)}`;
  return `${from} · ${when}`;
}

/** The same in a few words, for a list. */
export function cometShort(c: Pick<NearComet, "came" | "period_s" | "last_s" | "next_s">, at_s: number): string {
  const [ago, due] = [at_s - c.last_s, c.next_s - at_s];
  const when = ago >= 0 && (c.came === "new" || ago <= due) ? `nearest ${yearsWords(ago)} ago` : `nearest in ${yearsWords(due)}`;
  return `${c.came === "new" ? "comes once" : `every ${yearsWords(c.period_s)}`}, ${when}`;
}

/** The comets near their star that nobody has named, as the scene's own subjects: drawn, chosen and named like any. */
export function cometSubjects(near: CometsNear, scene: Pick<SystemScene, "system" | "subjects">): SceneSubject[] {
  const held = new Set(scene.subjects.map((s) => s.address));
  return near.comets
    .filter((c) => !c.kept && !held.has(c.address))
    .flatMap((c) => {
      const alone = { system: scene.system, facts: { [c.address]: c.facts }, surfaces: [], source: "formation" } as unknown as SystemResolved;
      const s = sceneFromResolved(alone).subjects.find((x) => x.address === c.address);
      if (!s) return [];
      const label = smallLabel("comet", c.diameter_km);
      const host = typeof c.facts["orbit.host"] === "string" ? (c.facts["orbit.host"] as string) : undefined;
      const orbit = s.orbit ?? { a_au: Number(c.facts["orbit.semi_major_axis"]) / constant("au"), phase_deg: 0 };
      return [{ ...s, label, orbit, ...(host ? { parent: host } : {}), subtitle: c.came === "new" ? "Comes once" : `Back every ${yearsWords(c.period_s)}`, prose: `${cometWords(c, near.at_s)}.`, facts: s.facts.map((f) => ({ ...f, editable: f.field === "name" || f.field === "name.common" })), not_kept: c.facts as SceneSubject["not_kept"] }];
    });
}

/** The belt or cloud a body came out of, as the scene draws it. */
export const cloudOf = (address: string, subjects: readonly SceneSubject[]): SceneSubject | undefined => {
  const cloud = address.replace(/\/obj:[^/]+$/, "");
  return subjects.find((s) => s.kind === "belt" && (s.address === cloud || s.clouds?.includes(cloud)));
};

/** The scene without the comets whose place nobody has worked out yet: none is drawn where it is not. */
export function placedOnly(scene: SystemScene): SystemScene {
  const there = scene.subjects.filter((s) => !s.not_kept || s.orbit?.r_m);
  return there.length === scene.subjects.length ? scene : { ...scene, subjects: there };
}

/** Several reservoirs of one cloud read as one: their matter added up, their largest bodies together. */
export function oneBelt(belts: readonly Belt[], count: number): Belt | null {
  if (!belts.length) return null;
  const sum = (f: (b: Belt) => number) => belts.reduce((a, b) => a + f(b), 0);
  const members = belts.flatMap((b) => b.members).sort((a, b) => b.diameter_km - a.diameter_km);
  return { ...belts[0]!, mass_kg: sum((b) => b.mass_kg), taken_kg: sum((b) => b.taken_kg), left_kg: sum((b) => b.left_kg), over_1km: sum((b) => b.over_1km), largest_km: Math.max(...belts.map((b) => b.largest_km)), kept: belts.flatMap((b) => b.kept), members: [...members.filter((m) => m.kept), ...members.filter((m) => !m.kept)].slice(0, count) };
}

/** The scene's bodies that are on no record, as `orbits_at` takes them. */
export function notKept(scene: SystemScene): { address: string; facts: Record<string, number | string | bigint> }[] {
  return scene.subjects.flatMap((s) => (s.not_kept ? [{ address: s.address, facts: s.not_kept }] : []));
}

/**
 * Names a body of a belt or cloud, which makes it real: on record, with its own mass taken out of the cloud. One Undo
 * step puts it back. Always on the main line: what is being picked is which bodies there are, not a what-if. Returns
 * why not, or null.
 */
export async function nameSmallBody(session: ViewSession, ws: Workspace, address: string, text: string): Promise<string | null> {
  const t = readName(text);
  if (!t.ok) return t.message;
  if (ws.branch) return "Keep or throw away the what-if first, then name it.";
  const r = await session.send({ kind: "rename", address, layer: "common", text: t.name, at_yr: 0 });
  if (r.status === "applied") {
    ws.noteApplied({ address, field: PRESENCE, before: { value: null, display: "not named" }, after: { value: [address], display: t.name }, event_id: r.event_id });
    return null;
  }
  return r.status === "pending" ? "Sent to the GM to approve." : r.status === "refused" ? r.reason : `The kernel refused this: ${r.message}`;
}

/** A passing star as a person types it: years from the campaign's now, light years, km/s and Suns. */
export interface PassTyped {
  years: number;
  ly: number;
  km_s: number;
  suns: number;
}
const LY_M = constant("c") * YEAR_S;
const SUN_KG = constant("M_sun");
export const passTyped = (p: StarPass, now_s: number): PassTyped => ({ years: Number(((p.at_s - now_s) / YEAR_S).toPrecision(3)), ly: Number((p.distance_m / LY_M).toPrecision(3)), km_s: Number((p.speed_m_s / 1000).toPrecision(3)), suns: Number((p.mass_kg / SUN_KG).toPrecision(3)) });

/** When a star went by, or will, in words. */
export function passWords(p: StarPass, now_s: number): string {
  const t = passTyped(p, now_s);
  const when = p.at_s <= now_s ? `${yearsWords(now_s - p.at_s)} ago` : `in ${yearsWords(p.at_s - now_s)}`;
  return `${when}, ${t.ly} light years away, ${t.suns} ${t.suns === 1 ? "Sun" : "Suns"} at ${t.km_s} km/s`;
}

/** Writes a passing star down, by hand: a new one, one in place of the galaxy's own, or one written before changed. */
export async function writePass(session: ViewSession, ws: Workspace, system: string, t: PassTyped, now_s: number, old: StarPass | null): Promise<string | null> {
  if (![t.years, t.ly, t.km_s, t.suns].every(Number.isFinite) || !(t.ly > 0 && t.km_s > 0 && t.suns > 0)) return "Each needs a number, and all but the date must be above nothing.";
  if (ws.branch) return "Keep or throw away the what-if first.";
  const facts = { "passing.at": now_s + t.years * YEAR_S, "passing.distance": t.ly * LY_M, "passing.speed": t.km_s * 1000, "passing.mass": t.suns * SUN_KG };
  const say = (r: Awaited<ReturnType<ViewSession["send"]>>) => (r.status === "applied" ? null : r.status === "pending" ? "Sent to the GM to approve." : r.status === "refused" ? r.reason : r.message);
  if (old?.by_hand) {
    const r = await session.send({ kind: "set_values", edits: Object.entries(facts).map(([field, value]) => ({ address: old.id, field, value })), at_yr: 0 });
    if (r.status === "applied") ws.revision += 1;
    return say(r);
  }
  const address = `${system}/pass:@star-${Date.now().toString(36)}`;
  const r = await session.send({ kind: "write", op: "make_thing", ask: { address, level: "passing-star", facts: { ...facts, ...(old ? { "passing.instead_of": old.id } : {}) } } });
  if (r.status === "applied") ws.noteApplied({ address, field: PRESENCE, before: { value: null, display: "no such star" }, after: { value: [address], display: "a passing star" }, event_id: r.event_id });
  return say(r);
}
