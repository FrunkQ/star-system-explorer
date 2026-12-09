// A photograph of the instrument in front (PV2, what players see design 4.3): for a screen players cannot draw live
// yet, the GM's machine takes one picture of it as drawn, seen through the GM's See as, and sends it once. The stage is
// copied with its styles written in, its canvases turned into pictures, and drawn into one image through an SVG; no
// library, nothing leaves the machine but the finished picture. Fonts the page loaded may fall back to the browser's
// own in the picture; it is a still for the table, not a print.

/** The longest side of a sent photograph, in pixels: sharp on a wall screen, small on the wire. */
export const PHOTO_SIDE = 1600;

/**
 * The properties a still needs, not all of the browser's several hundred: enough for boxes, words, colours and SVG
 * marks to land where they were. Copying every computed property of a large chart took a noticeable moment; these do not.
 */
const KEEP = [
  "display", "position", "top", "right", "bottom", "left", "inset", "z-index", "box-sizing", "width", "height", "min-width", "min-height", "max-width", "max-height",
  "margin-top", "margin-right", "margin-bottom", "margin-left", "padding-top", "padding-right", "padding-bottom", "padding-left",
  "border-top", "border-right", "border-bottom", "border-left", "border-radius", "outline", "box-shadow", "overflow-x", "overflow-y", "opacity", "visibility",
  "transform", "transform-origin", "color", "background-color", "background-image", "background-size", "background-position", "background-repeat",
  "font-family", "font-size", "font-weight", "font-style", "font-variant-numeric", "line-height", "letter-spacing", "text-align", "text-transform", "text-decoration", "text-overflow", "white-space", "word-break", "vertical-align",
  "flex-direction", "flex-wrap", "flex-grow", "flex-shrink", "flex-basis", "align-items", "align-content", "align-self", "justify-content", "justify-items", "gap", "order",
  "grid-template-columns", "grid-template-rows", "grid-template-areas", "grid-area", "grid-column", "grid-row",
  "object-fit", "fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "font-kerning", "text-anchor", "dominant-baseline", "paint-order", "mix-blend-mode", "filter",
];

function inlineStyles(from: Element, to: Element): void {
  const cs = getComputedStyle(from);
  const out: string[] = [];
  for (const p of KEEP) {
    const v = cs.getPropertyValue(p);
    if (v) out.push(`${p}:${v}`);
  }
  (to as HTMLElement).setAttribute("style", out.join(";"));
  const a = from.children;
  const b = to.children;
  for (let i = 0; i < a.length && i < b.length; i++) inlineStyles(a[i]!, b[i]!);
}

/** A copy of `el` that draws alone: styles written in, canvases as pictures, controls' values kept. */
function standalone(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  inlineStyles(el, copy);
  const canvases = el.querySelectorAll("canvas");
  const copies = copy.querySelectorAll("canvas");
  canvases.forEach((c, i) => {
    const img = document.createElement("img");
    try {
      img.src = c.toDataURL("image/png");
    } catch {
      // A canvas the page may not read (a picture from elsewhere drawn on it) is left blank in the photograph.
    }
    img.setAttribute("style", copies[i]!.getAttribute("style") ?? "");
    img.width = c.clientWidth;
    img.height = c.clientHeight;
    copies[i]!.replaceWith(img);
  });
  // Nothing in a photograph runs or reaches out.
  copy.querySelectorAll("script, iframe, video, audio").forEach((n) => n.remove());
  return copy;
}

/** A copy of the stage taken now, to be developed into a picture later (`develop`): what leaving a screen keeps. */
export interface Exposure {
  copy: HTMLElement;
  w: number;
  h: number;
}

/** Copy the stage now, while it is still on screen (leaving a screen takes its copy before the next one draws). */
export function expose(el: HTMLElement): Exposure {
  const box = el.getBoundingClientRect();
  return { copy: standalone(el), w: Math.max(1, Math.round(box.width)), h: Math.max(1, Math.round(box.height)) };
}

/**
 * Take the photograph: wait one frame so a 3D stage has just drawn (its picture is readable only then), copy, and draw.
 * A JPEG data URL, or null when the browser would not make one.
 */
export async function photograph(el: HTMLElement, side = PHOTO_SIDE): Promise<string | null> {
  return develop(await new Promise<Exposure>((done) => requestAnimationFrame(() => done(expose(el)))), side);
}

/** Draw a copy into one picture: a JPEG data URL, or null when the browser would not make one. */
export async function develop({ copy, w, h }: Exposure, side = PHOTO_SIDE): Promise<string | null> {
  copy.style.width = `${w}px`;
  copy.style.height = `${h}px`;
  copy.style.position = "relative";
  copy.style.inset = "auto";
  copy.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  const ground = getComputedStyle(document.documentElement).getPropertyValue("--sse-ground").trim() || getComputedStyle(document.body).backgroundColor || "#000";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="100%" height="100%">${new XMLSerializer().serializeToString(copy)}</foreignObject></svg>`;
  const img = new Image();
  img.decoding = "sync";
  const ok = await new Promise<boolean>((done) => {
    img.onload = () => done(true);
    img.onerror = () => done(false);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  if (!ok) return null;
  const k = Math.min(Math.min(2, window.devicePixelRatio || 1), side / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext("2d");
  if (!g) return null;
  g.fillStyle = ground;
  g.fillRect(0, 0, c.width, c.height);
  try {
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85);
  } catch {
    return null;
  }
}
