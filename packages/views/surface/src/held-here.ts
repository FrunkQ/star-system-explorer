// What a pack's flight logs have standing on a world on the date in view: a lander, a base, a rocket on its pad. The
// pack gives each a place and the days it stood there (`files.logs`), and a model (`files.craft_designs`), a base as it
// stood on that day (renderer assembly.ts `craftModel`). Pure reads of the packs in the stack; nothing goes in the record.
import { heldFiles, readPartsFile, withFlown, type Json, type LandingBuilt, type Part, type PartsPalette, type PointOfInterest } from "../../../ui-contract/src/index.ts";
import { buildSize, craftModel, everyPart, placeBuild, type BuildRecipe } from "../../../renderer/src/index.ts";

/** One stay on the ground, from a log. */
interface Stay {
  body: string;
  id: string;
  name: string;
  /** The catalogue id its model is named by. */
  gcat: string;
  lat_deg: number;
  lon_deg: number;
  from_s: number;
  to_s: number;
  wrecked?: string;
  faces_deg?: number;
  /** The place it is one of (`site` on its row): a space centre's pads and halls are one pin on the map. */
  site?: string;
  /** How far off to land beside it, m (`beside_m` on its row), when it is too big for the usual distance. */
  beside_m?: number;
  /** Which side of it is open ground to land on, degrees clockwise from north (`beside_deg` on its row). */
  beside_deg?: number;
}

/** What stands on a world, as a place for its map and its list. */
export interface HeldPlace extends PointOfInterest {
  site?: string;
  beside_m?: number;
  beside_deg?: number;
}

/** How far off something to land where its pack does not say, m: far enough that nobody lands on its roof, near enough to walk. */
export const BESIDE_M = 220;

/** Where to land beside a place: on the side its pack says is open, else towards the equator, so that beside a pole it
 * stays on the map. */
export function besideSpot(p: Pick<HeldPlace, "lat_deg" | "lon_deg" | "beside_deg">, radius_m: number, off_m = BESIDE_M): { lat: number; lon: number } {
  const off = ((off_m / radius_m) * 180) / Math.PI;
  if (p.beside_deg === undefined) return { lat: p.lat_deg + (p.lat_deg > 0 ? -off : off), lon: p.lon_deg };
  const a = (p.beside_deg * Math.PI) / 180;
  return { lat: p.lat_deg + off * Math.cos(a), lon: p.lon_deg + (off * Math.sin(a)) / Math.max(1e-6, Math.cos((p.lat_deg * Math.PI) / 180)) };
}

/** How far ahead of a visitor a new thing is put down, m. */
export const PUT_AHEAD_M = 60;
/** Room left between the craft one came in and a thing put down, m: a vehicle's length and space to drive off. */
const PUT_CLEAR_M = 25;
/** How far ahead a new thing goes, m: the usual way, or short of the craft one came in where that is what is ahead.
 * Where nowhere nearer is clear of it either, the usual way. */
export function putAhead(from: { x: number; y: number; yaw: number }, craft: { x: number; y: number; reach_m: number } | null): number {
  if (!craft) return PUT_AHEAD_M;
  for (let d = PUT_AHEAD_M; d >= 20; d -= 5) {
    if (Math.hypot(from.x + d * Math.cos(from.yaw) - craft.x, from.y + d * Math.sin(from.yaw) - craft.y) >= craft.reach_m + PUT_CLEAR_M) return d;
  }
  return PUT_AHEAD_M;
}

/** How far from the craft one steps towards what one came to see, `off_m` away: clear of the craft (`back_m`), but never past the thing. */
export const stepNearer = (back_m: number, off_m: number): number => Math.min(back_m, off_m / 2);

const isObj = (v: unknown): v is Record<string, Json> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Each pack's stays, read once: a pack in the stack never changes under its own object. */
const read = new WeakMap<object, Stay[]>();

function staysOf(pack: unknown): Stay[] {
  if (!isObj(pack)) return [];
  const had = read.get(pack);
  if (had) return had;
  const out: Stay[] = [];
  const other = isObj(pack.provides) && isObj(pack.provides.other) ? pack.provides.other : null;
  const files = other && isObj(other.files) ? other.files : null;
  const held = heldFiles(pack);
  // Only a log dated from the universe's present can be read against the clock here (its `dates`).
  const dated = other && isObj(other.dates) && other.dates.count_from === "present";
  if (held && dated && typeof files?.logs === "string" && typeof files.craft_designs === "string") {
    const index = held(`${files.logs}index.json`);
    for (const row of isObj(index) && Array.isArray(index.logs) ? index.logs : []) {
      if (!isObj(row) || typeof row.path !== "string" || typeof row.gcat !== "string") continue;
      const log = held(`${files.logs}${row.path}`);
      for (const p of isObj(log) && Array.isArray(log.pieces) ? log.pieces : []) {
        const s = isObj(p) && isObj(p.state) ? p.state : null;
        if (!isObj(p) || s?.kind !== "landed" || typeof s.body !== "string" || !num(s.lat_deg) || !num(s.lon_deg) || !num(p.from_s)) continue;
        out.push({ body: s.body, id: String(row.construct), name: String(row.name ?? row.construct), gcat: row.gcat, lat_deg: s.lat_deg, lon_deg: s.lon_deg, from_s: p.from_s, to_s: num(p.to_s) ? p.to_s : Infinity, ...(typeof s.wrecked === "string" ? { wrecked: s.wrecked } : {}), ...(typeof row.site === "string" && row.site ? { site: row.site } : {}), ...(num(row.beside_m) && row.beside_m > 0 ? { beside_m: row.beside_m } : {}), ...(num(s.faces_deg) ? { faces_deg: s.faces_deg } : {}), ...(num(row.beside_deg) ? { beside_deg: row.beside_deg } : {}) });
      }
    }
  }
  read.set(pack, out);
  return out;
}

/** A world by the last key of its address: a log written for another copy of the system (`u:sol/sys:sun/body:mars`)
 * finds Mars wherever it is held, as the kernel's flights do (sse-nav `Lenient`). */
const worldKey = (address: string): string => address.slice(address.lastIndexOf("body:"));

const standingOn = (packs: readonly unknown[], body: string, t_s: number): Stay[] => withFlown(packs).flatMap(staysOf).filter((s) => worldKey(s.body) === worldKey(body) && s.from_s <= t_s && t_s < s.to_s);

/** The most of them marked on a world's map: the ones that came last. */
export const MARKED_MOST = 60;

/** How near a big thing's middle something counts as standing on it, degrees: 110 m on Earth. */
const ON_PAD_DEG = 0.001;

/** What stands on a world at a time (seconds from the present), as places to go to: the ones that came last first. */
export function heldPlaces(packs: readonly unknown[], body: string, t_s: number): HeldPlace[] {
  const all = standingOn(packs, body, t_s);
  // What stands on a pad is seen from beyond the pad, not from halfway up its mound.
  const big = all.filter((s) => s.beside_m);
  const near = (s: Stay, b: Stay) => Math.hypot(b.lat_deg - s.lat_deg, (b.lon_deg - s.lon_deg) * Math.cos((s.lat_deg * Math.PI) / 180)) < ON_PAD_DEG;
  const over = (s: Stay): Stay | undefined => (s.beside_m ? s : big.filter((b) => near(s, b)).sort((a, b) => b.beside_m! - a.beside_m!)[0]);
  const off = (b: Stay | undefined) => (b ? { beside_m: b.beside_m!, ...(b.beside_deg !== undefined ? { beside_deg: b.beside_deg } : {}) } : {});
  return all
    .sort((a, b) => b.from_s - a.from_s)
    .map((s) => ({ id: `held:${s.id}`, kind: s.wrecked !== undefined ? "wreck" : "landing", name: s.name, lat_deg: s.lat_deg, lon_deg: s.lon_deg, size_m: 0, notable: true, from: "place", ...(s.site ? { site: s.site } : {}), ...off(over(s)) }));
}

/** Those places as pins for the world's map: one for each site, on the biggest thing there and under the site's name. */
export function heldPins(places: readonly HeldPlace[]): HeldPlace[] {
  const lead = new Map<string, HeldPlace>();
  for (const p of places) {
    const had = p.site ? lead.get(p.site) : undefined;
    if (p.site && (!had || (p.beside_m ?? 0) > (had.beside_m ?? 0))) lead.set(p.site, p);
  }
  return places.filter((p) => !p.site || lead.get(p.site) === p).map((p) => (p.site ? { ...p, name: p.site } : p)).slice(0, MARKED_MOST);
}

/** Those places as a list to pick from: what stands alone, then each site under its own heading, by name. */
export function heldList(places: readonly HeldPlace[]): { site: string | null; places: HeldPlace[] }[] {
  const by = new Map<string, HeldPlace[]>();
  for (const p of places) by.set(p.site ?? "", [...(by.get(p.site ?? "") ?? []), p]);
  const sort = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
  return [...by].sort(([a], [b]) => sort(a, b)).map(([site, all]) => ({ site: site || null, places: site ? all.sort((a, b) => sort(a.name ?? "", b.name ?? "")) : all }));
}

/** The day a time falls on, as a pack's assemblies name their days (the present is J2000.0, UTC noon). */
const dayAt = (t_s: number): string | undefined => {
  const d = new Date(Date.UTC(2000, 0, 1, 12) + t_s * 1000);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : undefined;
};

/** Reads which parts a build uses that the app's own parts pack does not have, so a seat without the pack that has
 * them can draw it too. Null where the page cannot read the parts pack. */
export async function packParts(packs: readonly unknown[]): Promise<((build: BuildRecipe) => Part[]) | null> {
  const base = (await readPartsFile())?.palette;
  if (!base) return null;
  const own = new Set(base.parts.map((p) => p.id));
  const all = new Map<string, Part>(everyPart(base, packs).parts.map((p) => [p.id, p]));
  return (build) => [...new Set(build.parts.map((p) => p.part))].flatMap((id) => (own.has(id) || !all.has(id) ? [] : [all.get(id)!]));
}

/** How far across a place from `heldPlaces` is on its day, metres, so that a visitor is put near enough to see it. Null
 * where it has no model. */
export function heldAcross(packs: readonly unknown[], id: string, t_s: number, base: PartsPalette | undefined): number | null {
  const s = packs.flatMap(staysOf).find((x) => `held:${x.id}` === id && x.from_s <= t_s && t_s < x.to_s);
  const m = s && craftModel(packs, s.gcat, dayAt(t_s));
  if (!m || !base) return null;
  const { length_m, across_m } = buildSize(placeBuild(m.build, everyPart(base, packs)).placed);
  return Math.max(length_m, across_m);
}

/** What stands within reach of a site at a time, nearest first, each with its model as it was that day. */
export async function heldRound(packs: readonly unknown[], a: { body: string; radius_m: number; site: { lat: number; lon: number }; t_s: number; reach_m: number; most: number }): Promise<LandingBuilt[]> {
  const rad = Math.PI / 180;
  const away = (s: Stay) => {
    const h = Math.sin(((s.lat_deg - a.site.lat) * rad) / 2) ** 2 + Math.cos(s.lat_deg * rad) * Math.cos(a.site.lat * rad) * Math.sin(((s.lon_deg - a.site.lon) * rad) / 2) ** 2;
    return 2 * Math.asin(Math.min(1, Math.sqrt(h))) * a.radius_m;
  };
  const near = standingOn(packs, a.body, a.t_s)
    .map((s) => ({ s, d: away(s) }))
    .filter((x) => x.d <= a.reach_m)
    .sort((x, y) => x.d - y.d)
    .slice(0, a.most);
  if (!near.length) return [];
  const partsFor = await packParts(packs);
  if (!partsFor) return [];
  const day = dayAt(a.t_s);
  return near.flatMap(({ s }) => {
    const m = craftModel(packs, s.gcat, day);
    if (!m) return [];
    const model = { build: m.build, parts: partsFor(m.build) };
    return [{ id: s.id, name: s.name, lat_deg: s.lat_deg, lon_deg: s.lon_deg, ...(s.wrecked !== undefined ? { wrecked: s.wrecked } : {}), ...(s.faces_deg !== undefined ? { faces_deg: s.faces_deg } : {}), model: JSON.parse(JSON.stringify(model)) }];
  });
}
