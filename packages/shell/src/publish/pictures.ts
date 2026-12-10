// The listing pictures' bytes (push to the store; ui-contract push-pictures.ts holds the shapes and limits). Pictures
// are not drawn here: Real and Vector come from the one camera (a postcard's own still), Diagram is the store's card,
// and screens are the store's palettes. This only shrinks a picture to the store's limits before it is sent.
import { PICTURE_LIMITS, fitSize, toBase64, type PictureMime } from "../../../ui-contract/src/index.ts";

function canvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

/** A canvas as picture bytes: WebP first, shrinking the quality (then the size) until it fits the store's 512 KB. */
export async function canvasPicture(c: HTMLCanvasElement, max = PICTURE_LIMITS.bytes): Promise<{ base64: string; mime: PictureMime } | null> {
  let src = c;
  for (let shrink = 0; shrink < 4; shrink++) {
    for (const [mime, q] of [["image/webp", 0.86], ["image/webp", 0.72], ["image/jpeg", 0.8], ["image/webp", 0.55], ["image/jpeg", 0.6]] as const) {
      const blob = await new Promise<Blob | null>((r) => src.toBlob(r, mime, q));
      if (!blob || blob.type !== mime) continue; // a browser without WebP hands back PNG: try the next
      if (blob.size <= max) return { base64: toBase64(new Uint8Array(await blob.arrayBuffer())), mime };
    }
    const next = canvas(Math.max(1, Math.round(src.width * 0.75)), Math.max(1, Math.round(src.height * 0.75)));
    next.getContext("2d")!.drawImage(src, 0, 0, next.width, next.height);
    src = next;
  }
  return null;
}

/** A picture the maker chose (a photo, uploaded art), shrunk to the store's limits. Null when it cannot be read. */
export async function shrinkPicture(blob: Blob): Promise<{ base64: string; mime: PictureMime; width: number; height: number } | null> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(blob);
  } catch {
    return null;
  }
  const size = fitSize(bmp.width, bmp.height);
  const c = canvas(size.width, size.height);
  c.getContext("2d")!.drawImage(bmp, 0, 0, size.width, size.height);
  bmp.close();
  const p = await canvasPicture(c);
  return p ? { ...p, ...size } : null;
}


/** A drawn canvas (a postcard's still) shrunk to the store's limits. */
export async function fitCanvas(src: HTMLCanvasElement): Promise<{ base64: string; mime: PictureMime } | null> {
  const size = fitSize(src.width, src.height);
  if (size.width === src.width && size.height === src.height) return canvasPicture(src);
  const c = canvas(size.width, size.height);
  c.getContext("2d")!.drawImage(src, 0, 0, size.width, size.height);
  return canvasPicture(c);
}
