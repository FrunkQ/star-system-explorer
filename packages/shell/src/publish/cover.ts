// The listing pictures' drawing (Alex, 9 Dec 2026 13:15; ui-contract push-pictures.ts holds the shapes and limits).
// One auto cover per push, 1200 by 630: the view as the GM sees it for a campaign (Explorers drew a "system image" for
// V3 worlds; the app has the real one), the pack's built ships drawn small from their parts for a ship pack ("mini
// ships"), or a symbol for its kind for the rest (physics, rules, looks...). Title, maker and what it holds go along
// the foot. And every picture the maker adds is shrunk to the store's limits here, before it is sent.
import { buildShape, type BuildRecipe, type Piece } from "../../../renderer/src/index.ts";
import { COVER_SIZE, PICTURE_LIMITS, fitSize, toBase64, type CoverStyle, type CoverSymbol, type PartsPalette, type PictureMime, type PushPicture } from "../../../ui-contract/src/index.ts";

const INK = "#ECEFF4";
const DIM = "rgba(236,239,244,0.66)";
const ACCENT = "#E0A030";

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

/** What the cover is drawn from, beside its style. */
export interface CoverInput {
  style: CoverStyle;
  title: string;
  maker?: string;
  /** What it holds, in a line ("3 designs, 12 parts"). */
  holds?: string;
  /** The view as the GM sees it (a campaign's cover), drawn at the cover's size. */
  view?: () => Promise<HTMLCanvasElement | null>;
  /** The designs to draw small, by id, with the parts they are built from. */
  designs?: { id: string; name: string; build: BuildRecipe }[];
  palette?: PartsPalette;
}

/** Draw the auto cover. Never fails: a view that cannot be drawn falls back to the symbol. */
export async function drawCover(o: CoverInput): Promise<PushPicture | null> {
  const { width: W, height: H } = COVER_SIZE;
  const c = canvas(W, H);
  const g = c.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#0B0F1A");
  sky.addColorStop(1, "#151619");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  let drawn = false;
  if (o.style.style === "view" && o.view) {
    const v = await o.view().catch(() => null);
    if (v) {
      // Cover the frame, cropping the longer side.
      const k = Math.max(W / v.width, H / v.height);
      g.drawImage(v, (W - v.width * k) / 2, (H - v.height * k) / 2, v.width * k, v.height * k);
      drawn = true;
    }
  }
  if (!drawn && o.style.style === "ships" && o.designs?.length && o.palette) drawn = drawShips(g, o.designs, o.palette, { x: 40, y: 40, w: W - 80, h: H - 200 });
  if (!drawn) drawSymbol(g, o.style.style === "symbol" ? o.style.symbol : o.style.style === "ships" ? "parts" : "world", W / 2, (H - 120) / 2, 150);
  // The foot: a band with the title, the maker and what it holds.
  const foot = g.createLinearGradient(0, H - 200, 0, H);
  foot.addColorStop(0, "rgba(11,15,26,0)");
  foot.addColorStop(0.45, "rgba(11,15,26,0.82)");
  foot.addColorStop(1, "rgba(11,15,26,0.94)");
  g.fillStyle = foot;
  g.fillRect(0, H - 200, W, 200);
  g.fillStyle = ACCENT;
  g.fillRect(48, H - 118, 64, 4);
  g.fillStyle = INK;
  g.font = "600 52px system-ui, sans-serif";
  g.textBaseline = "alphabetic";
  g.fillText(clip(g, o.title || "Untitled", W - 96), 48, H - 62);
  g.fillStyle = DIM;
  g.font = "26px system-ui, sans-serif";
  const line = [o.maker ? `by ${o.maker}` : "", o.holds ?? ""].filter(Boolean).join("  ·  ");
  if (line) g.fillText(clip(g, line, W - 96), 48, H - 24);
  const p = await canvasPicture(c);
  return p ? { ...p, auto: true } : null;
}

function clip(g: CanvasRenderingContext2D, text: string, w: number): string {
  if (g.measureText(text).width <= w) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > w) t = t.slice(0, -1);
  return `${t}…`;
}

/** The pack's ships side by side, each a side view of its parts, all at one scale so their sizes compare. */
function drawShips(g: CanvasRenderingContext2D, designs: NonNullable<CoverInput["designs"]>, palette: PartsPalette, box: { x: number; y: number; w: number; h: number }): boolean {
  const shapes = designs
    .map((d) => {
      try {
        const s = buildShape(d.build, palette);
        return s.pieces.length ? { d, s } : null;
      } catch {
        return null;
      }
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  if (!shapes.length) return false;
  // Rows: up to three ships a row, the longest setting the scale.
  const perRow = Math.min(3, shapes.length);
  const rows = Math.ceil(shapes.length / perRow);
  const cellW = box.w / perRow;
  const cellH = box.h / rows;
  const longest = Math.max(...shapes.map((x) => x.s.length_m || 1));
  const widest = Math.max(...shapes.map((x) => x.s.across_m || 1));
  const k = Math.min((cellW * 0.86) / longest, (cellH * 0.62) / widest);
  shapes.forEach(({ d, s }, i) => {
    const cx = box.x + (i % perRow) * cellW + cellW / 2;
    const cy = box.y + Math.floor(i / perRow) * cellH + cellH * 0.45;
    sideView(g, s.pieces, cx - (s.length_m * k) / 2, cy, k);
    g.fillStyle = DIM;
    g.font = "20px system-ui, sans-serif";
    g.textAlign = "center";
    g.fillText(clip(g, d.name, cellW - 16), cx, box.y + Math.floor(i / perRow) * cellH + cellH * 0.92);
    g.textAlign = "left";
  });
  return true;
}

/** A side view (x along, z up) of a ship's pieces: bodies as their outline from r0 to r1, panels as thin plates. */
function sideView(g: CanvasRenderingContext2D, pieces: readonly Piece[], x0: number, cy: number, k: number): void {
  const minX = Math.min(0, ...pieces.map((p) => p.x0));
  for (const p of pieces) {
    const a = x0 + (p.x0 - minX) * k;
    const b = x0 + (p.x1 - minX) * k;
    const z = cy - p.z * k;
    g.beginPath();
    if (p.shape === "panel") {
      const span = (p.span ?? 0) * k;
      const roll = ((p.roll_deg ?? 0) * Math.PI) / 180;
      const up = Math.sin(roll) * span; // how far the panel reaches up or down in a side view
      g.rect(a, Math.min(z, z - up), Math.max(1, b - a), Math.max(2, Math.abs(up)));
      g.fillStyle = "rgba(43,95,168,0.75)";
    } else if (p.axis) {
      const r = Math.max(p.r0, p.r1) * k;
      const lo = (p.a0 ?? 0) * k;
      const hi = (p.a1 ?? 0) * k;
      if (p.axis === "z") g.rect(a, cy - p.z * k - hi, Math.max(1, b - a), Math.max(2, hi - lo));
      else g.rect((a + b) / 2 - r, z - r, 2 * r, 2 * r);
      g.fillStyle = "rgba(200,206,214,0.9)";
    } else {
      g.moveTo(a, z - p.r0 * k);
      g.lineTo(b, z - p.r1 * k);
      g.lineTo(b, z + p.r1 * k);
      g.lineTo(a, z + p.r0 * k);
      g.closePath();
      g.fillStyle = p.system === "drive" ? "rgba(224,160,48,0.9)" : p.system === "radiators" ? "rgba(200,64,42,0.75)" : "rgba(200,206,214,0.9)";
    }
    g.fill();
  }
}

/** A plain symbol per kind, drawn with lines (no font glyphs, so it looks the same everywhere). */
export function drawSymbol(g: CanvasRenderingContext2D, s: CoverSymbol, cx: number, cy: number, r: number): void {
  g.save();
  g.strokeStyle = INK;
  g.fillStyle = INK;
  g.lineWidth = 6;
  g.lineCap = "round";
  g.lineJoin = "round";
  const ring = (rx: number, ry: number, rot = 0) => (g.beginPath(), g.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2), g.stroke());
  const dot = (x: number, y: number, d: number) => (g.beginPath(), g.arc(x, y, d, 0, Math.PI * 2), g.fill());
  switch (s) {
    case "physics": {
      // An atom: three tilted orbits round a nucleus.
      for (const rot of [0, Math.PI / 3, -Math.PI / 3]) ring(r, r * 0.36, rot);
      g.fillStyle = ACCENT;
      dot(cx, cy, r * 0.12);
      break;
    }
    case "rules": {
      // A die, five showing.
      const h = r * 0.8;
      g.beginPath();
      g.roundRect(cx - h, cy - h, 2 * h, 2 * h, h * 0.22);
      g.stroke();
      for (const [x, y] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]] as const) dot(cx + x * h * 0.5, cy + y * h * 0.5, h * 0.12);
      break;
    }
    case "looks": {
      // A frame with a horizon and a sun.
      g.beginPath();
      g.rect(cx - r, cy - r * 0.7, 2 * r, 1.4 * r);
      g.stroke();
      g.beginPath();
      g.moveTo(cx - r, cy + r * 0.3);
      g.lineTo(cx - r * 0.3, cy - r * 0.1);
      g.lineTo(cx + r * 0.2, cy + r * 0.2);
      g.lineTo(cx + r, cy - r * 0.2);
      g.stroke();
      g.fillStyle = ACCENT;
      dot(cx + r * 0.5, cy - r * 0.35, r * 0.13);
      break;
    }
    case "parts": {
      // Three modules clipped on a line, an engine bell behind.
      g.beginPath();
      g.moveTo(cx - r, cy - r * 0.25);
      g.lineTo(cx - r * 1.25, cy - r * 0.45);
      g.lineTo(cx - r * 1.25, cy + r * 0.45);
      g.lineTo(cx - r, cy + r * 0.25);
      g.closePath();
      g.stroke();
      for (const x of [-1, -0.3, 0.4]) (g.beginPath(), g.rect(cx + x * r, cy - r * 0.3, r * 0.6, r * 0.6), g.stroke());
      g.beginPath();
      g.moveTo(cx + r, cy - r * 0.3);
      g.lineTo(cx + r * 1.3, cy);
      g.lineTo(cx + r, cy + r * 0.3);
      g.stroke();
      break;
    }
    case "tags": {
      // A label with its hole.
      g.beginPath();
      g.moveTo(cx - r, cy - r * 0.5);
      g.lineTo(cx + r * 0.5, cy - r * 0.5);
      g.lineTo(cx + r, cy);
      g.lineTo(cx + r * 0.5, cy + r * 0.5);
      g.lineTo(cx - r, cy + r * 0.5);
      g.closePath();
      g.stroke();
      dot(cx + r * 0.45, cy, r * 0.1);
      break;
    }
    case "world": {
      // A star and two orbits with their worlds.
      g.fillStyle = ACCENT;
      dot(cx, cy, r * 0.18);
      g.fillStyle = INK;
      ring(r * 0.55, r * 0.55);
      ring(r, r);
      dot(cx + r * 0.55, cy, r * 0.07);
      dot(cx - r * 0.7, cy - r * 0.71, r * 0.1);
      break;
    }
    default: {
      // A box, lid open.
      g.beginPath();
      g.rect(cx - r * 0.8, cy - r * 0.3, r * 1.6, r);
      g.moveTo(cx - r * 0.8, cy - r * 0.3);
      g.lineTo(cx - r, cy - r * 0.7);
      g.lineTo(cx + r * 0.6, cy - r * 0.7);
      g.lineTo(cx + r * 0.8, cy - r * 0.3);
      g.stroke();
    }
  }
  g.restore();
}
