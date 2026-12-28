// Wireframe looks (WF1, megastructures design section 13, accepted by Alex 29 Nov 2026): "Flat and flat-lit could be
// options you get if you keep clicking on the wireframe button to cycle through a few options. Maybe a wireframe with
// brighter points so it looks like a vector screen. UI just uses the users preference whenever asked for wireframe. It
// should be universal." One list of looks, one cycle, one device preference; the renderer's wire-look.ts draws them.
// Presentation only: never in the campaign, never a lens (Wireframe is illustrative, Alex 1 Dec 2026).

/** Lines: feature edges, see-through. Vector: the same edges added as light, brighter dots where they meet. Flat:
 * hidden lines removed, faces filled in the ground's colour. Flat lit: faces shaded by one light, one tone each. */
export const WIRE_LOOKS = ["lines", "vector", "flat", "flat-lit"] as const;
export type WireLook = (typeof WIRE_LOOKS)[number];
export const DEFAULT_WIRE_LOOK: WireLook = "lines";
export const WIRE_LOOK_WORDS: Record<WireLook, string> = { lines: "Lines", vector: "Vector", flat: "Flat", "flat-lit": "Flat lit" };
/** What each look is, as the Wireframe button's title. */
export const WIRE_LOOK_SAYS: Record<WireLook, string> = {
  lines: "Edges only, see-through. Press Wireframe again for Vector.",
  vector: "Edges added as light, brighter where they meet, as on a vector screen. Press again for Flat.",
  flat: "Hidden lines removed: faces filled, edges on top. Press again for Flat lit.",
  "flat-lit": "Faces shaded by one light, one tone each, edges on top. Press again for Lines.",
};

/** The look after this one, round to the first (each press on Wireframe while it is shown). */
export function nextWireLook(l: WireLook | undefined): WireLook {
  const i = WIRE_LOOKS.indexOf(l ?? DEFAULT_WIRE_LOOK);
  return WIRE_LOOKS[(i + 1) % WIRE_LOOKS.length]!;
}

/** A kept look, read back: anything else is Lines. */
export function readWireLook(v: unknown): WireLook {
  return (WIRE_LOOKS as readonly unknown[]).includes(v) ? (v as WireLook) : DEFAULT_WIRE_LOOK;
}

/** How many cells across a square of ground Wireframe draws, from few to every one there is (Alex, 27 Dec 2026: "drop the
 * polys a bit on crt view - maybe a slider option when selcted"). The ship's green screen follows it too. */
export const WIRE_DETAILS = [
  { cells: 12, says: "Very few" },
  { cells: 24, says: "Few" },
  { cells: 48, says: "Some" },
  { cells: 96, says: "Many" },
  { cells: Infinity, says: "Every one" },
] as const;
/** The step it opens on. */
export const DEFAULT_WIRE_DETAIL = 2;
/** A kept step, read back: anything else is the usual one. */
export function readWireDetail(v: unknown): number {
  const n = typeof v === "string" && v !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n < WIRE_DETAILS.length ? n : DEFAULT_WIRE_DETAIL;
}
/** How many of a grid's own cells go into one drawn at a step: the power of two that comes nearest to the cells asked
 * for, so squares of ground whose cells are twice each other's still line up. */
export function wireStride(cells: number, detail: number | undefined): number {
  const want = WIRE_DETAILS[readWireDetail(detail)]!.cells;
  return want >= cells ? 1 : 2 ** Math.round(Math.log2(cells / want));
}

/** The Wireframe button's label: "Wireframe" until it is shown, then which look ("Wireframe · Vector"). */
export function wireframeLabel(shown: boolean, look: WireLook): string {
  return shown ? `Wireframe · ${WIRE_LOOK_WORDS[look]}` : "Wireframe";
}

/** The device's Wireframe look, for a panel that keeps its own view choice (the station and ship plans): the same
 * device preference the shell keeps (`sse4.wire`). Lines where none is kept or storage is blocked. */
export function deviceWireLook(): WireLook {
  try {
    return readWireLook(globalThis.localStorage?.getItem("sse4.wire"));
  } catch {
    return DEFAULT_WIRE_LOOK;
  }
}
/** Keeps a look as the device's choice (presentation only: never in the campaign). */
export function keepWireLook(l: WireLook): void {
  try {
    globalThis.localStorage?.setItem("sse4.wire", l);
  } catch {
    /* private window or blocked storage: the look just is not remembered */
  }
}
