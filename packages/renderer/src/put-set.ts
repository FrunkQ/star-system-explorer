// A pack's set of built things (`groups`) put on a world in one go, and taken back by one Undo: found the ground it
// wants (find-ground.ts), settled there (settle-set.ts) and put down (by-hand.ts). "Put something here" asks for the
// same steps one at a time; a postcard of something the campaign does not hold yet asks for them all at once.
import { kindOfDesign, orbitSet, packDesigns, putConstructs, readPartsFile, sincePresent, spotBeside, weatherDay, type ConstructPlace, type DesignGroup, type GroundSpot, type MadeFrom, type ViewSession } from "../../ui-contract/src/index.ts";
import { comesToBases } from "./base-round.ts";
import { findSetting } from "./find-ground.ts";
import { settleSet } from "./settle-set.ts";

export interface PutSet {
  ok: true;
  /** Each thing of the set that went on the ground, by its name in the set, and where. */
  spots: { name: string; at: GroundSpot }[];
  made: string[];
}

/** `at_s`: the date it is there from, universe seconds. `at`: where the set's first thing goes on a world it asks no
 * kind of ground of. */
export async function putSet(
  session: ViewSession,
  ws: Parameters<typeof putConstructs>[1],
  o: { group: DesignGroup; system: string; world: { address: string; label: string; radius_m: number }; at_s: bigint; at: GroundSpot; taken?: Iterable<string> },
): Promise<PutSet | { ok: false; message: string }> {
  const { group, system } = o;
  const body = o.world.address;
  const R = o.world.radius_m;
  const [own, file] = await Promise.all([session.designs?.() ?? { ok: false as const }, readPartsFile()]);
  const designs = new Map<string, MadeFrom>();
  for (const d of [...packDesigns(session.stack().base).map((x) => x.design), ...(file?.designs ?? [])]) if (!designs.has(d.id)) designs.set(d.id, { design: { id: d.id, kind: kindOfDesign(d.class), label: d.name || d.id } });
  if (own.ok) for (const d of own.designs) designs.set(d.id, { design: { id: d.id, kind: kindOfDesign(d.design.class), label: d.name || d.design.name || d.id } });
  const lacks = group.things.filter((t) => !designs.has(t.design));
  if (lacks.length) return { ok: false, message: `this campaign has no design for ${lacks.map((t) => t.name).join(", ")}: add the packs it needs first` };
  let from = o.at;
  if (group.setting?.length) {
    const r = await findSetting(session, { system, body, day: weatherDay(o.at_s), radius_m: R, dam: group.dam }, group.setting);
    if (!r.ok) return { ok: false, message: r.why };
    // Where a dam was found, the thing at its end is what stands there, not the set's first.
    const by = r.at.dam ? group.things.find((t) => t.near === "dam") : undefined;
    from = spotBeside({ lat_deg: r.at.lat_deg, lon_deg: r.at.lon_deg }, R, -(by?.east_m ?? 0), -(by?.north_m ?? 0));
  }
  const place = { around: "world", world: body, label: o.world.label, radius_m: R, height_km: 0, angle_deg: 0 } as Extract<ConstructPlace, { around: "world" }>;
  const down = group.things.some((t) => t.height_km === undefined);
  const high = down ? null : orbitSet(group.things, place);
  const settled = down ? await settleSet(session, system, body, R, from, group) : null;
  const spots = group.things.flatMap((t, i) => (settled?.spots[i] ? [{ name: t.name, at: settled.spots[i]! }] : []));
  const grounded = group.things.flatMap((t, i) => (settled?.spots[i] ? [{ name: `${group.name} ${t.name}`, design: t.design, at: settled.spots[i]! }] : []));
  // Whoever lives there has something to drive, and a dock where there is a shore.
  const came = grounded.length ? await comesToBases(session, place, grounded, settled?.works.map((w) => w.shape)).catch(() => []) : [];
  const r = await putConstructs(session, ws, {
    name: group.name,
    set: [...group.things.map((t, i) => {
      const spot = settled?.spots[i];
      return {
        from: designs.get(t.design)!,
        name: down ? `${group.name} ${t.name}` : t.name,
        at: high ? high[i]! : spot ? { ...place, ground: spot } : { ...place, height_km: t.height_km!, ground: undefined },
        ...(t.wrecked !== undefined ? { wrecked: t.wrecked } : {}),
        ...(t.gm_only ? { gm_only: true } : {}),
      };
    }), ...came],
    ...(settled?.works.length ? { works: settled.works.map((w) => ({ ...w, world: body, name: `${group.name} ${w.name}` })) } : {}),
    since_present_s: sincePresent(o.at_s),
    taken: new Set(o.taken ?? []),
  });
  if (!r.ok) return { ok: false, message: r.made.length ? `not all of it was put there: ${r.message}. Undo takes back what was` : r.message };
  return { ok: true, spots, made: r.made };
}
