// PC2 part 2: a still of the system view in True from a postcard's camera (postcards design, accepted 25 Nov). The
// same view the GM uses is drawn off screen with a private workspace (the GM's selection, camera and view are never
// touched): the pose's world chosen, and the camera put where the pose says through the view's port (step E, which
// brings the world to the centre first and says why when it cannot), the card's own HUD (off
// unless the card says on; design 8.5, a card is the view drawn again, so its HUD and sky are post production), the
// pose's exposure. Its worlds' surfaces are read as the live view reads them (and kept for it); the port's "proper"
// level says the worlds in view are read, and "rest" that the finish holds a sharp frame. The picture is the frame the
// finish calls sharp (its running mean of jittered frames, VP4/VP5), or, where the view never holds still (a living
// star), a few frames averaged here. Presentation only: a still never touches the kernel's state or the state hash.
import type { AimResult, Pose, PostcardView, ShipsAt, SystemScene, ViewContext } from "../../../ui-contract/src/index.ts";
import { DEFAULT_VIEW, fromPresent, stoppedAt } from "../../../ui-contract/src/index.ts";
import { systemChart } from "./index.svelte.ts";

export interface ViewPhoto {
  canvas: HTMLCanvasElement;
  backend: "webgpu" | "webgl2";
  /** Sharp: the finish's own mean of jittered frames was done; otherwise frames were averaged here. */
  sharp: boolean;
  ms: number;
  /** How it was made, in words, for the caption. */
  note: string;
}

export interface ViewPhotoOptions {
  ctx: ViewContext;
  scene: SystemScene;
  pose: Pose;
  /** The view it was made in (band, scale, HUD, sky); style and "Seen from" are set for a photograph. */
  view?: PostcardView;
  /** The second the picture is of, from the universe's present; the scene's bodies stand where they are then. Without it, the date in view. */
  at_s?: number;
  /**
   * Its giants wear the faces already read, whatever their date. A giant's face is of one date, and the view reads every
   * giant again for another: a small picture made of worlds on many dates would throw each one's face away for the next.
   */
  faces_as_read?: boolean;
  /** The craft there at that second (`ships_at`), drawn beside their worlds. */
  ships?: ShipsAt;
  /** When the system's star was born, universe seconds, where it is not the system in front (a visit's). */
  birth_s?: bigint;
  /** Pixels across and down. */
  width: number;
  height: number;
  /** Pixels drawn for each point of the page (default 1): a 4K still at 2 is laid out as 1920 by 1080, so stars, lines and names keep their size. */
  ratio?: number;
  /** Longest to wait for the world's surface and a sharp frame, ms (default 30 s); the last frame is kept then. */
  budget_ms?: number;
  /** Once frames have come, how long without a new one means the view is done (the finish stopped sharpening), ms. */
  quiet_ms?: number;
  /** Most frames averaged when the view never holds still long enough to call a frame sharp (default 8). */
  frames?: number;
  onProgress?: (words: string) => void;
}

/** Draw the system view in True from `pose`, off screen, and keep its sharp frame. */
export async function photographView(o: ViewPhotoOptions): Promise<ViewPhoto> {
  const t0 = performance.now();
  const budget = o.budget_ms ?? 30000;
  const quiet = o.quiet_ms ?? 1200;
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.dataset.stillOf = o.pose.about;
  // Off the page but laid out and painted, so the view sizes itself and its frames run.
  const ratio = o.ratio ?? 1;
  const [css_w, css_h] = [o.width / ratio, o.height / ratio];
  host.dataset.stillRatio = String(ratio);
  host.style.cssText = `position:fixed;left:-${css_w + 100}px;top:0;width:${css_w}px;height:${css_h}px;overflow:hidden;pointer-events:none;`;
  document.body.append(host);
  const view = { ...DEFAULT_VIEW, ...(o.view ?? {}), style: "true" as const, seen: "free" as const, hud: o.view?.hud === true, exposure: o.pose.exposure.mode };
  const ws = { ...o.ctx.workspace, selection: o.pose.about, view, aim: null, camera: null, select: () => {}, turned: () => {} };
  const ships = o.ships;
  if (o.at_s !== undefined && ws.time) {
    const at = fromPresent(o.at_s);
    const birth_s = o.birth_s ?? ws.birth_s ?? at;
    Object.assign(ws, { birth_s, time: { ...ws.time, now_s: at, view_s: at, rate: 0 }, clock: o.faces_as_read ? undefined : stoppedAt(Number(at - ws.time.epoch_s)) });
  }
  // Not in the one picture behind the levels: that is the screen's, and a card drawn in it took it from the view there and
  // half as long again to come (the two ships' card, 2 Jan 2027).
  const ctx: ViewContext = { ...o.ctx, picture: undefined, workspace: ws as ViewContext["workspace"], ...(ships ? { ships: () => ({ now: ships, at_s: ships.at_s, tracks: new Map() }) } : {}) };
  const out = document.createElement("canvas");
  out.width = o.width;
  out.height = o.height;
  const g = out.getContext("2d")!;
  // Frames are kept once the port has put the camera where the pose says and the worlds in view are read (its
  // "proper" level). While the view sharpens, each frame on its canvas is the finish's running mean of jittered frames
  // so far (VP4/VP5), so the latest is the best: it is kept, and the picture is done when the port says the view is at
  // rest (sharp), or the frames stop (the finish's time ran out). Where the view never holds still (a living star
  // turning on its own clock), up to `frames` frames are averaged here instead.
  let taking = false;
  let k = 0;
  let moving = 0;
  let sharp = false;
  let last = 0;
  let backend: "webgpu" | "webgl2" = "webgl2";
  const most = Math.max(1, Math.round(o.frames ?? 8));
  const onFrame = (e: Event) => {
    const d = (e as CustomEvent<{ canvas: HTMLCanvasElement; rest: string; backend: "webgpu" | "webgl2" }>).detail;
    if (!d?.canvas) return;
    if (!taking) return;
    backend = d.backend;
    last = performance.now();
    k++;
    // Same task as the draw: the canvas still holds the frame.
    if (d.rest === "sharpening" || d.rest === "sharp") {
      moving = 0;
      g.globalAlpha = 1;
      g.drawImage(d.canvas, 0, 0, o.width, o.height);
      sharp = d.rest === "sharp";
      return;
    }
    sharp = false;
    // Waiting to sharpen: a plain frame, the picture so far. Moving (it never holds still): averaged here.
    g.globalAlpha = d.rest === "moving" ? 1 / (moving + 1) : 1;
    g.drawImage(d.canvas, 0, 0, o.width, o.height);
    moving = d.rest === "moving" ? moving + 1 : 0;
    if (moving >= most) enough?.();
  };
  let enough: (() => void) | null = null;
  const enoughFrames = new Promise<void>((r) => (enough = r));
  host.addEventListener("sse-frame", onFrame);
  const mounted = systemChart.mount(host, ctx, o.scene);
  // With the HUD on, the names the view writes over its picture (buttons, not in the drawn frame) are laid onto the
  // still where they stood, so the card says what the view said.
  let names: { name: string; x: number; y: number; ink: string; ground: string }[] = [];
  const port = mounted.port;
  const left = () => Math.max(0, budget - (performance.now() - t0));
  const timeUp = () => new Promise<"late">((r) => setTimeout(() => r("late"), left()));
  try {
    if (!port) throw new Error("the system view has no camera port");
    o.onProgress?.("Framing…");
    const aimed = await Promise.race<AimResult | "late">([port.aim(o.pose), timeUp()]);
    if (aimed === "late") throw new Error("the view did not take the postcard's camera in time");
    if (!aimed.ok) throw new Error(`the view could not take the postcard's camera: ${aimed.why}`);
    // Frames from here on are kept; each later one draws over the last, so the frames before the worlds are read are
    // only the picture so far.
    taking = true;
    o.onProgress?.("Reading the world's surface…");
    await Promise.race([port.settled("proper"), timeUp()]);
    o.onProgress?.("Taking the picture…");
    // Done: at rest (sharp, every world in view read), or enough frames of a view that never holds still, or quiet
    // since the last frame (the finish ran out of time to sharpen), or the budget spent.
    let quietTimer: ReturnType<typeof setTimeout> | null = null;
    const quietly = new Promise<void>((res) => {
      const look = () => {
        const now = performance.now();
        if (k > 0 && now - last >= quiet) return res();
        quietTimer = setTimeout(look, Math.max(16, k > 0 ? quiet - (now - last) : quiet));
      };
      look();
    });
    await Promise.race([port.settled("rest"), enoughFrames, quietly, timeUp()]);
    if (quietTimer) clearTimeout(quietTimer);
    if (view.hud)
      // Each in the colours the view writes it in (the theme's, read from the name itself): no colour is named here.
      names = [...host.querySelectorAll<HTMLElement>("[aria-roledescription='3D chart'] .pin")].map((b) => {
        const label = b.querySelector<HTMLElement>(".name");
        const cs = label ? getComputedStyle(label) : getComputedStyle(b);
        return { name: b.getAttribute("aria-label")?.split(",")[0] ?? "", x: Number(b.dataset.x) * ratio, y: Number(b.dataset.y) * ratio, ink: cs.color, ground: cs.backgroundColor };
      }).filter((n) => n.name && Number.isFinite(n.x) && Number.isFinite(n.y) && n.x >= 0 && n.y >= 0 && n.x <= o.width && n.y <= o.height);
  } finally {
    host.removeEventListener("sse-frame", onFrame);
    mounted.dispose();
    host.remove();
  }
  g.globalAlpha = 1;
  if (names.length) {
    const px = Math.max(11, Math.round(o.height / 60));
    g.font = `${px}px sans-serif`;
    g.textBaseline = "middle";
    for (const n of names) {
      const x = n.x + px * 0.7;
      const tw = g.measureText(n.name).width;
      g.fillStyle = n.ground;
      g.fillRect(x - px * 0.25, n.y - px * 0.65, tw + px * 0.5, px * 1.3);
      g.fillStyle = n.ink;
      g.fillText(n.name, x, n.y);
    }
  }
  const kept = k > 0;
  if (!kept) throw new Error("the view drew no frame in True on this device");
  const ms = performance.now() - t0;
  const secs = Math.round(ms / 100) / 10;
  const how = moving > 0 ? `${moving} frame${moving === 1 ? "" : "s"} averaged (the view does not hold still)` : sharp ? "held still until the finish had sharpened it" : "held still while the finish sharpened it as far as this device had time for";
  const note = `The system view in True from the postcard's camera, drawn off screen at ${o.width} by ${o.height} px, ${how} (${secs} s).${view.hud ? " With the HUD: orbit lines and names over the picture." : ""}`;
  return { canvas: out, backend, sharp, ms, note };
}
