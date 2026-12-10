// Listing pictures and the card's counts for a push to the store (Alex, 9 Dec 2026 13:15 to 16:04: every pushed thing
// needs "an image"; real, vector and diagrammatic; a green or amber screen on any picture; "one system across
// everywhere"). One system, split where each part already lives:
//   - Diagram: the store's own card (Explorers v4card, the V3 pixel look, motifs for ships, campaigns, physics...). The
//     app sends what the card needs: `holds`, whole counts of what a file carries.
//   - Real and Vector: the app's one camera. A postcard taken in True or Wireframe ("Take a postcard" is the only
//     picture action), drawn at full size by the postcard's own still, sent as an ordinary picture with its look.
//   - Screens (green, amber, mono): the store's palette table, applied by the store, named per picture.
// Limits agreed with the Explorers builder (project file sse4/push/store-push-api.md, point 11): JPEG, PNG or WebP, at
// most 512 KB, 1200 wide, 1600 tall, at most 13 per listing; `cover: true` on one; with none, the store's card.

export const PICTURE_LIMITS = { count: 13, bytes: 512 * 1024, width: 1200, height: 1600 } as const;
export const PICTURE_MIMES = ["image/webp", "image/jpeg", "image/png"] as const;
export type PictureMime = (typeof PICTURE_MIMES)[number];
/** How a picture was made: through the camera in True ("real") or Wireframe ("vector"), or uploaded art. */
export type PictureLook = "real" | "vector";

/** One picture as it rides with a push. */
export interface PushPicture {
  base64: string;
  mime: PictureMime;
  /** The thing it shows (a design id), so the store hangs it on that thing's page. */
  for?: string;
  caption?: string;
  cover?: true;
  look?: PictureLook;
  /** One of the store's screens (push.ts SCREENS), applied by the store when the page is drawn; left out: as taken. */
  screen?: import("./push.ts").Screen;
  /** Which file of the push it belongs to (index into files); left out: the one holding `for`, else the first. */
  file?: number;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A picture's size once it fits the store's limits, keeping its shape and never growing it. */
export function fitSize(width: number, height: number, max: { width: number; height: number } = PICTURE_LIMITS): { width: number; height: number } {
  const k = Math.min(1, max.width / Math.max(1, width), max.height / Math.max(1, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/** The bytes a base64 string holds. */
export const base64Bytes = (b64: string): number => Math.floor((b64.length * 3) / 4) - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0);

/** One candidate on the sheet: a postcard, or one of the campaign's pictures, ready to send. */
export interface PictureChoice {
  /** `postcard:<id>`, or the asset id. */
  id: string;
  picture: PushPicture;
  title?: string;
}

/**
 * The pictures that ride with a push: the chosen ones in order, the cover first and marked, at most the store's count,
 * each within its size. Returns the list and, in words, anything left out (never silently).
 */
export function picturesForPush(choices: readonly PictureChoice[], chosen: readonly string[], cover: string | null): { pictures: PushPicture[]; left: string[] } {
  const left: string[] = [];
  const picked = chosen.map((id) => choices.find((c) => c.id === id)).filter((c): c is PictureChoice => !!c);
  const order = cover ? [...picked.filter((c) => c.id === cover), ...picked.filter((c) => c.id !== cover)] : picked;
  const out: PushPicture[] = [];
  for (const c of order) {
    const name = c.title ?? c.id;
    if (!PICTURE_MIMES.includes(c.picture.mime)) {
      left.push(`${name}: Explorers takes WebP, JPEG or PNG`);
      continue;
    }
    if (base64Bytes(c.picture.base64) > PICTURE_LIMITS.bytes) {
      left.push(`${name}: larger than 512 KB even when shrunk`);
      continue;
    }
    if (out.length >= PICTURE_LIMITS.count) {
      left.push(`${name}: a listing holds at most ${PICTURE_LIMITS.count} pictures`);
      continue;
    }
    const { cover: _c, ...rest } = c.picture;
    out.push({ ...rest, ...(c.id === cover ? { cover: true as const } : {}) });
  }
  return { pictures: out, left };
}

/** The look of a postcard's picture, from its view style: Wireframe is the vector screen, anything else real. */
export const lookOfView = (style: string | undefined): PictureLook => (style === "wireframe" ? "vector" : "real");

// What a file holds, for the store's card (Explorers PR 26, `holds: { thing: count }`; the thing names are the
// store's, from the V3 "contains" pills, src/lib/v4/holds.ts). Plumbing (files, credits, memorials, In memory) is left
// out on purpose.
export type Holds = Record<string, number>;

/** Pack keys and the store's name for what they hold. A list counts its entries; an object, its keys. */
const PACK_HOLDS: readonly [path: string, thing: string][] = [
  ["designs", "designs"],
  ["palette.parts", "parts"],
  ["palette.eras", "eras"],
  ["engines", "engines"],
  ["nav_ships.ships", "ships"],
  ["examples", "ships"],
  ["systems", "star_systems"],
  ["small_bodies", "small_objects"],
  ["templates", "templates"],
  ["tours", "tours"],
  ["lenses", "view_styles"],
  ["views", "view_styles"],
  ["names", "name_schemes"],
  ["schemes", "name_schemes"],
  ["rolls", "tables"],
  ["processes", "rules"],
];

function count(v: unknown): number {
  if (Array.isArray(v)) return v.length;
  if (isObj(v)) return Object.keys(v).length;
  return 0;
}

/** What a pack holds, in the store's things. */
export function packHolds(pack: unknown): Holds {
  const other = isObj(pack) && isObj(pack.provides) && isObj(pack.provides.other) ? pack.provides.other : {};
  const out: Holds = {};
  for (const [path, thing] of PACK_HOLDS) {
    const v = path.split(".").reduce<unknown>((o, k) => (isObj(o) ? o[k] : undefined), other);
    const n = count(v);
    if (n) out[thing] = (out[thing] ?? 0) + n;
  }
  if (other.calendar !== undefined) out.calendars = (out.calendars ?? 0) + 1;
  return out;
}

/** The store's thing for a body of the system, by its kind. */
function bodyThing(kind: string, parent: string | undefined, primary: string | undefined): string | null {
  const k = kind.toLowerCase();
  if (k === "star" || k.includes("dwarf star") || k.includes("brown dwarf")) return "stars";
  if (k.includes("dwarf planet")) return "dwarf_planets";
  if (k === "moon" || (k === "planet" && parent && parent !== primary)) return "moons";
  if (k === "planet") return "planets";
  if (k === "ring") return "rings";
  if (k === "belt" || k === "zone") return "belts";
  if (k.includes("asteroid") || k.includes("comet") || k === "small body") return "small_objects";
  if (k === "station") return "stations";
  if (k === "ship" || k === "craft") return "craft";
  if (k.includes("megastructure")) return "megastructures";
  if (k.includes("habitat")) return "habitats";
  return null;
}

/** What a campaign holds: its system's bodies by kind, and its own designs and postcards. */
export function campaignHolds(subjects: readonly { kind: string; parent?: string; address: string; ring?: unknown }[], extra: { designs?: number; postcards?: number; bookmarks?: number; systems?: number } = {}): Holds {
  const primary = subjects.find((s) => !s.parent)?.address;
  const out: Holds = {};
  const add = (t: string, n = 1) => (out[t] = (out[t] ?? 0) + n);
  for (const s of subjects) {
    const t = s.ring ? "rings" : bodyThing(s.kind, s.parent, primary);
    if (t) add(t);
  }
  add("star_systems", Math.max(1, extra.systems ?? 1));
  if (extra.designs) add("designs", extra.designs);
  if (extra.postcards) add("postcards", extra.postcards);
  if (extra.bookmarks) add("bookmarks", extra.bookmarks);
  return out;
}

/** The store's sketch of a campaign's system, for its Diagram cover (Explorers PR 26: `sketch` on a push file; the
 * V3 cover code draws the real orbits). At most 200 bodies; names cut to 60 characters. */
export interface Sketch {
  star: { name: string; kind: string };
  companions?: { name: string; kind: string }[];
  bodies: { name: string; kind: SketchKind; a_au: number; parent?: string }[];
}
export type SketchKind = "star" | "planet" | "dwarf" | "moon" | "belt" | "ring" | "comet" | "station" | "construct";

function sketchKind(kind: string, parent: string | undefined, primary: string | undefined): SketchKind {
  const t = bodyThing(kind, parent, primary);
  if (t === "stars") return "star";
  if (t === "dwarf_planets") return "dwarf";
  if (t === "moons") return "moon";
  if (t === "belts") return "belt";
  if (t === "rings") return "ring";
  if (t === "small_objects") return "comet";
  if (t === "stations") return "station";
  if (t === "craft" || t === "megastructures" || t === "habitats") return "construct";
  return "planet";
}

/** A campaign's system as the store's sketch: the primary star, its companions, and every body with an orbit. */
export function campaignSketch(subjects: readonly { address: string; kind: string; label: string; parent?: string; orbit?: { a_au: number }; band_au?: [number, number]; ring?: unknown }[]): Sketch | null {
  const star = subjects.find((s) => !s.parent);
  if (!star) return null;
  const cut = (s: string) => s.slice(0, 60);
  const name = new Map(subjects.map((s) => [s.address, cut(s.label || s.address)]));
  const companions = subjects.filter((s) => s.parent === star.address && sketchKind(s.kind, s.parent, star.address) === "star").map((s) => ({ name: name.get(s.address)!, kind: s.kind }));
  const bodies: Sketch["bodies"] = [];
  for (const s of subjects) {
    if (s === star || !s.parent) continue;
    const a = s.orbit?.a_au ?? (s.band_au ? (s.band_au[0] + s.band_au[1]) / 2 : undefined);
    if (a === undefined || !Number.isFinite(a)) continue;
    const kind = s.ring ? "ring" : sketchKind(s.kind, s.parent, star.address);
    if (kind === "star") continue;
    bodies.push({ name: name.get(s.address)!, kind, a_au: a, ...(s.parent !== star.address ? { parent: name.get(s.parent) ?? s.parent } : {}) });
    if (bodies.length >= 200) break;
  }
  return { star: { name: name.get(star.address)!, kind: star.kind }, ...(companions.length ? { companions } : {}), bodies };
}
