// A postcard's still of a ship design (the Shipyard, push-to-store PS4: a ship pack's listing picture comes from the
// one camera). The same builder the GM uses is mounted off screen, as the picture alone, on the kept design's build;
// the camera is put where the pose says through the builder's port, and the frames it then draws are kept until it
// has been quiet a moment (the builder's picture holds still once drawn). True draws the 3D build; Wireframe draws the
// card's wire look. Presentation only: a still never touches the kernel's state.
import { mount, unmount } from "svelte";
import type { AimResult, Pose, PostcardView, ViewContext, ViewPort } from "../../../ui-contract/src/index.ts";
import { designById, type ShipState } from "../../../ui-contract/src/index.ts";
import { dressed, type BuildRecipe } from "../../../renderer/src/index.ts";
import { ShipBuilder } from "../../ship/src/index.ts";

/** What a ship design's postcard names: `design:<id>`, a design kept in the campaign, and `design:<id>#<state>` for the
 * ship standing in one of its states (YD19). */
export const DESIGN_ABOUT = "design:";

export interface BuildPhoto {
  canvas: HTMLCanvasElement;
  backend: "webgpu" | "webgl2";
  ms: number;
  note: string;
}

export interface BuildPhotoOptions {
  ctx: ViewContext;
  pose: Pose;
  view: PostcardView;
  width: number;
  height: number;
  /** Pixels drawn for each point of the page (default 1), as photograph-view.ts has it. */
  ratio?: number;
  /** Longest to wait for the build to be drawn, ms (default 20 s). */
  budget_ms?: number;
  /** Once frames have come, this long without a new one means the picture is done, ms (default 600). */
  quiet_ms?: number;
}

/** The kept design a pose names, read from the campaign: its build and name, or why it cannot be drawn. */
export async function designBuild(ctx: ViewContext, about: string): Promise<{ build: BuildRecipe; name: string; states: ShipState[]; state: string | null } | string> {
  if (!about.startsWith(DESIGN_ABOUT)) return "It is not a ship design's postcard.";
  const [id, state] = about.slice(DESIGN_ABOUT.length).split("#") as [string, string?];
  const d = await designById(ctx.session, id);
  if (!d) return "The ship design it shows is not kept in this campaign any more: keep the build as a design, then take the postcard again.";
  if (!("build" in d.design.made)) return "This design has no build of parts to draw.";
  const states = d.design.states ?? [];
  const at = states.find((x) => x.id === state) ?? states[0];
  // In its own paint, as the builder opens it: the look is the design's, beside the build.
  return { build: dressed(d.design.made.build as BuildRecipe, d.design.look), name: d.name, states, state: at?.id ?? null };
}

/** The builder's stage colour, as the page's theme gives it. */
function stageColour(host: HTMLElement): string {
  const probe = document.createElement("i");
  probe.style.color = "var(--b-stage)";
  (host.querySelector(".stage") ?? host).append(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c;
}

/** Draw a kept ship design from `pose`, off screen, and keep the last frame. */
export async function photographBuild(o: BuildPhotoOptions): Promise<BuildPhoto> {
  const t0 = performance.now();
  const budget = o.budget_ms ?? 20000;
  const quiet = o.quiet_ms ?? 600;
  const got = await designBuild(o.ctx, o.pose.about);
  if (typeof got === "string") throw new Error(got);
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.dataset.stillOf = o.pose.about;
  // The builder's read-only frame is 360 px tall unless told: it takes the still's own height, or every ship is squashed.
  // Off the page but laid out and painted, so the builder sizes its stage and its frames run.
  const ratio = o.ratio ?? 1;
  const [css_w, css_h] = [o.width / ratio, o.height / ratio];
  host.dataset.stillRatio = String(ratio);
  host.style.cssText = `position:fixed;left:-${css_w + 100}px;top:0;width:${css_w}px;height:${css_h}px;overflow:hidden;pointer-events:none;display:grid;--builder-height:${css_h}px;`;
  document.body.append(host);
  const out = document.createElement("canvas");
  out.width = o.width;
  out.height = o.height;
  const g = out.getContext("2d")!;
  let taking = false;
  let k = 0;
  let last = 0;
  let backend: "webgpu" | "webgl2" = "webgl2";
  let backdrop = "";
  const onFrame = (e: Event) => {
    const d = (e as CustomEvent<{ canvas: HTMLCanvasElement; backend: "webgpu" | "webgl2" }>).detail;
    if (!taking || !d?.canvas) return;
    backend = d.backend;
    last = performance.now();
    k++;
    // Same task as the draw: the canvas still holds the frame. The stage may be a little off the still's size (the
    // builder's own frame): laid on to fill it.
    // The builder's canvas is see-through over its stage: the stage's own colour goes under it, or a saved picture has
    // no background and shows whatever it is laid on.
    g.fillStyle = backdrop;
    g.fillRect(0, 0, o.width, o.height);
    g.drawImage(d.canvas, 0, 0, o.width, o.height);
  };
  host.addEventListener("sse-frame", onFrame);
  let port: ViewPort | null = null;
  const look = o.view.style === "wireframe" ? "wire" : "3d";
  const ws = { ...o.ctx.workspace, view: o.view, camera: null, aim: null, select: () => {}, turned: () => {} };
  const ctx: ViewContext = { ...o.ctx, workspace: ws as ViewContext["workspace"] };
  const c = mount(ShipBuilder, { target: host, props: { ctx, saved: got.build, readonly: true, still: true, states: got.states, standing: got.state ? { state: got.state } : null, about: o.pose.about, look, onport: (p: ViewPort | null) => (port = p) } });
  const left = () => Math.max(0, budget - (performance.now() - t0));
  const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  try {
    // The build is drawn once its parts are read: until then its camera cannot be placed ("the build is not drawn
    // yet"), so the aim is asked again until it lands or the time is up.
    let aimed: AimResult | null = null;
    while (left() > 0) {
      if (port) {
        aimed = await (port as ViewPort).aim(o.pose);
        if (aimed.ok) break;
      }
      await pause(100);
    }
    if (!aimed) throw new Error("the ship builder did not start in time");
    if (!aimed.ok) throw new Error(`the ship builder could not take the postcard's camera: ${aimed.why}`);
    backdrop = stageColour(host);
    taking = true;
    await (port as unknown as ViewPort).drawn();
    while (left() > 0 && (k === 0 || performance.now() - last < quiet)) await pause(Math.max(16, quiet / 4));
  } finally {
    host.removeEventListener("sse-frame", onFrame);
    void unmount(c);
    host.remove();
  }
  if (k === 0) throw new Error("the ship builder drew no frame on this device");
  const ms = performance.now() - t0;
  const style = look === "wire" ? `in Wireframe (${o.view.wire ?? "lines"})` : "in 3D";
  return { canvas: out, backend, ms, note: `${got.name}, the ship builder ${style} from the postcard's camera, drawn off screen at ${o.width} by ${o.height} px (${Math.round(ms / 100) / 10} s).` };
}
