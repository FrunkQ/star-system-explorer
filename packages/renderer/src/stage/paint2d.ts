// The plain 2D picture of any stage scene, for a device with no GPU (world stage design: the 2D fallback stays, Alex's
// standing rule "always a picture"). Every item a disc in its colour (a world's mean surface colour, a star's own),
// nearest last; lines and dots projected; pictures added as light are left out and the view says so in its own words.
// A level with a better 2D form (the globe's canvas tier, a galaxy's tilted picture) hands the stage its own painter.
import type { GpuDraw } from "../gpu.ts";
import { srgb255 } from "../srgb.ts";
import { discPx, projectPoint, type StageCamera } from "./project.ts";

const css = (rgb: readonly number[]) => `rgb(${Math.round(rgb[0]!)}, ${Math.round(rgb[1]!)}, ${Math.round(rgb[2]!)})`;

/** A chart's tints (gpu.ts GpuWash), as the page mixes them. A strip with any of it behind the eye is left out. */
export function paintWashes(g: CanvasRenderingContext2D, washes: GpuDraw["washes"], at: (q: GpuDraw["forward"]) => { x: number; y: number } | null): void {
  for (const wash of washes ?? []) {
    const loops = [wash.inner, wash.outer].map((l) => l.map((q) => at(q)));
    if (loops.some((l) => l.some((p) => !p))) continue;
    g.beginPath();
    for (const l of loops) l.forEach((p, i) => (i ? g.lineTo(p!.x, p!.y) : g.moveTo(p!.x, p!.y)));
    for (const [colour, share] of wash.tints) {
      g.fillStyle = colour;
      g.globalAlpha = share;
      g.fill("evenodd");
    }
  }
  g.globalAlpha = 1;
}

/** Draw `scene` seen by `cam` onto `g`, `w` by `h` drawing pixels. */
export function paintScene(g: CanvasRenderingContext2D, scene: Omit<GpuDraw, "forward" | "up" | "fovY" | "width" | "height">, cam: StageCamera, w: number, h: number): void {
  g.setTransform(1, 0, 0, 1, 0, 0);
  // Space is black in True (a physical choice); the chart's styles keep their ground.
  g.fillStyle = (scene.light && !scene.light.ground) || scene.space ? "#000" : scene.ground;
  g.fillRect(0, 0, w, h);
  paintWashes(g, scene.washes, (q) => projectPoint(cam, w, h, q));
  g.lineWidth = Math.max(1, Math.round(w / 900));
  for (const line of scene.rings) {
    g.strokeStyle = line.colour;
    g.beginPath();
    let pen = false;
    for (const q of line.points) {
      const p = projectPoint(cam, w, h, q);
      if (!p) {
        pen = false;
        continue;
      }
      if (pen) g.lineTo(p.x, p.y);
      else g.moveTo(p.x, p.y);
      pen = true;
    }
    g.stroke();
  }
  for (const d of scene.dots ?? []) {
    g.fillStyle = d.colour;
    g.globalAlpha = d.glow ?? 1;
    const s = d.size ?? 1;
    for (const q of d.points) {
      const p = projectPoint(cam, w, h, q);
      if (p) g.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }
    g.globalAlpha = 1;
  }
  const drawn = scene.items
    .map((it) => ({ it, p: projectPoint(cam, w, h, it.rel) }))
    .filter((x): x is { it: (typeof scene.items)[number]; p: NonNullable<ReturnType<typeof projectPoint>> } => !!x.p)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { it, p } of drawn) {
    const r = Math.max(1, discPx(cam, w, h, it.radius, p.depth));
    g.fillStyle = typeof it.emit === "number" ? css([255 * it.emit, 255 * it.emit, 255 * it.emit]) : it.emit ? css(it.emit.map(srgb255)) : it.surface ? css(it.surface.texture.mean) : it.colour;
    g.beginPath();
    g.arc(p.x, p.y, r, 0, 2 * Math.PI);
    g.fill();
  }
}
