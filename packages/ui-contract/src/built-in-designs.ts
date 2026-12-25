// The designs that come with the app (base-parts `designs`: a landing pad, a ground base, an air plant), read once
// from the parts pack the page serves beside itself, as the Shipyard reads its palette. A campaign's or a pack's own
// design of the same id is used before these.
import type { PartsPalette } from "./parts.ts";
import type { ShipDesign } from "./ship-design.ts";

export const PARTS_PACK = "packs/base-parts.json";

export interface PartsFile {
  palette: PartsPalette;
  designs: ShipDesign[];
  /** Builds the Shipyard opens as examples, and what each figure's source is. */
  examples: unknown[];
  sources: Record<string, string>;
}

let reading: Promise<PartsFile | null> | null = null;

/** The parts pack's palette and designs; null where the page cannot read it (no page, or offline before it was kept). */
export function readPartsFile(): Promise<PartsFile | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return (reading ??= fetch(new URL(PARTS_PACK, document.baseURI))
    .then((r) => r.json())
    .then((q: { provides: { other: { palette: PartsPalette; designs?: ShipDesign[]; examples?: unknown[]; sources?: Record<string, string> } } }) => ({ palette: q.provides.other.palette, designs: q.provides.other.designs ?? [], examples: q.provides.other.examples ?? [], sources: q.provides.other.sources ?? {} }))
    .catch(() => ((reading = null), null)));
}
