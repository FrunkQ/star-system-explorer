// Packing a campaign postcard for sending (design section 4 rule 1): the world goes as a clip of the bodies in frame
// and what they orbit, through what the maker's seat can see. A GM's campaign that has been shared goes "as the table
// sees it"; before that, as the GM sees it. Notes, secrets and Known-to records are never in a clip.
//
// A route card (travelogues TL7, design section 4) takes its route with it: the campaign's own flight as a clip of its
// one log beside the world clip, a flight held from a pack as that pack named as needed; a route that is neither cannot
// go, and Send says why.
import { clipThroughSeat, copyClip, goesInOrigin, routeForSending, shipsForCard, type FlightClip, type PackDoc, type PostcardOrigin, envelope, primaryOf, subtree, within, type Card, type Postcard, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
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

export async function packForSending(ctx: ViewContext, scene: SystemScene, b: Card & { at_yr: number }, opts: { packs: readonly { id: string; version: string }[]; kernel: string; credit: readonly string[]; asTable: boolean }): Promise<Postcard | string> {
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
  const about = ship?.near?.with ?? ship?.with ?? asked;
  const tree = subtree(scene, primary.address);
  const copied = copyClip(scene, primary.address, { packs: opts.packs, credit: [...opts.credit] });
  if (!copied) return "This system could not be copied.";
  const addrOf = new Map(tree.map((s, i) => [`n${i}`, s.address]));
  // In frame: the body itself, everything under it, and what it orbits up to the star.
  const ancestors = new Set<string>();
  for (let s = scene.subjects.find((x) => x.address === about); s; s = s.parent ? scene.subjects.find((x) => x.address === s!.parent) : undefined) ancestors.add(s.address);
  ancestors.add(primary.address);
  let seen: { bodies: Set<string>; facts: Map<string, Set<string>> } | null = null;
  if (opts.asTable) {
    const r = await ctx.session.scene(scene.system, { audience: "everyone" });
    if (!r.ok) return `What the table knows could not be read: ${r.message}`;
    const facts = new Map(r.scene.subjects.map((s) => [s.address, new Set(s.facts.filter((f) => f.value !== undefined).map((f) => f.field))]));
    seen = { bodies: new Set(facts.keys()), facts };
  }
  const clip = clipThroughSeat(copied.clip, {
    body: (n) => {
      const a = addrOf.get(n.id) ?? "";
      return (ancestors.has(a) || within(a, about) || scene.subjects.find((x) => x.address === a)?.parent === about) && (!seen || seen.bodies.has(a));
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
        facts.push({ address: a, field, value, ...(e === "authored-impossible" ? { impossible: true } : {}) });
      }
    }
  }
  // The craft beside the worlds that go, at the card's own second (a card from before cards kept one goes without).
  const worlds = new Map(Object.entries(nodes).map(([n, a]) => [a, `@${n}`]));
  const beside = b.at_s === undefined ? null : await shipsForCard(ctx.session, { system: scene.system, at_s: b.at_s, worlds, first: asked, ...(seen ? { sees: (c) => seen!.bodies.has(c) } : {}) });
  if (typeof beside === "string") return beside;
  const stands = beside?.names.get(asked) ?? node;
  const origin: PostcardOrigin = { universe: { id: ctx.session.universe.id, seed: ctx.session.universe.seed }, system: scene.system, nodes, facts };
  const packs = logPack && !clip.packs.some((p) => p.id === logPack.id) ? [...clip.packs, logPack] : clip.packs;
  return envelope(b, { how: "clip", clip, packs, made_with: opts.kernel, ...(flight ? { flight } : {}), ...(stands ? { about: stands } : {}), ...(beside?.ships ? { ships: beside.ships } : {}), ...(typeof age === "number" && age > 0 ? { age_s: age } : {}), ...(facts.length ? { origin } : {}) }, { name: b.name, credit: opts.credit });
}
