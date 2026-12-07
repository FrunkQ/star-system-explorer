// Wireframe on an SVG map, through the one Wireframe module (renderer/src/wire-look.ts, WF1). Its sums need real
// colours, so the theme's own tokens are read off the element the map is drawn in; until it is in the page a plain
// pair stands in for one frame.
import { wireSvg, type WireInk, type WireLook, type WireSvg } from "../../../renderer/src/index.ts";

export { wireSvg, type WireLook, type WireSvg };

/** The ground and line ink a map's Wireframe draws with: the theme's ground and accent, as the element sees them. */
export function wireInk(el: Element | null): WireInk {
  if (!el || typeof getComputedStyle !== "function") return { ground: "white", line: "gray" };
  const cs = getComputedStyle(el);
  const ground = cs.getPropertyValue("--sse-ground").trim();
  const line = cs.getPropertyValue("--sse-accent").trim();
  return { ground: ground || "white", line: line || "gray" };
}
