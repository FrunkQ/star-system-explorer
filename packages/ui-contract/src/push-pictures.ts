// Listing pictures for a push to the store (Alex, 9 Dec 2026 13:15: every pushed thing needs "an image"; copy
// Explorers' drawn "system image", "mini ships" or symbols for more esoteric packs; makers add their own gallery
// pictures, pick one or the auto-made one as the cover; several show as a slideshow on the store's page). Shapes and
// limits agreed with the Explorers builder the same day (project file sse4/push/store-push-api.md, point 11, and the
// picture note): JPEG, PNG or WebP, at most 512 KB, 1200 wide, 1600 tall, at most 13 per listing; `cover: true` on
// one; the app's own drawing carries `auto: true`; a ship's own shot carries `for: <design id>`. When none is the
// cover, the store draws a plain card itself.
//
// This file is the arithmetic and the words: what kind of cover a pick gets, how big a picture may be, and the list
// that rides with the push. The drawing is the shell's (publish/cover.ts), since it needs a canvas and the views.

export const PICTURE_LIMITS = { count: 13, bytes: 512 * 1024, width: 1200, height: 1600 } as const;
/** The auto cover's size: a wide card, the shape link previews use. */
export const COVER_SIZE = { width: 1200, height: 630 } as const;
export const PICTURE_MIMES = ["image/webp", "image/jpeg", "image/png"] as const;
export type PictureMime = (typeof PICTURE_MIMES)[number];

/** One picture as it rides with a push. */
export interface PushPicture {
  base64: string;
  mime: PictureMime;
  /** The thing it shows (a design id), so the store hangs it on that thing's page. */
  for?: string;
  caption?: string;
  cover?: true;
  /** Drawn by the app, not taken or uploaded by the maker. */
  auto?: true;
  /** Which file of the push it belongs to (index into files); left out: the one holding `for`, else the first. */
  file?: number;
}

/** What the auto cover shows: the view as the GM sees it, the pack's ships drawn small, or a symbol for its kind. */
export type CoverStyle = { style: "view" } | { style: "ships"; designs: string[] } | { style: "symbol"; symbol: CoverSymbol };
export type CoverSymbol = "physics" | "rules" | "looks" | "world" | "parts" | "tags" | "pack";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The ids of designs a pack carries that are built from parts (a `made.build`), at most `max`, in pack order. */
export function builtDesigns(pack: unknown, max = 6): string[] {
  const other = isObj(pack) && isObj(pack.provides) && isObj(pack.provides.other) ? pack.provides.other : {};
  const list = Array.isArray(other.designs) ? other.designs : [];
  return list
    .filter((d): d is Record<string, unknown> => isObj(d) && typeof d.id === "string" && isObj(d.made) && isObj(d.made.build))
    .slice(0, max)
    .map((d) => d.id as string);
}

/** The symbol for a pack that has no picture of its own to give: by its kinds, then by what it holds. */
export function symbolFor(pack: unknown): CoverSymbol {
  const p = isObj(pack) ? pack : {};
  const kinds = (Array.isArray(p.kind) ? p.kind : [p.kind]).filter((k): k is string => typeof k === "string");
  const other = isObj(p.provides) && isObj(p.provides.other) ? p.provides.other : {};
  if (kinds.some((k) => k === "physics" || k === "base-physics")) return "physics";
  if (kinds.includes("game-system")) return "rules";
  if (kinds.includes("presentation")) return "looks";
  if (isObj(other.palette)) return "parts";
  if (isObj(other.tags)) return "tags";
  if (other.systems !== undefined || other.examples !== undefined) return "world";
  return "pack";
}

/** What the auto cover of a pick shows. A campaign is the view as the GM sees it; a pack with built ships draws them;
 * anything else gets its kind's symbol. */
export function coverStyle(isCampaign: boolean, pack: unknown): CoverStyle {
  if (isCampaign) return { style: "view" };
  const designs = builtDesigns(pack);
  if (designs.length) return { style: "ships", designs };
  return { style: "symbol", symbol: symbolFor(pack) };
}

/** A picture's size once it fits the store's limits, keeping its shape and never growing it. */
export function fitSize(width: number, height: number, max: { width: number; height: number } = PICTURE_LIMITS): { width: number; height: number } {
  const k = Math.min(1, max.width / Math.max(1, width), max.height / Math.max(1, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/** The bytes a base64 string holds. */
export const base64Bytes = (b64: string): number => Math.floor((b64.length * 3) / 4) - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0);

/** One candidate on the sheet: the auto cover, or one of the maker's pictures (a campaign asset), ready to send. */
export interface PictureChoice {
  /** "auto", or the asset id. */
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
    const name = c.title ?? (c.id === "auto" ? "the drawn cover" : c.id);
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
    out.push({ ...rest, ...(c.id === cover ? { cover: true as const } : {}), ...(c.id === "auto" ? { auto: true as const } : {}) });
  }
  return { pictures: out, left };
}

/** The words for a cover choice on the sheet. */
export function coverWords(style: CoverStyle): string {
  if (style.style === "view") return "the system as you see it now";
  if (style.style === "ships") return `${style.designs.length === 1 ? "the ship" : `${style.designs.length} of its ships`}, drawn small`;
  return `a ${SYMBOL_WORDS[style.symbol]} symbol`;
}

export const SYMBOL_WORDS: Record<CoverSymbol, string> = { physics: "physics", rules: "rules", looks: "looks", world: "world", parts: "parts", tags: "tags", pack: "pack" };
