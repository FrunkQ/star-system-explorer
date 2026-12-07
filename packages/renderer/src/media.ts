// Photographs (R3), listed per world on the Body screen and saved as PNG files. Since 7 Dec 2026 a photograph is an
// asset of the open campaign (ui-contract assets.ts, the one store for pictures and uploaded things), so it travels
// in the campaign file and another campaign's photographs are not listed here. Storage being unavailable still keeps
// the photograph for this page.
import { keepAsset, listAssets, removeAsset } from "../../ui-contract/src/index.ts";

export interface MediaItem {
  id: string;
  title: string;
  /** The world's address. */
  subject: string;
  caption: string;
  created: string;
  png: Blob;
  width: number;
  height: number;
}

export function keepPhoto(item: MediaItem): Promise<"device" | "page"> {
  const { png, ...rest } = item;
  return keepAsset({ ...rest, kind: "photo", mime: png.type || "image/png", sha256: "", bytes: png.size, blob: png, captured_in_app: true });
}

export async function listPhotos(subject?: string): Promise<MediaItem[]> {
  return (await listAssets({ kind: "photo", ...(subject ? { subject } : {}) }))
    .filter((a) => a.blob)
    .map((a) => ({ id: a.id, title: a.title ?? "", subject: a.subject ?? "", caption: a.caption ?? "", created: a.created, png: a.blob!, width: a.width ?? 0, height: a.height ?? 0 }));
}

export function removePhoto(id: string): Promise<void> {
  return removeAsset(id);
}
