// Draw the small credit on a copy of a picture (US1). The picture handed in is never touched, so a postcard stays clean.
import { BUILTIN_LOGOS } from "../../../ui-contract/src/index.ts";
import { INKS, boxAt, placeCredit, type Corner, type Ink } from "./corner.ts";

export const CREDIT_WORDS = "starsystemx.com";
export const LOGO = BUILTIN_LOGOS.find((l) => l.id === "sse")!.logo;
/** The ring and ship alone, in the built-in logo's own pixels (400 by 229): the lettering is too small to read here. */
const EMBLEM = { x: 142, y: 66, w: 116, h: 116 };

/** The emblem in one ink: the logo is a light mark, so its brightness becomes how much ink there is. */
async function emblem(ink: Ink): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = LOGO;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = EMBLEM.w;
  c.height = EMBLEM.h;
  const g = c.getContext("2d")!;
  g.drawImage(img, EMBLEM.x, EMBLEM.y, EMBLEM.w, EMBLEM.h, 0, 0, EMBLEM.w, EMBLEM.h);
  const d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = (d.data[i + 3]! * d.data[i]!) / 255;
  g.putImageData(d, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = INKS[ink];
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

/** A copy of the picture with the credit in a corner, and where it went. */
export async function withCredit(picture: HTMLCanvasElement): Promise<{ canvas: HTMLCanvasElement; corner: Corner; ink: Ink }> {
  const { width: w, height: h } = picture;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(picture, 0, 0);
  const side = Math.min(w, h);
  const size = Math.max(11, side * 0.027);
  const mark = size * 1.7;
  const gap = size * 0.35;
  g.font = `500 ${size}px "IBM Plex Sans", system-ui, sans-serif`;
  const box = { w: mark + gap + g.measureText(CREDIT_WORDS).width, h: mark };
  const pad = side * 0.028;
  const { corner, ink } = placeCredit((c) => {
    const b = boxAt(c, w, h, box, pad);
    return g.getImageData(Math.floor(b.x), Math.floor(b.y), Math.ceil(b.w), Math.ceil(b.h)).data;
  });
  const at = boxAt(corner, w, h, box, pad);
  const e = await emblem(ink);
  g.shadowColor = ink === "light" ? "rgb(0 0 0 / 0.7)" : "rgb(255 255 255 / 0.5)";
  g.shadowBlur = size * 0.35;
  g.imageSmoothingQuality = "high";
  g.drawImage(e, at.x, at.y, mark, mark);
  g.fillStyle = INKS[ink];
  g.textBaseline = "middle";
  g.fillText(CREDIT_WORDS, at.x + mark + gap, at.y + mark / 2);
  return { canvas, corner, ink };
}
