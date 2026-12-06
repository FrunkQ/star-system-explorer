// Wireframe's looks on an SVG map. STAND-IN: the shared Wireframe module (thread "Build Wireframe looks for every
// level", WF1) will export `wireSvg` from renderer/src/wire-look.ts and `WireLook` from ui-contract; this file has the
// same shape so the Local galaxy map swaps its import when that lands, and every level's Wireframe then looks alike.

export type WireLook = "lines" | "vector" | "flat" | "flat-lit";

export interface WireInk {
  ground: string;
  line: string;
}

export interface WireSvg {
  line: { stroke: string; strokeWidth: number; strokeOpacity: number };
  face: { fill: string; fillOpacity: number; stroke: string };
  dot: { fill: string; r: number };
  blend: "normal" | "screen";
}

export function wireSvg(look: WireLook, ink: WireInk): WireSvg {
  const vector = look === "vector";
  const flat = look === "flat" || look === "flat-lit";
  return {
    line: { stroke: ink.line, strokeWidth: vector ? 1.2 : 0.8, strokeOpacity: vector ? 0.95 : 0.8 },
    face: { fill: flat ? ink.line : "none", fillOpacity: flat ? (look === "flat-lit" ? 0.35 : 0.2) : 0, stroke: ink.line },
    dot: { fill: ink.line, r: vector ? 1.6 : 1.1 },
    blend: vector ? "screen" : "normal",
  };
}
