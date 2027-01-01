// Consoles (CN1, handover/packages/CN1-consoles.md): what each role keeps on its screen. A send comes and goes; a thing
// put on a console stays there as a tab until the GM takes it off. An entry is a postcard, or a tag: everything that
// wears the tag, which keeps filling as more is tagged.
//
// A console says where a thing goes, never who knows of it. Every entry is checked against what its role knows (the
// kernel's `scene` for its audience, through `forAudience`) each time it leaves the GM's machine; whatever the role has
// not been told of waits for the GM, by name, and its role hears nothing of it.
import { sendOf, type Shown, type ShownPlace } from "./seat.ts";
import { forAudience, maySee, type Formerly, type Look, type WorksOf } from "./players-see.ts";
import { subjectName } from "./player-scene.ts";
import { tagLabel, type TagsRead } from "./tags.ts";
import { travelOnScreens } from "./travelogue.ts";
import type { Card } from "./bookmark.ts";

export const CONSOLES_SCHEMA = "sse.consoles/1";

/** Whose console: every role's, or one role's (a seat id). */
export type ConsoleOf = "everyone" | (string & {});

export interface ConsoleItem {
  id: string;
  to: ConsoleOf;
  /** A postcard, by its id, or a tag, by its id: one or the other. */
  postcard?: string;
  tag?: string;
  /** On everyone's console but these roles'. */
  except?: string[];
}
export interface Consoles {
  schema: typeof CONSOLES_SCHEMA;
  items: ConsoleItem[];
  /** What the example table added (shell run/example-table.ts), so that it and nothing else can be cleared. */
  example?: { roles: string[]; cards: string[]; pages: string[]; items: string[]; tags: string[]; told: string[] };
}

export const emptyConsoles = (): Consoles => ({ schema: CONSOLES_SCHEMA, items: [] });

/** Put a postcard or a tag on a console. One already there is left as it is. */
export function putOn(c: Consoles, to: ConsoleOf, what: { postcard: string } | { tag: string }): Consoles {
  const is = (i: ConsoleItem) => i.to === to && ("tag" in what ? i.tag === what.tag : i.postcard === what.postcard);
  if (c.items.some(is)) return c;
  const n = Math.max(0, ...c.items.map((i) => Number(/^e(\d+)$/.exec(i.id)?.[1] ?? 0)));
  return { ...c, items: [...c.items, { id: `e${n + 1}`, to, ...what }] };
}
export function takeOff(c: Consoles, id: string): Consoles {
  return { ...c, items: c.items.filter((i) => i.id !== id) };
}
/** Everyone but these: an entry on everyone's console left off some roles'. */
export function keepFrom(c: Consoles, id: string, roles: readonly string[]): Consoles {
  return {
    ...c,
    items: c.items.map((i) => {
      if (i.id !== id || i.to !== "everyone") return i;
      const { except: _was, ...rest } = i;
      return roles.length ? { ...rest, except: [...new Set(roles)] } : rest;
    }),
  };
}
/** The entries on one role's console: its own first, then everyone's. */
export function onConsole(c: Consoles, role: string): ConsoleItem[] {
  return [...c.items.filter((i) => i.to === role), ...c.items.filter((i) => i.to === "everyone" && !i.except?.includes(role))];
}

/** Consoles read from a save: what is not an entry is dropped, never guessed at. */
export function consolesFrom(raw: unknown): Consoles {
  const r = raw as { schema?: unknown; items?: unknown } | null;
  if (!r || r.schema !== CONSOLES_SCHEMA || !Array.isArray(r.items)) return emptyConsoles();
  const str = (x: unknown): x is string => typeof x === "string" && !!x;
  const seen = new Set<string>();
  const ex = (r as { example?: Record<string, unknown> }).example;
  const ids = (k: string) => (Array.isArray(ex?.[k]) ? (ex[k] as unknown[]).filter(str) : []);
  return {
    ...(ex && typeof ex === "object" ? { example: { roles: ids("roles"), cards: ids("cards"), pages: ids("pages"), items: ids("items"), tags: ids("tags"), told: ids("told") } } : {}),
    schema: CONSOLES_SCHEMA,
    items: r.items.flatMap((x: Partial<ConsoleItem> | null) => {
      if (!x || !str(x.id) || !str(x.to) || seen.has(x.id) || str(x.postcard) === str(x.tag)) return [];
      seen.add(x.id);
      const except = Array.isArray(x.except) ? x.except.filter(str) : [];
      return [{ id: x.id, to: x.to, ...(str(x.tag) ? { tag: x.tag } : { postcard: x.postcard! }), ...(except.length && x.to === "everyone" ? { except } : {}) }];
    }),
  };
}

/** One thing in a tag's list, as its role knows it. */
export interface ConsoleRow {
  address: string;
  name: string;
  /** The system it is in, by the name the role knows. */
  where?: string;
  /** Where a press on it goes. */
  shown?: Shown;
}
/** A tab as a players' screen gets it: a picture to open, or a tag's list. */
export interface ConsoleEntry {
  id: string;
  title: string;
  shown?: Shown;
  rows?: ConsoleRow[];
  /** How many more wear the tag than are listed. */
  more?: number;
}
/** Something on a console its role has not been told of. */
export interface Waiting {
  address: string;
  name: string;
}

/** The most things one tag's tab lists: past this it is a catalogue, not a tab. */
export const CONSOLE_ROWS = 200;

export interface ConsoleSources {
  bookmarks: readonly Card[];
  tags: TagsRead | null;
  look: Look;
  works?: WorksOf;
  formerly?: Formerly;
  /** Names the players' part or screen that draws a postcard's instrument (players-reach.ts `withReach`). */
  dress?: (s: Shown) => Shown;
}

/** What an entry comes to for one audience: its tab (null: nothing for them yet) and what waits. Null while it is being asked. */
export interface ForConsole {
  entry: ConsoleEntry | null;
  waiting: Waiting[];
}

const systemOf = (address: string): string => /^.*?\/sys:[^/]+/.exec(address)?.[0] ?? address;
const nameIn = (look: Look, audience: string, scope: string, address: string): string | null => {
  const s = look(audience, scope)?.subjects.find((x) => x.address === address);
  return s ? subjectName(s) : null;
};
const lastWord = (address: string) => address.slice(address.lastIndexOf("/") + 1).replace(/^[a-z]+:/, "").replace(/[-_]/g, " ");
const gmName = (src: ConsoleSources, address: string): string => src.tags?.things[address]?.name ?? nameIn(src.look, "gm", systemOf(address), address) ?? lastWord(address);

/** What a postcard goes to screens as: the card's whole record, and a travelogue that starts when it is opened. */
function cardShown(card: Card, dress: (s: Shown) => Shown): ShownPlace {
  const travel = travelOnScreens(card);
  return dress(sendOf(card, { title: card.name, ...(travel ? { travel, play: 1 } : {}) })) as ShownPlace;
}

function postcardFor(item: ConsoleItem, audience: string, src: ConsoleSources): ForConsole | null {
  const card = src.bookmarks.find((b) => b.id === item.postcard);
  if (!card) return { entry: null, waiting: [] };
  const sent = cardShown(card, src.dress ?? ((s) => s));
  const names = [...new Set([sent.scope, sent.selected, sent.world, sent.pose?.about].filter((a): a is string => !!a))];
  const may = names.map((a) => maySee(src.look, audience, sent.scope, a));
  if (may.includes(null)) return null;
  const waiting = names.filter((_, i) => may[i] === false).map((address) => ({ address, name: gmName(src, address) }));
  // All of it or none: a picture with its subject left out would only say that something was.
  if (waiting.length) return { entry: null, waiting };
  const got = forAudience(sent, audience, src.look, src.works, src.formerly);
  if (!got) return null;
  return { entry: "off" in got ? null : { id: item.id, title: card.name, shown: got }, waiting: [] };
}

function tagFor(item: ConsoleItem, audience: string, src: ConsoleSources): ForConsole | null {
  if (!src.tags) return null;
  const tag = item.tag!;
  const things = Object.entries(src.tags.things).flatMap(([address, t]) => (t.on.some((o) => o.tag === tag) ? [address] : []));
  const rows: ConsoleRow[] = [];
  const waiting: Waiting[] = [];
  let asking = false;
  for (const address of things) {
    const scope = systemOf(address);
    const here = src.look(audience, scope);
    if (!here) {
      asking = true;
      continue;
    }
    let name = nameIn(src.look, audience, scope, address);
    if (name === null && scope !== address) {
      // What sits deeper than its system's own scene is asked for by itself.
      if (!src.look(audience, address)) {
        asking = true;
        continue;
      }
      name = nameIn(src.look, audience, address, address);
    }
    if (name === null) {
      waiting.push({ address, name: gmName(src, address) });
      continue;
    }
    const where = scope !== address ? nameIn(src.look, audience, scope, scope) : null;
    const shown = /\/sys:/.test(address) ? forAudience({ scope, selected: address, title: name }, audience, src.look, src.works, src.formerly) : undefined;
    if (shown === null) asking = true;
    rows.push({ address, name, ...(where ? { where } : {}), ...(shown && "scope" in shown ? { shown } : {}) });
  }
  if (asking) return null;
  const by = (a: { name: string; address: string }, b: { name: string; address: string }) => a.name.localeCompare(b.name, "en") || (a.address < b.address ? -1 : 1);
  rows.sort(by);
  waiting.sort(by);
  // No tab until there is something on it: its name alone would say that something waits.
  if (!rows.length) return { entry: null, waiting };
  return { entry: { id: item.id, title: tagTitle(src.tags, tag), rows: rows.slice(0, CONSOLE_ROWS), ...(rows.length > CONSOLE_ROWS ? { more: rows.length - CONSOLE_ROWS } : {}) }, waiting };
}
const tagTitle = (r: TagsRead, tag: string) => {
  const t = tagLabel(r, tag);
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** One entry as one audience may have it, or null while what it knows is being asked. */
export function itemFor(item: ConsoleItem, audience: string, src: ConsoleSources): ForConsole | null {
  return item.tag ? tagFor(item, audience, src) : postcardFor(item, audience, src);
}

/** What an entry is called on the GM's own board. */
export function itemTitle(item: ConsoleItem, src: Pick<ConsoleSources, "bookmarks" | "tags">): string {
  if (item.tag) return src.tags ? tagTitle(src.tags, item.tag) : item.tag;
  return src.bookmarks.find((b) => b.id === item.postcard)?.name ?? "A postcard that has gone";
}

/**
 * Whose knowledge an entry waits on, and who is told when the GM says so. Everyone's is everyone's; but with a role left
 * out, telling everyone would tell that role too, so each of the others is told by itself, and a role that knows only
 * what everyone knows cannot be told apart from the one left out.
 */
export function audiencesOf(item: ConsoleItem, seats: readonly { id: string; audience: string }[]): string[] {
  if (item.to !== "everyone") return [seats.find((s) => s.id === item.to)?.audience ?? "everyone"];
  if (!item.except?.length) return ["everyone"];
  const kept = new Set(seats.filter((s) => item.except!.includes(s.id)).map((s) => s.audience));
  return [...new Set(seats.filter((s) => s.audience !== "gm" && s.audience !== "everyone" && !item.except!.includes(s.id)).map((s) => s.audience))].filter((a) => !kept.has(a));
}

/** The name of a tab and how many things on it its screen has not opened yet. `seen` holds `seenKeys` already opened. */
export const seenKeys = (e: ConsoleEntry): string[] => (e.rows ? [`${e.id}|${e.title}`, ...e.rows.map((r) => `${e.id}|${r.address}`)] : [`${e.id}|${e.title}`]);
export const isNew = (e: ConsoleEntry, seen: ReadonlySet<string>): boolean => seenKeys(e).some((k) => !seen.has(k));
