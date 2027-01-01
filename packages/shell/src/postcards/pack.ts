// Packing a campaign postcard for sending (design section 4 rule 1): the world goes as a clip of the bodies in frame
// and what they orbit, through what the maker's seat can see. A GM's campaign that has been shared goes "as the table
// sees it"; before that, as the GM sees it. Notes, secrets and Known-to records are never in a clip.
//
// A route card (travelogues TL7, design section 4) takes its route with it: the campaign's own flight as a clip of its
// one log beside the world clip, a flight held from a pack as that pack named as needed; a route that is neither cannot
// go, and Send says why.
import { besideable, campaignOf, clipThroughSeat, copyClip, goesInOrigin, knownAt, speaksOf, tableHides, type PlayerScene, routeForSending, shipsForCard, type FlightClip, type PackDoc, type PostcardOrigin, envelope, primaryOf, subtree, within, type Card, type Postcard, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
import { folderRead, packFolder } from "../rollcall/feed.ts";

/** The History of spaceflight pack opened from a `?spaceflight=` folder (not on the stack), by name and version. */
async function folderLogPack(): Promise<{ id: string; version: string } | null> {
  const folder = packFolder();
  const doc = folder ? ((await folderRead(folder)("pack.json")) as PackDoc | null) : null;
  return doc && typeof doc.id === "string" && typeof doc.version === "string" ? logPackOf([doc]) : null;
}

/** The pack in force whose flight logs the chart holds (the History of spaceflight), by name and version, if any. */
export function logPackOf(stack: readonly PackDoc[]): { id: string; version: string } | null {
  for (const p of [...stack].reverse()) {
    const files = (p.provides?.other as { files?: { logs?: unknown } } | undefined)?.files;
    if (typeof files?.logs === "string") return { id: p.id, version: p.version };
  }
  return null;
}

/** A card ready to go, with what it says of things players do not know. */
export interface Packed {
  card: Postcard;
  /** In it, and known to the game master alone: said before it is saved or sent. */
  only_you: string[];
  /** Left out of it, since players do not know of them. */
  left: string[];
}

const NAMES = ["name.common", "name", "feature.name"];
/** Everything a thing is called. */
const namesOf = (x: { label?: string; facts: readonly { field: string; value?: unknown }[] }): string[] => [...x.facts.filter((f) => NAMES.includes(f.field)).map((f) => f.value), x.label].filter((v): v is string => typeof v === "string" && v !== "");

const calledIn = (s: PlayerScene, address: string): string => {
  const x = s.subjects.find((y) => y.address === address);
  return (x && namesOf({ facts: x.facts })[0]) || "something only you know of";
};

/** `asTable`: as players know the place (always so while the campaign is shared), or as the game master does. */
export async function packForSending(ctx: ViewContext, scene: SystemScene, b: Card & { at_yr: number }, opts: { packs: readonly { id: string; version: string }[]; kernel: string; credit: readonly string[]; asTable: boolean }): Promise<Packed | string> {
  // What is sent is the campaign, never a what-if open on this screen (ED17). The person who pressed Send is waiting on
  // these dozen asks, one after another, so they go before the pictures' and the pages' own reads.
  const session = campaignOf(ctx.session);
  const go = (s: ViewContext["session"]) => packed({ ...ctx, session: s }, scene, b, opts);
  return session.urgently ? session.urgently(go) : go(session);
}

async function packed(ctx: ViewContext, scene: SystemScene, b: Card & { at_yr: number }, opts: { packs: readonly { id: string; version: string }[]; kernel: string; credit: readonly string[]; asTable: boolean }): Promise<Packed | string> {
  if (b.scope !== scene.system) return "Open this postcard's system to send it.";
  const primary = primaryOf(scene);
  if (!primary) return "There is no star here to send with it.";
  // The route first: a card whose route cannot go is not sent without saying so.
  let flight: FlightClip | null = null;
  let logPack: { id: string; version: string } | null = null;
  if (b.route) {
    const log = await ctx.session.flightLog({ construct: b.route.ship });
    const r = routeForSending(b.route, log.ok ? log.log : null, logPackOf(ctx.session.stack().base) ?? (await folderLogPack()));
    if ("why" in r) return r.why;
    if ("flight" in r) flight = r.flight;
    else logPack = r.pack;
  }
  // Beside a ship, the world it circles is what goes, and the ship with it.
  const asked = b.pose?.about ?? b.selected ?? primary.address;
  const there = b.at_s !== undefined && ctx.session.shipsAt ? await ctx.session.shipsAt({ at_s: b.at_s, system: scene.system }) : null;
  const ship = there?.ok ? there.ships.ships.find((x) => x.construct === asked) : undefined;
  // Beside one between the stars, the system it was taken from goes, and the craft beside each other out there.
  const by = ship?.near?.with ?? ship?.with;
  // Clear of every world, what it goes round is the star: the log says "star", or the system.
  const about = (!ship && there?.ok && besideable(there.ships, asked)) || by === "star" || by === scene.system ? primary.address : (by ?? asked);
  const tree = subtree(scene, primary.address);
  const copied = copyClip(scene, primary.address, { packs: opts.packs, credit: [...opts.credit] });
  if (!copied) return "This system could not be copied.";
  const addrOf = new Map(tree.map((s, i) => [`n${i}`, s.address]));
  // In frame: the body itself, everything under it, and what it orbits up to the star.
  const ancestors = new Set<string>();
  for (let s = scene.subjects.find((x) => x.address === about); s; s = s.parent ? scene.subjects.find((x) => x.address === s!.parent) : undefined) ancestors.add(s.address);
  ancestors.add(primary.address);
  const r = await ctx.session.scene(scene.system, { audience: "everyone" });
  if (!r.ok) return `What the table knows could not be read: ${r.message}`;
  const known = new Map(r.scene.subjects.map((s) => [s.address, new Set(s.facts.filter((f) => f.value !== undefined).map((f) => f.field))]));
  const seen = opts.asTable ? { bodies: new Set(known.keys()), facts: known } : null;
  const hides = tableHides(ctx.session, BigInt(knownAt(ctx.workspace).at_s));
  const inFrame = (a: string) => ancestors.has(a) || within(a, about) || scene.subjects.find((x) => x.address === a)?.parent === about;
  // What in the picture players do not know of: worlds, and whatever stands on the one it is of, seen from its ground or
  // from above. `spoken`: everything any of them is called, a place's own name by hand (`name.common`) too.
  const kept = scene.subjects.filter((x) => inFrame(x.address) && !known.has(x.address));
  const secret = kept.map((x) => x.label);
  const spoken = kept.flatMap(namesOf);
  const ground = b.world ?? (b.site ? (b.selected ?? b.scope) : about);
  if (b.site || ground !== primary.address) {
    const [mine, theirs] = await Promise.all([ctx.session.scene(ground, { audience: "gm" }), ctx.session.scene(ground, { audience: "everyone" })]);
    if (!mine.ok || !theirs.ok) return "What the table knows of this ground could not be read.";
    const told = new Set(theirs.scene.subjects.map((x) => x.address));
    for (const x of mine.scene.subjects) if (!told.has(x.address) && !scene.subjects.some((y) => y.address === x.address)) secret.push(calledIn(mine.scene, x.address)), spoken.push(...namesOf(x));
  }
  const clip = clipThroughSeat(copied.clip, {
    body: (n) => {
      const a = addrOf.get(n.id) ?? "";
      return inFrame(a) && (!seen || seen.bodies.has(a));
    },
    fact: (n, field) => !seen || field === "name" || !!seen.facts.get(addrOf.get(n.id) ?? "")?.has(field),
  });
  if (!clip) return "The table does not know this place, so there is nothing to send.";
  // The camera's body as a node of the clip, so a visit can find it wherever the clip is laid out.
  // The star's age goes too: without it the worlds cannot be worked out again where the postcard is opened.
  const rs = await ctx.session.resolvedSystem(scene.system);
  const age = rs.ok ? rs.result.facts[scene.system]?.["system.age"] : undefined;
  const node = [...addrOf].find(([id, a]) => a === about && clip.nodes.some((n) => n.id === id))?.[0];
  // Where it was made, with every fact written of the bodies that go (and the system's own), by a hand or from a
  // catalogue (the Solar System's), so a visit opens the same world where it stands on its orbit, ground and all. Only bodies the seat sees go (the clip is already through the seat); notes and words
  // for the GM never do (goesInOrigin).
  const nodes: Record<string, string> = {};
  for (const n of clip.nodes) {
    const a = addrOf.get(n.id);
    if (a) nodes[n.id] = a;
  }
  const facts: PostcardOrigin["facts"] = [];
  if (rs.ok) {
    for (const a of [scene.system, ...Object.values(nodes)]) {
      const ev = rs.result.evidence?.[a] ?? {};
      for (const [field, value] of Object.entries(rs.result.facts[a] ?? {})) {
        const e = ev[field]?.evidence ?? "";
        if (!(e.startsWith("authored") || e === "catalogued") || !goesInOrigin(field) || value === undefined) continue;
        if (seen && (await hides(a, field))) continue;
        facts.push({ address: a, field, value, ...(e === "authored-impossible" ? { impossible: true } : {}) });
      }
    }
  }
  // The craft beside the worlds that go, at the card's own second (a card from before cards kept one goes without).
  const worlds = new Map(Object.entries(nodes).map(([n, a]) => [a, `@${n}`]));
  const beside = b.at_s === undefined ? null : await shipsForCard(ctx.session, { system: scene.system, at_s: b.at_s, worlds, first: asked, ...(seen ? { hides } : {}) });
  if (typeof beside === "string") return beside;
  if (seen) {
    // A card that is of a thing they do not know, or whose own words name one, is not sent short of its subject.
    const left = [...secret, ...(beside?.left ?? [])];
    for (const a of [b.pose?.about, b.selected, b.route?.ship]) {
      if (!a || !(await hides(a))) continue;
      const name = there?.ok ? [...there.ships.ships, ...there.ships.elsewhere].find((x) => x.construct === a)?.name : undefined;
      return `Players do not know of ${name || scene.subjects.find((x) => x.address === a)?.label || "what this card shows"}, and this card is of it. Press its eye to show it to them first.`;
    }
    const told = speaksOf([b.name], [...left, ...spoken]);
    if (told) return `Players do not know of ${told}, and this card's name speaks of it. Rename the card, or press the eye to show it to them first.`;
  } else {
    for (const [a, id] of beside?.names ?? []) if (await hides(a)) secret.push(beside!.ships!.list.find((s) => s.id === id)?.name ?? "a ship");
    if (b.route && !beside?.names.has(b.route.ship) && (await hides(b.route.ship))) secret.push(flight?.name ?? "the flight it follows");
  }
  const left = seen ? [...secret, ...(beside?.left ?? [])] : [];
  // The kept picture was taken as the game master sees it, so it stays behind when anything in it does.
  const { stamp, ...bare } = b;
  const stands = beside?.names.get(asked) ?? node;
  const origin: PostcardOrigin = { universe: { id: ctx.session.universe.id, seed: ctx.session.universe.seed }, system: scene.system, nodes, facts };
  const packs = logPack && !clip.packs.some((p) => p.id === logPack.id) ? [...clip.packs, logPack] : clip.packs;
  const card = envelope(left.length || !stamp ? bare : { ...bare, stamp }, { how: "clip", clip, packs, made_with: opts.kernel, ...(flight ? { flight } : {}), ...(stands ? { about: stands } : {}), ...(beside?.ships ? { ships: beside.ships } : {}), ...(typeof age === "number" && age > 0 ? { age_s: age } : {}), ...(facts.length ? { origin } : {}) }, { name: b.name, credit: opts.credit });
  return { card, only_you: seen ? [] : [...new Set(secret)], left: [...new Set(left)] };
}
