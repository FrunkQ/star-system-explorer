// A GM's own logos (AT17; Alex, 1 Jan 2027: "the user can upload their own"). One is kept as an asset of the open
// campaign (ui-contract assets.ts, kind "logo"), so it travels in the campaign's file and every picker offers the
// same list. A picture of any size is drawn down until it fits what a brand may carry (`BRAND_LOGO_MAX`), because
// the logo itself goes to each player's screen inside the brand.
import { assetId, BRAND_LOGO_MAX, BRAND_NAME_MAX, keepAsset, listAssets, removeAsset, reviseAsset } from "../../ui-contract/src/index.ts";

export interface OwnLogo {
  id: string;
  /** The company's name, as the letterhead prints it. */
  name: string;
  /** A data URI a brand may carry. */
  logo: string;
}

export const dataUri = (b: Blob): Promise<string> =>
  new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => no(r.error);
    r.readAsDataURL(b);
  });

/** "red-star_freight.png" as a name to start from: "Red star freight". */
export function nameFromFile(file: string): string {
  const words = file.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return (words ? words[0]!.toUpperCase() + words.slice(1) : "My company").slice(0, BRAND_NAME_MAX);
}

/** The picture as a logo a brand may carry: at most 400 px wide (as the built-in ones), smaller if it must be. */
async function fitted(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  for (let side = 400; side >= 50; side = Math.round(side * 0.7)) {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const png = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
    if (png && (await dataUri(png)).length <= BRAND_LOGO_MAX) return png;
  }
  throw new Error("it is too detailed to make small enough");
}

/** The open campaign's own logos, by name. */
export async function ownLogos(): Promise<OwnLogo[]> {
  const out: OwnLogo[] = [];
  for (const a of await listAssets({ kind: "logo" })) if (a.blob) out.push({ id: a.id, name: a.name ?? a.title ?? "My company", logo: await dataUri(a.blob) });
  return out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** Keep a picture file as a logo. `lasts` is false where the browser would not store it past a reload. */
export async function keepLogo(file: File): Promise<OwnLogo & { lasts: boolean }> {
  const blob = await fitted(file);
  const name = nameFromFile(file.name);
  const id = assetId("logo");
  const where = await keepAsset({ id, kind: "logo", title: file.name, name, mime: "image/png", sha256: "", bytes: blob.size, created: new Date().toISOString(), blob });
  return { id, name, logo: await dataUri(blob), lasts: where === "device" };
}

export const renameLogo = (id: string, name: string): Promise<void> => reviseAsset(id, { name: name.slice(0, BRAND_NAME_MAX) });
export const removeLogo = removeAsset;
