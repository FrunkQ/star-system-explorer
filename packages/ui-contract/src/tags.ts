// Tags on things, as the screens show and change them (TG10, handover/packages/TG10-tags-on-screen.md).
//
// A tag is a label: a pack's rule puts it on, or a flow's own tag block, or the GM does, and the GM always wins. The kernel's `tags_in` says what
// is on everything, why, and who knows; everything here is plain functions over that one read, so the card, Find, the
// map's lit marks and Your tags cannot disagree. No tag is ever an input to the physics that ships.
import type { Json } from "./json.ts";
import { knownAt } from "./known.ts";
import { publishedSaid, type PackDoc } from "./physics.ts";
import type { AppliedEdit, Workspace } from "./view.ts";
import type { IntentResult, ViewSession } from "./session.ts";
import { commitEdit, commitFields } from "./edit.ts";
import { say, sayFact, sayNumber as plainNumber } from "./figures.ts";
import { scaleClass } from "./handles.ts";
import { conditionIn, conditionOps, conditionWords, takesValue } from "./conditions.ts";
import { factRow } from "../../contracts/src/generated/facts.ts";
import { OWN_RULES, ownDeclarations, type OwnRule } from "./own-tag-rules.ts";
import { keptAt, withYours, YOURS, YOURS_PACK, yoursIn, type Kept } from "./making.ts";
import { stackPacks } from "./packs-edit.ts";
import { PACK_FORMAT } from "./pack-check.ts";
import { pushSlug } from "./push.ts";
import { aboutOf } from "./pack-label.ts";
import { isPicture } from "./brand.ts";

/** One tag on one thing. `flow` is the flow whose tag block put it on, and `at_s` the date it was run for. `tier` is the rung of the disclosure ladder it is known from; `set_tier` when the GM chose it. `told`: the roles told of it (true) or kept from it (false), whatever the rest know. */
export interface TagOn { tag: string; by: "gm" | "rule" | "flow"; rule?: string; flow?: string; at_s?: number; /** SI units of the number a flow went by. */ dim?: string; why?: { field: string; value: Json }[]; tier: string; set_tier?: true; told?: Record<string, boolean> }
export interface TagThing { name?: string; on: TagOn[]; held?: string[] }
/** What a tag or a group carries besides its colour, by kind (TG16): `image` today, open to more. A group's are its tags' until one has its own. */
export type Carries = Record<string, string>;
export interface TagGroup { id: string; label: string; about?: string; colour?: string; carries?: Carries; applies_to?: string[]; exclusive?: boolean; pack: string }
export interface TagDecl { id: string; label: string; about?: string; why?: string; group?: string; source?: string; tier?: string; colour?: string; carries?: Carries; gone?: boolean; pack: string }
/** The kernel's `tags_in`: every tag on every thing, and every tag and group declared. */
export interface TagsRead {
  things: Record<string, TagThing>;
  tags: TagDecl[];
  groups: TagGroup[];
  tiers: string[];
  /** The pictures the tags name, by what names them (`asset:<id>`, `builtin:<id>`): filled in by whoever holds them, never by the kernel. */
  images?: Record<string, TagPicture>;
  /** The same read with the groups that are turned off in it, where any is (`shownTags`). */
  whole?: TagsRead;
}
/** A picture ready to draw: a flag, a company's symbol. */
export interface TagPicture {
  src: string;
  /** A light mark for a dark ground (the built-in ones): drawn in the page's ink. */
  mono?: boolean;
}
/** What is lit on the map: one tag, or every tag of a group, each in its own colour. */
export type LitTags = { tag: string } | { group: string };

/** The pack the kernel names for the campaign's own tags, made by typing them. */
export const CAMPAIGN_TAGS = "campaign";
export const tagField = (tag: string) => `tag.${tag}`;
export const tierField = (tag: string) => `observe.tag_tier.${tag}`;

/** A tag's id as words, where nothing declares it: "faction.red-syndicate" reads "red syndicate". */
export const plainTag = (id: string): string => id.slice(id.lastIndexOf(".") + 1).replace(/[-_]+/g, " ").trim() || id;
export const declOf = (r: TagsRead, tag: string): TagDecl | undefined => r.tags.find((t) => t.id === tag);
export const tagLabel = (r: TagsRead, tag: string): string => declOf(r, tag)?.label ?? plainTag(tag);
export function groupOf(r: TagsRead, tag: string): TagGroup | undefined {
  const g = declOf(r, tag)?.group ?? (tag.includes(".") ? tag.slice(0, tag.indexOf(".")) : undefined);
  return g === undefined ? undefined : r.groups.find((x) => x.id === g);
}

/** Colours for tags nobody has coloured: far apart, and readable on paper and at night. */
export const TAG_PALETTE = ["#c0392b", "#2d64a0", "#2f8f83", "#d08a1d", "#8e5bb0", "#6b7f3a", "#b8487a", "#3b8fbf", "#a0522d", "#5b6b7a", "#7a6ff0", "#1f9d55"] as const;
/** A tag whose own words name a colour starts in it: "Red Syndicate" is never the blue one. */
const NAMED: readonly (readonly [RegExp, (typeof TAG_PALETTE)[number]])[] = [
  [/\b(red|crimson|scarlet)\b/i, "#c0392b"],
  [/\b(blue|navy|azure)\b/i, "#2d64a0"],
  [/\b(green|emerald|jade)\b/i, "#1f9d55"],
  [/\b(teal|cyan|turquoise)\b/i, "#2f8f83"],
  [/\b(gold|golden|yellow|orange|amber)\b/i, "#d08a1d"],
  [/\b(purple|violet)\b/i, "#8e5bb0"],
  [/\b(pink|rose|magenta)\b/i, "#b8487a"],
  [/\b(brown|rust|copper|bronze)\b/i, "#a0522d"],
  [/\b(gr[ae]y|silver|iron)\b/i, "#5b6b7a"],
];
/** A colour as a tag may give it. A pack is somebody else's file and this goes into a style: a hex colour or nothing. */
const hex = (c: string | undefined): string | undefined => (c && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(c) ? c : undefined);
/** What a tag carries of one kind: its own, else its group's (TG16). Any kind: "image", or one a pack or a GM made up. */
export const carried = (r: TagsRead, tag: string, kind: string): string | undefined => declOf(r, tag)?.carries?.[kind] ?? groupOf(r, tag)?.carries?.[kind];
/** The kind a picture is carried under. */
export const TAG_IMAGE = "image";
/** The picture something carries, where it is one and is to hand. A pack may give a small picture of its own in place of a name for one. */
export function refPicture(r: TagsRead, ref: string | undefined): TagPicture | undefined {
  if (!ref) return undefined;
  const p = ref.startsWith("data:") ? { src: ref } : r.images?.[ref];
  return p && isPicture(p.src) ? p : undefined;
}
/** A tag's picture (a flag, a company's symbol): its own, else its group's. Beside `tagColour`, all a screen needs to draw a tag. */
export const tagImage = (r: TagsRead, tag: string): TagPicture | undefined => refPicture(r, carried(r, tag, TAG_IMAGE));
/** What a category can keep quiet, for a cleaner view (TG16, Alex 1 Jan 2027). It is a look and no secret: who knows a tag is settled elsewhere. */
export const TAG_MUTES = ["names", "colours", "images"] as const;
export type TagMute = (typeof TAG_MUTES)[number];
/** The kind a category's mutes are carried under: the muted ones with a space between, or "none" over a pack's. */
export const TAG_MUTE = "mute";
export const mutesIn = (said: string | undefined): ReadonlySet<TagMute> => new Set(TAG_MUTES.filter((m) => said?.split(" ").includes(m)));
/** What a tag keeps quiet on the map and on players' cards: its category's. */
export const tagMutes = (r: TagsRead, tag: string): ReadonlySet<TagMute> => mutesIn(carried(r, tag, TAG_MUTE));
/** Say all a category mutes; what is left out shows again. */
export async function muteGroup(s: ViewSession, g: TagGroup, muted: ReadonlySet<TagMute>): Promise<string | null> {
  const said = TAG_MUTES.filter((m) => muted.has(m)).join(" ");
  // A pack's category may come with something muted, so nothing muted has to be said there.
  const r = await s.editTagGroup({ id: g.id, carries: { [TAG_MUTE]: said || (g.pack === CAMPAIGN_TAGS ? "" : "none") } });
  return r.ok ? null : r.message;
}
/** The kind a group turned off is marked under: it appears nowhere, and nothing else changes (TG16, Alex 1 Jan 2027). */
export const TAG_OFF = "off";
export const groupOff = (g: Pick<TagGroup, "carries"> | undefined): boolean => g?.carries?.[TAG_OFF] === "yes";
/** Show a group of tags in this world again, or put it out of sight everywhere. */
export async function turnGroup(s: ViewSession, g: TagGroup, on: boolean): Promise<string | null> {
  // A pack's group may come turned off, so "no" has to be said there.
  const r = await s.editTagGroup({ id: g.id, carries: { [TAG_OFF]: on ? (g.pack === CAMPAIGN_TAGS ? "" : "no") : "yes" } });
  return r.ok ? null : r.message;
}
export const wholeRead = (r: TagsRead): TagsRead => r.whole ?? r;
/** A read as every screen takes it: nothing of a group that is turned off. Only what is shown: the tags stay on things,
 * in the kernel, where a flow that starts on one still finds it. */
export function shownTags(r: TagsRead): TagsRead {
  if (!r.groups.some(groupOff)) return r;
  const off = (tag: string) => groupOff(groupOf(r, tag));
  const things = Object.entries(r.things).flatMap(([a, t]): [string, TagThing][] => {
    const on = t.on.filter((x) => !off(x.tag));
    const held = t.held?.filter((x) => !off(x));
    const { held: _, ...rest } = t;
    return on.length || held?.length ? [[a, { ...rest, on, ...(held?.length ? { held } : {}) }]] : [];
  });
  return { ...r, things: Object.fromEntries(things), tags: r.tags.filter((t) => !off(t.id)), groups: r.groups.filter((g) => !groupOff(g)), whole: r };
}
/** Whether what is lit is still to be seen: its group may have been turned off since. */
export const canLight = (r: TagsRead, lit: LitTags): boolean => !r.whole || ("group" in lit ? r.groups.some((g) => g.id === lit.group) : !groupOff(groupOf(r.whole, lit.tag)));
/** Every picture the tags of a read name that has to be fetched. */
export const imageRefs = (r: Pick<TagsRead, "tags" | "groups">): string[] => [...new Set([...r.tags, ...r.groups].flatMap((x) => x.carries?.[TAG_IMAGE] ?? []).filter((x) => !x.startsWith("data:")))];

/** A tag's colour: its own, else the one its group gives all its tags (TG16), else its place among its group's tags, so
 * two tags of a group nobody coloured never share one until the palette runs out. */
export function tagColour(r: TagsRead, tag: string): string {
  const own = hex(declOf(r, tag)?.colour);
  if (own) return own;
  const given = hex(groupOf(r, tag)?.colour);
  if (given) return given;
  const g = groupOf(r, tag)?.id;
  const kin = r.tags.filter((t) => groupOf(r, t.id)?.id === g).map((t) => t.id).sort();
  const taken = new Set<string>(kin.flatMap((id) => hex(declOf(r, id)?.colour)?.toLowerCase() ?? []));
  const named = new Map<string, string>();
  for (const id of kin) {
    const c = hex(declOf(r, id)?.colour) ? undefined : NAMED.find(([re]) => re.test(tagLabel(r, id)))?.[1];
    if (c && !taken.has(c)) (taken.add(c), named.set(id, c));
  }
  if (named.has(tag)) return named.get(tag)!;
  const free = TAG_PALETTE.filter((c) => !taken.has(c));
  const from = free.length ? free : TAG_PALETTE;
  const i = kin.filter((id) => !hex(declOf(r, id)?.colour) && !named.has(id)).indexOf(tag);
  return from[(i < 0 ? [...tag].reduce((n, c) => n + c.charCodeAt(0), 0) : i) % from.length]!;
}

/** Who knows a tag, in the card's three words. */
export type TagKnown = "gm" | "all" | "pack";
export const tierOf = (r: TagsRead, k: TagKnown): string | null => (k === "pack" ? null : k === "gm" ? r.tiers.at(-1)! : r.tiers[0]!);
export function knownWords(r: TagsRead, t: Pick<TagOn, "tier">): string {
  const i = r.tiers.indexOf(t.tier);
  return i < 0 || i === r.tiers.length - 1 ? "only you" : i === 0 ? "everyone" : `players who have it ${t.tier}`;
}

/** The facts a rule read, in the reader's units: "rotation period 44 days". */
export function tagWhyWords(why: TagOn["why"], cls = "", dim?: string): string {
  return (why ?? [])
    .flatMap((w) => {
      if (w.value === null || typeof w.value === "object") return [];
      const v = w.value;
      return [`${factWords(w.field)}: ${typeof v === "number" ? (dim ? publishedSaid(w.field, { value: v, dim }, cls) : sayValue(w.field, v, cls)) : v === true ? "yes" : v === false ? "no" : v}`];
    })
    .join(", ");
}
/** A fact's name in a sentence: the first of what the table says of it. */
const factWords = (field: string): string => (conditionWords(field) ?? plainTag(field)).split(/[;(]/)[0]!.trim();
/** A rule's number in the reader's units; an angle in degrees. */
function sayValue(field: string, v: number, cls = ""): string {
  const unit = factRow(field.replace(/^parent\./, ""))?.unit ?? "1";
  if (unit === "rad") return say(v, "angle").text;
  // Said as a card says it: a mass in Earths on a world, in Jupiters on a giant.
  return sayFact({ field: field.replace(/^(?:parent\.)?(?:body|planet)\./, ""), value: v, unit, source: "derived" }, cls || scaleClass("planet", unit === "kg" ? v : undefined))?.text ?? plainNumber(v);
}
/** A rule of the GM's own in words: "mass is above 5 M⊕". */
export function ruleWords(when: unknown): string {
  const c = conditionIn(when);
  if (!c) return "a condition written by hand";
  return c.rows
    .map((x) => {
      const n = x.value === "" ? NaN : Number(x.value);
      const v = takesValue(x) && Number.isFinite(n) && factRow(x.field.replace(/^parent\./, ""))?.shape === "number" ? sayValue(x.field, n) : x.value;
      const what = x.field === "class" ? "class" : x.field === "tag" ? "tag" : factWords(x.field);
      return `${what} ${conditionOps(x.field).find(([op]) => op === x.op)?.[1] ?? x.op} ${v}`.trim();
    })
    .join(c.join === "all" ? ", and " : ", or ");
}

/** How many things in the read carry each tag. */
export function tagCounts(r: TagsRead): Map<string, number> {
  const n = new Map<string, number>();
  for (const t of Object.values(r.things)) for (const x of t.on) n.set(x.tag, (n.get(x.tag) ?? 0) + 1);
  return n;
}

/** A read of the whole campaign cut down to one place and what is in it. */
export const tagsWithin = (r: TagsRead, scope: string): TagsRead => ({ ...r, things: Object.fromEntries(Object.entries(r.things).filter(([a]) => a === scope || a.startsWith(`${scope}/`))) });

/** What Find matches a thing's tags by: the id, the words, and its group with it, so "#red", "#faction" both find it. */
export function findWords(r: TagsRead, address: string): string[] {
  return (r.things[address]?.on ?? []).flatMap(({ tag }) => {
    const l = tagLabel(r, tag);
    const g = groupOf(r, tag);
    return [tag, l, ...l.split(/\s+/).slice(1), ...(g ? [`${g.label}/${l}`] : [])];
  });
}

export interface TagOffer { id: string; label: string; group?: string; count: number; colour: string }
/** Tags on offer for a thing as the GM types: not on it, not taken off the list, and any it holds off comes back by
 * its own button. Those used most come first. */
export function offers(r: TagsRead, address: string, typed: string, most = 8): TagOffer[] {
  const q = typed.trim().replace(/^#/, "").toLowerCase();
  const on = new Set([...(r.things[address]?.on.map((x) => x.tag) ?? []), ...(r.things[address]?.held ?? [])]);
  const n = tagCounts(r);
  return r.tags
    .filter((t) => !on.has(t.id) && !t.gone && t.source !== "derived")
    .map((t) => ({ id: t.id, label: t.label, colour: tagColour(r, t.id), count: n.get(t.id) ?? 0, ...(groupOf(r, t.id) ? { group: groupOf(r, t.id)!.label } : {}) }))
    .filter((t) => !q || t.label.toLowerCase().includes(q) || (t.group?.toLowerCase().includes(q) ?? false))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, most);
}

/** The words typed as an id a field may be named after: plain lower-case letters, accents dropped; its group in front.
 * Words with none of those (another alphabet) take a number instead: the label keeps them as typed. */
const slug = (words: string) => words.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
export function newTagId(r: TagsRead, label: string, group?: string): string {
  const base = `${group ? `${group}.` : ""}${slug(label) || "tag"}`;
  const taken = new Set(wholeRead(r).tags.map((t) => t.id));
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    if (!taken.has(id)) return id;
  }
}
/** A group by the words typed for it: the one of that name, or a new one's id. */
export function groupAsk(r: TagsRead, words: string): { group: string; group_label?: string } | null {
  const w = words.trim();
  if (!w) return null;
  const have = wholeRead(r).groups.find((g) => g.label.toLowerCase() === w.toLowerCase());
  if (have) return { group: have.id };
  const base = slug(w) || "group";
  // "trade" is kept for the economy pack (kernel tags.rs).
  const taken = new Set([...wholeRead(r).groups.map((g) => g.id), "trade"]);
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return { group: id, group_label: w };
}
/** The tag already called this, ignoring case, in that group where one is said. */
export const sameTag = (r: TagsRead, label: string, group?: string): TagDecl | undefined => r.tags.find((t) => t.label.toLowerCase() === label.trim().replace(/^#/, "").toLowerCase() && (!group || groupOf(r, t.id)?.id === group));

// ------------------------------------------------------------ what a press does

const whyNot = (r: IntentResult): string | null => (r.status === "applied" ? null : r.status === "refused" ? r.reason : r.status === "error" ? r.message : "It is waiting for approval");
const onWords = (v: Json) => (v === true ? "on" : v === false ? "held off" : "left to its rule");

/** What the GM has said of a tag on a thing: on, held off, or nothing. */
export function saidOf(r: TagsRead, address: string, tag: string): true | false | null {
  const t = r.things[address];
  return t?.on.some((x) => x.tag === tag && x.by === "gm") ? true : t?.held?.includes(tag) ? false : null;
}

/** Put a tag on, hold it off, or leave it to its rule: one edit, one Undo. */
export async function setTag(s: ViewSession, ws: Workspace, r: TagsRead, address: string, tag: string, value: true | false | null): Promise<string | null> {
  const before = saidOf(r, address, tag);
  const l = tagLabel(r, tag);
  return whyNot(await commitEdit(s, ws, { address, field: tagField(tag), value, display: `${l} ${onWords(value)}`, before: { value: before, display: `${l} ${onWords(before)}` } }));
}

/** A tag typed on a card: the one of that name, or a new one of the campaign's own. */
export async function typeTag(s: ViewSession, ws: Workspace, r: TagsRead, address: string, words: string, group = ""): Promise<string | null> {
  const label = words.trim().replace(/^#+/, "").trim();
  if (!label) return "Type a tag's name first";
  if (label.length > 64) return "A tag's name is 64 letters at most";
  const g = groupAsk(r, group);
  const have = sameTag(r, label, g?.group) ?? sameTag(wholeRead(r), label, g?.group);
  const unseen = groupOf(wholeRead(r), have?.id ?? "") ?? wholeRead(r).groups.find((x) => x.id === g?.group);
  if (groupOff(unseen)) return `${unseen!.label} is turned off in this world: tick it in Your tags first`;
  if (have?.source === "derived") return `${have.label} is worked out by a pack from the world's facts: give yours another name`;
  const id = have?.id ?? newTagId(r, label, g?.group);
  if (!have || have.gone) {
    // Its colour is settled as it is made, so a tag added later never changes the ones on the map. In a group that has
    // a colour it takes none: it is the group's until the GM gives it its own.
    const decl: TagDecl = { id, label, pack: CAMPAIGN_TAGS, ...(g ? { group: g.group } : {}) };
    const colour = tagColour({ ...r, tags: [...r.tags, decl], groups: g?.group_label ? [...r.groups, { id: g.group, label: g.group_label, pack: CAMPAIGN_TAGS }] : r.groups }, id);
    const made = await s.editTag({ id, label: have?.label ?? label, gone: false, ...(have ? {} : { ...(hex(r.groups.find((x) => x.id === g?.group)?.colour) ? {} : { colour }), ...(g ?? {}) }) });
    if (!made.ok) return made.message;
  }
  return setTag(s, ws, r, address, id, true);
}

/**
 * The tag a flow's block is to put on, by the words typed for it: the one of that name whoever declares it, or a new
 * one of the campaign's own.
 */
export async function tagForFlow(s: ViewSession, r: TagsRead, words: string): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const label = words.trim().replace(/^#+/, "").trim();
  if (!label) return { ok: false, message: "Type a tag's name first" };
  if (label.length > 64) return { ok: false, message: "A tag's name is 64 letters at most" };
  // A group turned off in this world is off for the eye only: a flow still puts its tags on.
  const all = wholeRead(r);
  const have = all.tags.find((t) => t.id === label) ?? sameTag(all, label);
  if (have && !have.gone) return { ok: true, id: have.id };
  const id = have?.id ?? newTagId(r, label);
  const made = await s.editTag({ id, label: have?.label ?? label, gone: false, ...(have ? {} : { colour: tagColour({ ...r, tags: [...r.tags, { id, label, pack: CAMPAIGN_TAGS }] }, id) }) });
  return made.ok ? { ok: true, id } : made;
}

/** What is dressed: one tag, or every tag of a group that has nothing of its own. */
export type Dressed = { tag: string } | { group: string };
/** Give a tag or a group a colour or a picture; an empty text goes back to what is under it (the group's, the pack's). */
export async function dressTag(s: ViewSession, of: Dressed, look: { colour?: string; image?: string }): Promise<string | null> {
  const change = { ...(look.colour !== undefined ? { colour: look.colour } : {}), ...(look.image !== undefined ? { carries: { [TAG_IMAGE]: look.image } } : {}) };
  const r = "tag" in of ? await s.editTag({ id: of.tag, ...change }) : await s.editTagGroup({ id: of.group, ...change });
  return r.ok ? null : r.message;
}
/** What a pack itself gives one of its tags or groups, before the GM dressed it. */
export function packLook(packs: readonly PackDoc[], of: Dressed): { colour?: string; carries?: Carries } {
  const kind = "tag" in of ? "tags" : "groups";
  const id = "tag" in of ? of.tag : of.group;
  const all = packs.flatMap((p) => (p.provides as { other?: { tags?: Partial<Record<"tags" | "groups", { id: string; colour?: string; carries?: Carries }[]>> } } | undefined)?.other?.tags?.[kind] ?? []);
  return all.filter((x) => x.id === id).at(-1) ?? {};
}

/** Who knows a tag on this one thing. */
export async function setTagKnown(s: ViewSession, ws: Workspace, r: TagsRead, address: string, on: TagOn, k: TagKnown): Promise<string | null> {
  const value = tierOf(r, k);
  // This is for all of them, so a word to one role before it is taken back.
  for (const who of Object.keys(on.told ?? {})) {
    const no = whyNot(await s.send({ kind: "set_known", address, audience: who, field: `tag.${on.tag}`, landmark: null, scope: "this", ...knownAt(ws) }));
    if (no) return no;
  }
  const before = on.set_tier ? on.tier : null;
  if (value === before) return null;
  const l = tagLabel(r, on.tag);
  return whyNot(await commitEdit(s, ws, { address, field: tierField(on.tag), value, display: `${l} known to ${k === "all" ? "everyone" : k === "gm" ? "only you" : "as the pack says"}`, before: { value: before, display: `${l} known to ${knownWords(r, on)}` } }));
}

/** One role at the table and whether it sees a tag on one thing. `told` is the GM's word to that role alone. */
export interface TagRole { audience: string; label: string; sees: boolean; told?: boolean }

/** The roles at the table, for one tag on one thing; none when everybody shares one screen. */
export async function tagRoles(s: ViewSession, ws: Workspace, address: string, on: TagOn): Promise<TagRole[]> {
  const r = await s.knownTo(address, `tag.${on.tag}`, BigInt(knownAt(ws).at_s));
  if (!r.ok) return [];
  return r.value.audiences
    .filter((a) => a.audience !== "everyone")
    .map((a) => ({ audience: a.audience, label: a.label, sees: a.landmark === "known", ...(on.told && a.audience in on.told ? { told: on.told[a.audience]! } : {}) }));
}

/** Tell one role of a tag, or keep it from them; a role with a word of its own already goes back to what the rest know. */
export async function tellRole(s: ViewSession, ws: Workspace, address: string, on: TagOn, role: TagRole): Promise<string | null> {
  const landmark = role.told !== undefined ? null : role.sees ? "gm_only" : "known";
  return whyNot(await s.send({ kind: "set_known", address, audience: role.audience, field: `tag.${on.tag}`, landmark, scope: "this", ...knownAt(ws) }));
}

/** Take one of the campaign's own tags off everything and off the list. The things go in one Undo. */
export async function removeTag(s: ViewSession, ws: Workspace, r: TagsRead, tag: string): Promise<string | null> {
  const on = Object.keys(r.things).filter((a) => saidOf(r, a, tag) !== null);
  if (on.length) {
    const l = tagLabel(r, tag);
    const why = whyNot(await commitFields(s, ws, { address: on[0]!, edits: on.map((address) => ({ address, field: tagField(tag), value: null, before: saidOf(r, address, tag) })), display: `${l} taken off ${on.length}`, before_display: `${l} on ${on.length}` }));
    if (why) return why;
  }
  const g = await s.editTag({ id: tag, gone: true });
  return g.ok ? null : g.message;
}

// ------------------------------------------------------------ lit on the map

export interface LitMarks {
  /** What is lit, in words, for the key. */
  title: string;
  /** The key: each tag with its colour and how many carry it. */
  key: { tag: string; label: string; colour: string; picture?: TagPicture; count: number }[];
  /** Colours by address, in the key's order. */
  marks: Map<string, string[]>;
  /** What stands beside each mark, by address, in the key's order: a tag's picture, its name, or both. */
  badges: Map<string, LitBadge[]>;
}
/** A tag beside a mark on the map, less what its category mutes. */
export interface LitBadge { tag: string; picture?: TagPicture; name?: string }
export const sameLit = (a: LitTags | null | undefined, b: LitTags | null | undefined): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Everything a lit tag or group marks, each in its tag's own colour. */
export function litMarks(r: TagsRead, lit: LitTags): LitMarks {
  const want = (tag: string) => ("tag" in lit ? tag === lit.tag : groupOf(r, tag)?.id === lit.group);
  const n = tagCounts(r);
  const key = [...n.keys()].filter(want).map((tag) => ({ tag, label: tagLabel(r, tag), colour: tagColour(r, tag), ...(tagImage(r, tag) ? { picture: tagImage(r, tag)! } : {}), count: n.get(tag)! })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const marks = new Map<string, string[]>();
  const badges = new Map<string, LitBadge[]>();
  const quiet = new Map(key.map((k) => [k.tag, tagMutes(r, k.tag)]));
  for (const [a, t] of Object.entries(r.things)) {
    const on = key.filter((k) => t.on.some((x) => x.tag === k.tag));
    // Two tags that wear their group's colour are one ring.
    const c = new Set(on.filter((k) => !quiet.get(k.tag)!.has("colours")).map((k) => k.colour));
    if (c.size) marks.set(a, [...c]);
    const b = distinct(on.map((k) => ({ tag: k.tag, ...(k.picture && !quiet.get(k.tag)!.has("images") ? { picture: k.picture } : {}), ...(quiet.get(k.tag)!.has("names") ? {} : { name: k.label }) })));
    if (b.length) badges.set(a, b);
  }
  return { title: "tag" in lit ? tagLabel(r, lit.tag) : (r.groups.find((g) => g.id === lit.group)?.label ?? lit.group), key, marks, badges };
}
/** Those that say something, each once: tags that share a picture and have their names muted are one picture. */
const distinct = (l: readonly LitBadge[]): LitBadge[] => l.filter((x, i) => (x.picture || x.name) && l.findIndex((y) => y.name === x.name && y.picture?.src === x.picture?.src) === i);

/** The same a level up: each system has beside it the tags of everything in it, for the map of systems. */
export function badgesOfSystems(m: LitMarks, systems: readonly string[]): Map<string, LitBadge[]> {
  const out = new Map<string, LitBadge[]>();
  const order = m.key.map((k) => k.tag);
  for (const s of systems) {
    const all = [...m.badges].filter(([a]) => a === s || a.startsWith(`${s}/`)).flatMap(([, l]) => l);
    const b = distinct(all.sort((x, y) => order.indexOf(x.tag) - order.indexOf(y.tag)));
    if (b.length) out.set(s, b);
  }
  return out;
}

/** The same marks a level up: each system coloured by everything in it, for the map of systems. */
export function litSystems(m: LitMarks, systems: readonly string[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const s of systems) {
    const c = new Set<string>();
    for (const [a, l] of m.marks) if (a === s || a.startsWith(`${s}/`)) for (const x of l) c.add(x);
    if (c.size) out.set(s, m.key.map((k) => k.colour).filter((x, i, all) => c.has(x) && all.indexOf(x) === i));
  }
  return out;
}

/** The groups that have a tag on something, with how many things carry one: what "Light up" offers. */
export function litChoices(r: TagsRead): { group: string; label: string; count: number }[] {
  const n = new Map<string, number>();
  for (const t of Object.values(r.things)) for (const g of new Set(t.on.map((x) => groupOf(r, x.tag)?.id))) if (g) n.set(g, (n.get(g) ?? 0) + 1);
  return [...n].map(([group, count]) => ({ group, label: r.groups.find((g) => g.id === group)!.label, count })).sort((a, b) => a.label.localeCompare(b.label));
}

// ------------------------------------------------------------ automatic tags of the GM's own

export const ownRules = (added: readonly PackDoc[]): OwnRule[] => yoursIn(added, OWN_RULES) as unknown as OwnRule[];

/** Keep, change or (null) take away an automatic tag of the GM's own: one change, one Undo. */
export async function keepRule(s: ViewSession, ws: Workspace, id: string, rule: OwnRule | null): Promise<string | null> {
  if (ws.branch) return "Keep the what-if or throw it away first";
  const added = s.stack().added as PackDoc[];
  const before = keptAt(added, OWN_RULES, id);
  if (!before && !rule) return "That automatic tag is gone already";
  const after: Kept | null = rule ? { at: before?.at ?? yoursIn(added, OWN_RULES).length, doc: rule as unknown as Kept["doc"] } : null;
  const why = await stackPacks(s, ws, withYours(added, OWN_RULES, id, after));
  if (why.status !== "applied") return whyNot(why);
  const said = (k: Kept | null) => ({ value: k as unknown as Json, display: k ? `${String(k.doc.label)}, automatic` : "no automatic tag" });
  ws.noteApplied({ address: `${YOURS_PACK}/${OWN_RULES}/${id}`, field: YOURS, before: said(before), after: said(after), event_id: why.event_id } as AppliedEdit);
  return null;
}

/** A pack's name as people know it. */
export const packName = (packs: readonly PackDoc[], id: string | undefined): string | undefined => {
  const p = packs.find((x) => x.id === id);
  return p ? (aboutOf(p).title ?? plainTag(p.id)) : undefined;
};

/** The campaign's own tags, and its automatic ones, as a pack to give to somebody else. */
export function tagsAsPack(read: TagsRead, rules: readonly OwnRule[], title: string): PackDoc {
  const r = wholeRead(read);
  const own = ownDeclarations(rules);
  // A pack is a file of its own, so a picture goes in it whole, not as a name only this campaign knows.
  const clean = <T extends { pack: string; carries?: Carries }>({ pack: _, carries, ...x }: T) => {
    const ref = carries?.[TAG_IMAGE];
    const picture = ref?.startsWith("asset:") ? refPicture(r, ref)?.src : ref;
    const { [TAG_IMAGE]: _ref, [TAG_OFF]: _off, ...rest } = carries ?? {};
    const all = { ...rest, ...(picture ? { [TAG_IMAGE]: picture } : {}) };
    return { ...x, ...(Object.keys(all).length ? { carries: all } : {}) } as unknown as Json;
  };
  const tags = r.tags.filter((t) => t.pack === CAMPAIGN_TAGS && !t.gone);
  const used = new Set(tags.map((t) => t.group).filter(Boolean));
  const groups = r.groups.filter((g) => used.has(g.id) && !own?.groups.some((x) => (x as { id: string }).id === g.id));
  const name = title.trim() || "My tags";
  return {
    format: PACK_FORMAT, id: `local.${pushSlug(name)}`, version: "1.0.0", kind: ["universe"], kernel_range: "^0.1", licence: "CC-BY-4.0",
    about: { title: name, summary: `Tags to put on worlds, ships and stations: ${[...tags.map((t) => t.label), ...rules.map((x) => x.label)].slice(0, 6).join(", ")}.` },
    provides: { other: { tags: { groups: [...groups.map(clean), ...(own?.groups ?? [])], tags: [...tags.map(clean), ...(own?.tags ?? [])] }, ...(rules.length ? { tag_rules: rules.map(({ id, tag, when, applies_to }) => ({ id, tag, when, ...(applies_to ? { applies_to } : {}) })) } : {}) } },
  } as unknown as PackDoc;
}
