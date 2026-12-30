// Draws the curved glass of a CRT look over anything on the page (ui-contract crt-glass.ts has the sum and the kept
// choice), and sends each press on it to what the eye sees there. The picture is bent as it is put on the screen, words,
// drawings and pictures alike; the page's own boxes stay where they were, which is why presses are moved.
import { deviceGlass, glassAt, glassReach, keepGlass, throughGlass } from "../../ui-contract/src/index.ts";
import { oldScreens } from "./old-screens.svelte.ts";

let kept = $state(deviceGlass());
/** How curved the glass is on this device, 0 to 1: one choice for every CRT look, the campaign's CRT level until it is made. */
export const crtGlass = {
  get strength(): number {
    return kept ?? glassAt(oldScreens.now.level);
  },
  set strength(s: number) {
    kept = s;
    keepGlass(s);
  },
};

const SVG = "http://www.w3.org/2000/svg";
/** The map is smooth, so a small one stretched over the picture is as good. */
const MAP = 128;
/** The strength's map: how far each point looks aside, as shares of the reach, in red (across) and green (down). */
function glassMap(w: number, h: number, strength: number): string {
  const c = document.createElement("canvas");
  c.width = c.height = MAP;
  const g = c.getContext("2d")!;
  const px = g.createImageData(MAP, MAP);
  const reach = glassReach(w, h, strength);
  for (let j = 0; j < MAP; j++)
    for (let i = 0; i < MAP; i++) {
      const [u, v] = [(i + 0.5) / MAP, (j + 0.5) / MAP];
      const [a, b] = throughGlass(u, v, strength);
      const o = 4 * (j * MAP + i);
      px.data[o] = Math.round(127.5 + (127.5 * (a - u) * w) / reach);
      px.data[o + 1] = Math.round(127.5 + (127.5 * (b - v) * h) / reach);
      px.data[o + 3] = 255;
    }
  g.putImageData(px, 0, 0);
  return c.toDataURL();
}

const MOVED = ["pointerdown", "pointermove", "pointerup", "mousedown", "mousemove", "mouseup", "click", "dblclick", "contextmenu", "wheel"] as const;
/** Things the browser works by itself: a press on one goes to it as it came. */
const NATIVE = "input, select, textarea, option, video, audio, [contenteditable]";
let made = 0;

/** Bends an element (`strength` 0: not at all). `presses`: it holds things to press. */
export function curvedGlass(node: HTMLElement, opts: { strength: number; presses?: boolean }) {
  let { strength, presses } = opts;
  const id = `sse-crt-glass-${++made}`;
  let svg: SVGSVGElement | null = null;
  let size = "";
  const ours = new WeakSet<Event>();
  const off = () => {
    svg?.remove();
    svg = null;
    size = "";
    node.style.filter = "";
    delete node.dataset.crtGlass;
  };
  const draw = () => {
    const [w, h] = [node.offsetWidth, node.offsetHeight];
    if (!(strength > 0) || !w || !h) return off();
    if (size === `${w},${h},${strength}`) return;
    size = `${w},${h},${strength}`;
    if (!svg) {
      svg = document.createElementNS(SVG, "svg");
      svg.setAttribute("aria-hidden", "true");
      svg.setAttribute("style", "position:absolute;width:0;height:0");
      document.body.append(svg);
    }
    const part = (name: string, of: Record<string, string | number>) => {
      const e = document.createElementNS(SVG, name);
      for (const [k, v] of Object.entries(of)) e.setAttribute(k, String(v));
      return e;
    };
    const box = { x: 0, y: 0, width: w, height: h };
    const bend = part("filter", { id, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB", ...box });
    // A displacement of 0.5 is none: the scale is the whole span, both ways.
    bend.append(
      part("feImage", { href: glassMap(w, h, strength), preserveAspectRatio: "none", ...box, result: "map" }),
      part("feDisplacementMap", { in: "SourceGraphic", in2: "map", scale: 2 * glassReach(w, h, strength), xChannelSelector: "R", yChannelSelector: "G" }),
    );
    svg.replaceChildren(bend);
    node.style.filter = `url(#${id})`;
    node.dataset.crtGlass = String(strength);
  };
  const move = (e: Event) => {
    const m = e as PointerEvent & WheelEvent;
    // A press made from the keyboard has no place.
    if (!(strength > 0) || !presses || ours.has(e) || (e.type === "click" && m.detail === 0)) return;
    const r = node.getBoundingClientRect();
    // A press on the dark rim is for what stands nearest inside it.
    const inside = (t: number, px: number) => Math.min(1 - 1 / px, Math.max(1 / px, t));
    const [a, b] = throughGlass((m.clientX - r.left) / r.width, (m.clientY - r.top) / r.height, strength);
    const [x, y] = [r.left + inside(a, r.width) * r.width, r.top + inside(b, r.height) * r.height];
    const at = e.target as Element;
    const holds = "pointerId" in e && at.hasPointerCapture?.(m.pointerId);
    const to = holds ? at : document.elementFromPoint(x, y);
    if (to === at && at.closest(NATIVE)) return;
    e.stopImmediatePropagation();
    if (!to || !node.contains(to)) return void e.preventDefault();
    const init = { bubbles: true, cancelable: true, composed: true, view: window, detail: m.detail, clientX: x, clientY: y, screenX: m.screenX + x - m.clientX, screenY: m.screenY + y - m.clientY, button: m.button, buttons: m.buttons, ctrlKey: m.ctrlKey, shiftKey: m.shiftKey, altKey: m.altKey, metaKey: m.metaKey };
    const next =
      e.type === "wheel"
        ? new WheelEvent(e.type, { ...init, deltaX: m.deltaX, deltaY: m.deltaY, deltaMode: m.deltaMode })
        : e.type.startsWith("pointer")
          ? new PointerEvent(e.type, { ...init, pointerId: m.pointerId, pointerType: m.pointerType, isPrimary: m.isPrimary, pressure: m.pressure, width: m.width, height: m.height })
          : new MouseEvent(e.type, init);
    ours.add(next);
    const goes = to.dispatchEvent(next);
    // A click has now been done on the thing seen; the one under the finger must not be done as well.
    if (!goes || e.type === "click") e.preventDefault();
    else if (e.type === "mousedown" && to !== at) {
      e.preventDefault();
      to.closest<HTMLElement>("a[href], button, input, select, textarea, [tabindex]")?.focus();
    }
  };
  for (const t of MOVED) node.addEventListener(t, move, { capture: true, passive: false });
  const watch = new ResizeObserver(draw);
  watch.observe(node);
  draw();
  return {
    update(o: { strength: number; presses?: boolean }) {
      ({ strength, presses } = o);
      draw();
    },
    destroy() {
      for (const t of MOVED) node.removeEventListener(t, move, { capture: true });
      watch.disconnect();
      off();
    },
  };
}
