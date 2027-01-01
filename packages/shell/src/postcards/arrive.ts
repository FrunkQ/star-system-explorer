// Going to a postcard's place from anywhere (Alex, 31 Dec 2026: "any you have in your SSE4, you should be able to click
// on to go to that point in time"). A pack's cards name the universe and the system they were taken in; here each is
// read as this campaign's own, its system said how to open where that has never been done, and what the card shows that
// the campaign does not hold yet is found, so the page can offer to put it there first. Nothing is written unasked.
import { ageYears, fliesAt, fliesLanding, GREGORIAN, weatherDay, addressSlug, layShips, missingWords, packDesigns, packGroups, packSystems, poisFromPlaces, PRESENCE, readPartsFile, reroot, sincePresent, spotBeside, universeOf, type Card, kindOfDesign, type DesignGroup, type Json, type PackDoc, type Postcard, type PointOfInterest, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";
import { stormOverhead, buildShape, everyPart, putSet, type BuildRecipe } from "../../../renderer/src/index.ts";

export const DESIGN = "construct.design";
/** The design on the Shipyard's stage that a pose looks at ("design:id#state"), if it looks at one. */
export const yardDesign = (about: string): string | null => /^design:([^#]+)/.exec(about)?.[1] ?? null;

const SAMPLE_SOL = "/sys:@sn-sol";

/** How to open a card's system: the app's own, or one a pack carries. */
export type Opens = { command: "sol" } | { command: "starter" | "pack_system"; id: string };

/** A card's record read in the campaign `universe`: a card of another universe's Sol or pack system is of this one's. */
export function cardHere(card: Card, universe: string, stack: readonly PackDoc[], starters: readonly string[]): Card {
  // The base set was made in the sample campaign, whose Sol had an id of its own.
  const b = card.scope.endsWith(SAMPLE_SOL) ? (JSON.parse(JSON.stringify(card).replaceAll(`${SAMPLE_SOL}/body:@`, "/sys:sol/body:").replaceAll(SAMPLE_SOL, "/sys:sol")) as Card) : card;
  const from = universeOf(b.scope);
  return from === universe || !howToOpen(b.scope, stack, starters) ? b : reroot(b, from, universe);
}

/** How a system that is not in the campaign yet is opened; null when nothing here carries it. */
export function howToOpen(scope: string, stack: readonly PackDoc[], starters: readonly string[]): Opens | null {
  const key = /^u:[^/]+\/sys:([^/]+)$/.exec(scope)?.[1];
  if (!key) return null;
  if (key === "sol" || scope.endsWith(SAMPLE_SOL)) return { command: "sol" };
  const same = (id: string) => id.replace(/_/g, "-") === key;
  const own = packSystems(stack).find((s) => same(s.id));
  if (own) return { command: "pack_system", id: own.id };
  const st = starters.find(same);
  return st ? { command: "starter", id: st } : null;
}

type Facts = Record<string, Record<string, Json>>;

/** What a card shows that the campaign does not hold: its ships, or the pack's set of built things it stands among. */
export type Lacks = { what: "ships"; names: string[] } | { what: "set"; group: DesignGroup };

const bare = (s: string) => s.toLowerCase().replace(/^the /, "").trim();
/** The thing of a pack's set that a card is named for: "Heron Station" by its name, "Radio tower and dam" by its first words. */
export function namedFor(card: { name: string }, group: DesignGroup): DesignGroup["things"][number] | undefined {
  const c = bare(card.name);
  return group.things.find((t) => bare(t.name) === c) ?? group.things.find((t) => c.startsWith(`${bare(t.name)} `));
}

// What the ships put down for a card are called: their pack and card, short enough that an address keeps both whole.
const short = (s: string) => addressSlug(s).slice(0, 18).replace(/-$/, "");
const packKey = (pack: string | null) => `card-${short(pack ?? "own")}-`;
const cardKey = (id: string, pack: string | null) => `${packKey(pack)}${addressSlug(pack && id.startsWith(`${pack}.`) ? id.slice(pack.length + 1) : id).slice(-18).replace(/^-/, "")}`;

/** A card's ships as they stand in the campaign: the ones its record names, else the ones put down for it before. */
function shipsHere(p: Postcard, b: Card, facts: Facts, pack: string | null): { about: string | null } | null {
  if (p.world.how !== "clip" || !p.world.ships) return { about: null };
  const { list } = p.world.ships;
  const first = list.find((s) => s.id === (p.world as { about?: string }).about) ?? list[0]!;
  const design = JSON.stringify(first.facts.find((f) => f.field === DESIGN)?.value ?? null);
  const is = (a: string | null | undefined) => !!a && JSON.stringify(facts[a]?.[DESIGN] ?? null) === design && design !== "null" && facts[a]?.name === first.name;
  if (is(b.selected)) return { about: null };
  const put = Object.keys(facts).find((a) => a.includes(`/ship:@${cardKey(p.id, pack)}-`) && is(a));
  return put ? { about: put } : null;
}

/** The record with its camera, its selection and the flight it rides moved from the ship it named to the one put down here. */
export function aboutShip(b: Card, ship: string | null): Card {
  if (!ship) return b;
  const was = b.pose?.about ?? b.selected;
  const move = (a: string | null | undefined) => (a === was ? ship : a);
  return { ...b, selected: move(b.selected) ?? null, ...(b.route ? { route: { ...b.route, ship: move(b.route.ship)! } } : {}), ...(b.pose ? { pose: { ...b.pose, about: move(b.pose.about)! } } : {}) } as Card;
}

const D = Math.PI / 180;
const metres = (a: { lat_deg: number; lon_deg: number }, b: { lat_deg: number; lon_deg: number }, R: number) => {
  const h = Math.sin(((b.lat_deg - a.lat_deg) * D) / 2) ** 2 + Math.cos(a.lat_deg * D) * Math.cos(b.lat_deg * D) * Math.sin(((b.lon_deg - a.lon_deg) * D) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
};
/** How far back from a thing the camera comes to a stop, and how high, for each metre it is wide; what one with no width of its own is taken for, m. */
const BACK = 2.4;
const HIGH = 1;
/** A tall thing counts as this share of its height across, so its top is in the picture. */
const TALL = 0.75;
const WIDE_M = 25;
/** Something this far off is another part of the place, not a lamp beside it, m. */
const APART_M = 200;

/** How big a thing of a set is, and which way it faces where it stands, for standing back from it. */
interface Seen {
  across_m: number;
  tall_m: number;
  faces_deg?: number | undefined;
}

async function seenAs(session: ViewSession, system: string, thing: DesignGroup["things"][number], at_s: bigint | null): Promise<Seen | null> {
  const stack = session.stack().base;
  const file = await readPartsFile();
  const d = [...packDesigns(stack).map((x) => x.design), ...(file?.designs ?? [])].find((x) => x.id === thing.design);
  if (!file || !d || !("build" in d.made)) return null;
  const { length_m, across_m } = buildShape(d.made.build as BuildRecipe, everyPart(file.palette, stack));
  // What is built on the ground stands on its end; a ship lies along it.
  const stands = kindOfDesign(d.class ?? "ship") === "site";
  const there = thing.peaks && at_s !== null ? await session.shipsAt?.({ at_s: sincePresent(at_s), system }) : null;
  const ship = there?.ok ? there.ships.ships.find((x) => x.ground && x.name.endsWith(` ${thing.name}`)) : undefined;
  return { across_m: Math.max(length_m, across_m), tall_m: (stands ? length_m : across_m) * (1 - (thing.buried ?? 0)), faces_deg: ship?.ground?.faces_deg };
}

/**
 * A card taken on the ground opens there, not on the map to choose a site from. It keeps no camera (its picture was
 * filmed), so it comes to a stop over the ground beside the thing it is named for, looking at it from the side the rest
 * of the set is on, wherever on this campaign's own ground that went down. One that hides among crags is looked at from
 * the side they leave open, the way it faces.
 */
function overThe(b: Card, places: readonly PointOfInterest[], p: Postcard, group: DesignGroup | undefined, R: number, seen: Seen | null): Card {
  if (!b.site || b.site.arrive || fliesAt(b)) return b;
  const thing = group && namedFor(p, group);
  const placeOf = (t: { name: string }) => places.find((q) => q.name?.endsWith(` ${t.name}`));
  const at = thing && placeOf(thing);
  if (!group || !thing || !at) return { ...b, site: { ...b.site, arrive: { height_m: 1.7 } } };
  const others = group.things.flatMap((t) => placeOf(t) ?? []).filter((q) => metres(at, q, R) > APART_M);
  const side = others.sort((x, y) => metres(at, x, R) - metres(at, y, R))[0] ?? { lat_deg: at.lat_deg - 0.01, lon_deg: at.lon_deg };
  const open = thing.peaks && seen?.faces_deg !== undefined ? seen.faces_deg * D : null;
  const [e, n] = open === null ? [(side.lon_deg - at.lon_deg) * Math.cos(at.lat_deg * D), side.lat_deg - at.lat_deg] : [Math.sin(open), Math.cos(open)];
  const far = Math.hypot(e, n) || 1;
  const wide = Math.max(thing.level_m ?? WIDE_M, (seen?.across_m ?? 0) / 2, (seen?.tall_m ?? 0) * TALL);
  const eye = spotBeside({ lat_deg: at.lat_deg, lon_deg: at.lon_deg }, R, (e / far) * wide * BACK, (n / far) * wide * BACK);
  const heading_deg = Math.round(((Math.atan2(-e, -n) / D) + 360) % 360);
  // At its middle, not its foot: a tower is as tall as it is far.
  const down = wide * HIGH - (seen?.tall_m ?? 0) / 2;
  return { ...b, site: { ...b.site, lat_deg: eye.lat_deg, lon_deg: eye.lon_deg, arrive: { height_m: Math.round(wide * HIGH), heading_deg, pitch_deg: -Math.round(Math.atan2(down, wide * BACK) / D) } } };
}

/**
 * TL8: where and when a pack's landing comes down in this campaign. Its ground is this campaign's own, so the craft goes
 * to the thing the set is measured from (its first: a pad), wherever that was put. A set that asks for a storm on its
 * way is landed at with the storm overhead: the climate's own next one from the card's date, looked for, never put there.
 */
async function downTo(session: ViewSession, b: Card, places: readonly PointOfInterest[], group: DesignGroup, R: number, at_s: bigint | null, birth_s: bigint | null): Promise<Card> {
  const pad = places.find((q) => q.name?.endsWith(` ${group.things[0]!.name}`));
  if (!pad || !b.site) return b;
  const site = { ...b.site, lat_deg: pad.lat_deg, lon_deg: pad.lon_deg };
  if (at_s === null || !group.setting?.includes("storm")) return { ...b, site };
  const days = await stormOverhead(session, { system: b.scope, body: (b.world ?? b.selected)!, day: weatherDay(at_s), radius_m: R }, site);
  if (days === null) return { ...b, site };
  const then = at_s + BigInt(Math.round(days * GREGORIAN.day_s));
  return { ...b, site, at_s: sincePresent(then), ...(birth_s !== null ? { at_yr: ageYears(then, birth_s) } : {}) };
}

export interface Arrival {
  /** The record to go to. */
  to: Card;
  /** What it shows that is not here yet; null when all of it is, or nothing here can put it down. */
  lacks: Lacks | null;
}

const radiusOf = (facts: Facts, world: string) => (typeof facts[world]?.["body.radius"] === "number" ? (facts[world]!["body.radius"] as number) : 6.4e6);

/** Where a card goes in this campaign, and what of it is missing. Its system is open (in the campaign) by now. */
export async function arrival(session: ViewSession, p: Postcard, b: Card, pack: string | null, at_s: bigint | null = null, birth_s: bigint | null = null): Promise<Arrival> {
  const r = await session.resolvedSystem(b.scope);
  if (!r.ok) return { to: b, lacks: null };
  const facts = r.result.facts as Facts;
  const ships = shipsHere(p, b, facts, pack);
  if (!ships) return { to: b, lacks: { what: "ships", names: (p.world as { ships: { list: { name: string }[] } }).ships.list.map((s) => s.name) } };
  const to = aboutShip(b, ships.about);
  const world = to.world ?? to.selected;
  if (!to.site || !world) return { to, lacks: null };
  const places = poisFromPlaces(facts, world);
  // The pack's own set of things for a world's ground, where none of it has been put down on this one.
  const group = packGroups(session.stack().base).find((g) => g.pack === pack && g.group.setting?.length)?.group;
  const thing = group && namedFor(p, group);
  const over = overThe(to, places, p, group, radiusOf(facts, world), thing ? await seenAs(session, to.scope, thing, at_s) : null);
  const down = !group || group.things.some((t) => places.some((q) => q.name?.endsWith(` ${t.name}`)));
  const at = group && down && fliesLanding(to) ? await downTo(session, to, places, group, radiusOf(facts, world), at_s, birth_s) : over;
  return { to: at, lacks: down ? null : { what: "set", group } };
}

/** Put what a card shows into the campaign, as one change that one Undo takes back; then where to go. */
export async function putThere(session: ViewSession, ws: Workspace, p: Postcard, b: Card, lacks: Lacks, at_s: bigint, pack: string | null, birth_s: bigint | null = null): Promise<{ ok: true; to: Card; note: string | null } | { ok: false; message: string }> {
  const r = await session.resolvedSystem(b.scope);
  if (!r.ok) return { ok: false, message: r.message };
  const facts = r.result.facts as Facts;
  if (lacks.what === "set") {
    const world = (b.world ?? b.selected)!;
    const done = await putSet(session, ws, {
      group: lacks.group,
      system: b.scope,
      world: { address: world, label: String(facts[world]?.name ?? "this world"), radius_m: radiusOf(facts, world) },
      at_s,
      at: { lat_deg: b.site!.lat_deg, lon_deg: b.site!.lon_deg },
      taken: poisFromPlaces(facts, world).map((q) => q.id.replace(/^@/, "")),
    });
    if (!done.ok) return done;
    return { ok: true, to: (await arrival(session, p, b, pack, at_s, birth_s)).to, note: null };
  }
  const w = p.world as Extract<Postcard["world"], { how: "clip" }>;
  const from = w.origin?.universe.id;
  const to = universeOf(b.scope);
  const worlds = new Map(Object.entries(w.origin?.nodes ?? {}).map(([id, a]) => [`@${id}`, from && from !== to ? reroot(a, from, to) : a]));
  // The ones put down for this pack's other cards are the same craft at another date: they make way.
  const others = Object.keys(facts).filter((a) => a.includes(`/ship:@${packKey(pack)}`) && facts[a]?.[DESIGN] !== undefined);
  const gone: string[] = [];
  for (const a of others) if ((await session.send({ kind: "withdraw", address: a, at_yr: 0 })).status === "applied") gone.push(a);
  // An address once used keeps its history, withdrawn or not, so a second go takes a new one.
  let turn = 1;
  const key = () => `${cardKey(p.id, pack)}-${turn}`;
  while (turn < 64 && (await session.history(`${b.scope}/ship:@${addressSlug(`${key()}-0`)}`)).length) turn++;
  const laid = await layShips(session, w.ships!, { system: b.scope, worlds, key: key() });
  if (typeof laid === "string") return { ok: false, message: laid };
  const made = [...laid.at.values()];
  const names = lacks.names.join(", ");
  const event = (await session.history(made[0]!)).at(-1) as { event_id?: string; id?: string } | undefined;
  ws.noteApplied({ address: made[0]!, field: PRESENCE, before: { value: null, display: "not here" }, after: { value: made as unknown as Json, display: names }, event_id: String(event?.event_id ?? event?.id ?? "") });
  const first = w.ships!.list.find((s) => s.id === w.about) ?? w.ships!.list[0]!;
  return { ok: true, to: aboutShip(b, laid.at.get(first.id) ?? null), note: missingWords(laid.missing) };
}

/** What the page asks, in words. */
export function lacksWords(p: Postcard, l: Lacks): { title: string; words: string; put: string } {
  if (l.what === "set") return { title: `${p.name} isn't in this campaign yet`, words: `This postcard shows part of the pack's “${l.group.name}”: ${l.group.about ?? `${l.group.things.length} things`}. Put it there first? Undo takes it all away again.`, put: "Put it there and go" };
  const n = l.names.length > 1 ? `${l.names.slice(0, -1).join(", ")} and ${l.names.at(-1)}` : l.names[0]!;
  const many = l.names.length > 1;
  return { title: `${n} ${many ? "aren't" : "isn't"} in this campaign yet`, words: `Put ${many ? "them" : "it"} there as on the postcard first? Undo takes ${many ? "them" : "it"} away again.`, put: `Put ${many ? "them" : "it"} there and go` };
}
