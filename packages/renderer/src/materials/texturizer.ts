// The texturizer (YD9, the Yard design 10.4; Alex, 8 Dec 2026 14:59 UTC: "a procgen texturizer - a few parameters
// that can make interesting textures themselves"): the front of the texture maker. Pick a family and move a few
// settings, and it writes an ordinary texture recipe (texture-recipe.ts) and the material layers that show it. Nobody
// has to build a recipe step by step, and anyone who wants more can open the recipe and change it. Pure data: the same
// settings always give the same recipe.

import type { Layer } from "./material.ts";
import type { Step, TextureRecipe } from "./texture-recipe.ts";

export const FAMILIES = ["plating", "hull-tiles", "grown", "woven", "crystal", "corroded", "circuit", "cloth"] as const;
export type Family = (typeof FAMILIES)[number];

/** Each family's name on screen and what it makes. */
export const FAMILY_WORDS: Record<Family, { name: string; about: string }> = {
  plating: { name: "Plating", about: "plates in rows, each a little different" },
  "hull-tiles": { name: "Hull tiles", about: "square tiles with gaps" },
  grown: { name: "Grown", about: "irregular cells, like a shell or a hide" },
  woven: { name: "Woven", about: "threads over and under" },
  crystal: { name: "Crystal", about: "flat facets meeting at edges" },
  corroded: { name: "Corroded", about: "pitted, eaten-away metal" },
  circuit: { name: "Circuit", about: "traces running at right angles" },
  cloth: { name: "Cloth", about: "a fine weave with a soft nap" },
};

export interface TexturizerSettings {
  family: Family;
  /** The pattern's size in metres (a plate, a tile, a cell). */
  size_m: number;
  /** 0 wandering and uneven to 1 ruler-straight. */
  regularity: number;
  /** How strongly it shows in the colour (0 to 1). */
  contrast: number;
  /** How deep its relief is (0 flat to 1 deep). */
  relief: number;
  /** Grime and scuffing over it (0 to 1). */
  wear: number;
  /** How much one plate or cell differs from the next (0 to 1). */
  spread: number;
  /** 0 to 288: a different scatter of the same pattern. */
  seed: number;
}

export const DEFAULT_SETTINGS: TexturizerSettings = { family: "plating", size_m: 1, regularity: 0.8, contrast: 0.5, relief: 0.3, wear: 0.2, spread: 0.4, seed: 1 };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** A size kept within a recipe's bounds, rounded so recipes stay short. */
const m = (v: number) => {
  const c = clamp(v, 1e-3, 1e5);
  const k = 3 - Math.floor(Math.log10(c));
  return k >= 0 ? Math.round(c * 10 ** k) / 10 ** k : Math.round(c / 10 ** -k) * 10 ** -k;
};

/** The steps of a family at these settings. */
function stepsOf(s: TexturizerSettings): Step[] {
  const z = s.size_m;
  const seed = Math.round(clamp(s.seed, 0, 288));
  const loose = 1 - clamp(s.regularity, 0, 1);
  const spread = r3(clamp(s.spread, 0, 1) * 0.6);
  // Uneven settings bend everything after the first step by a slow noise.
  const bend = (k: number): Step[] => (loose > 0.05 ? [{ op: "noise", size_m: m(z * 2.3), octaves: 2, seed: (seed + 7) % 289 }, { op: "bend", by: k, amount_m: m(z * 0.35 * loose) }] : []);
  switch (s.family) {
    case "plating":
    case "hull-tiles": {
      const tiles = s.family === "hull-tiles";
      const pre = bend(0);
      const at = pre.length;
      const w = m(z);
      const h = m(tiles ? z : z * (0.5 + 0.5 * clamp(s.regularity, 0, 1)));
      const mortar = m(z * (tiles ? 0.05 : 0.02));
      const stagger = tiles ? 0 : 0.5;
      return [
        ...pre,
        { op: "bricks", w_m: w, h_m: h, stagger, mortar_m: mortar, out: "edge", seed },
        { op: "bricks", w_m: w, h_m: h, stagger, mortar_m: mortar, out: "id", seed },
        { op: "multiply", a: at, b: at + 1 },
        { op: "mix", a: at, b: at + 2, amount: spread },
      ];
    }
    case "grown": {
      const pre = bend(0);
      const at = pre.length;
      return [
        ...pre,
        { op: "cells", size_m: m(z), jitter: r3(0.6 + 0.4 * loose), edge: r3(0.08 + 0.14 * loose), out: "edge", seed },
        { op: "cells", size_m: m(z), jitter: r3(0.6 + 0.4 * loose), out: "id", seed },
        { op: "multiply", a: at, b: at + 1 },
        { op: "mix", a: at, b: at + 2, amount: spread },
      ];
    }
    case "crystal":
      return [
        { op: "cells", size_m: m(z), jitter: r3(0.4 + 0.6 * loose), edge: 0.04, out: "edge", seed },
        { op: "cells", size_m: m(z), jitter: r3(0.4 + 0.6 * loose), out: "id", seed },
        { op: "multiply", a: 0, b: 1 },
        { op: "mix", a: 0, b: 2, amount: r3(0.3 + spread) },
      ];
    case "woven":
    case "cloth": {
      const t = s.family === "cloth" ? z * 0.25 : z;
      const pre = bend(0);
      const at = pre.length;
      const steps: Step[] = [
        ...pre,
        { op: "stripes", period_m: m(t / 4), width: 0.5, soft: 0.5 },
        { op: "repeat", angle_deg: 90 },
        { op: "stripes", period_m: m(t / 4), width: 0.5, soft: 0.5 },
        { op: "repeat", angle_deg: -90 },
        { op: "stripes", period_m: m(t), width: 0.5, soft: r3(0.02 + 0.1 * loose) },
        { op: "repeat", angle_deg: 90 },
        { op: "stripes", period_m: m(t), width: 0.5, soft: r3(0.02 + 0.1 * loose) },
        { op: "mix", a: at + 6, b: at + 6, invert: true },
        { op: "mask", a: at + 7, b: at + 6, m: at + 4 },
        { op: "mask", a: at, b: at + 2, m: at + 8 },
      ];
      if (s.family === "cloth") steps.push({ op: "noise", size_m: m(t * 0.3), octaves: 2, seed }, { op: "mix", a: steps.length - 1, b: steps.length, amount: 0.3 });
      return steps;
    }
    case "corroded":
      return [
        { op: "noise", size_m: m(z * 3), octaves: 4, gain: 0.6, seed },
        { op: "cells", size_m: m(z * 0.4), jitter: 1, out: "fill", seed: (seed + 3) % 289 },
        { op: "mix", a: 0, b: 1, amount: r3(0.3 + 0.4 * loose), lo: r3(0.2 + 0.15 * clamp(s.wear, 0, 1)), hi: r3(0.6 + 0.2 * clamp(s.regularity, 0, 1)) },
      ];
    case "circuit": {
      const pre = bend(0);
      const at = pre.length;
      return [
        ...pre,
        { op: "bricks", w_m: m(z), h_m: m(z * 0.5), stagger: 0.5, mortar_m: m(z * 0.05), invert: true, seed },
        { op: "repeat", angle_deg: 90, scale: 0.7 },
        { op: "bricks", w_m: m(z), h_m: m(z * 0.35), stagger: 0.3, mortar_m: m(z * 0.04), invert: true, seed: (seed + 1) % 289 },
        { op: "mix", a: at, b: at + 2, amount: 0.5, lo: 0.2, hi: 0.45 },
      ];
    }
  }
}

/** The recipe the settings write, named and with the settings kept in its `why` so it can be read back. */
export function texturize(s: TexturizerSettings, id: string): TextureRecipe {
  const steps = stepsOf(s);
  return { format: "sse.texture/1", id, name: `${FAMILY_WORDS[s.family].name} ${s.seed}`, steps, why: `texturizer: ${JSON.stringify({ ...s, size_m: m(s.size_m) })}` };
}

/** The layers that show a texturized recipe on a material: the pattern in the colour (and relief, if any), and grime
 * over it for wear. `grime` is the library's grime texture's id. */
export function texturizedLayers(s: TexturizerSettings, textureId: string, grime = "grime"): Layer[] {
  const out: Layer[] = [];
  const drives: Layer["drives"] = s.relief > 0.02 ? ["colour", "relief"] : ["colour"];
  out.push({ texture: textureId, strength: r3(clamp(s.contrast, 0, 1)), drives, relief_m: m(Math.max(1e-3, s.relief * s.size_m * 0.03)) });
  if (s.wear > 0.02) out.push({ texture: grime, scale: m(Math.max(0.5, s.size_m)), strength: r3(clamp(s.wear, 0, 1) * 0.8), drives: ["colour", "rough"] });
  return out;
}

/** The settings a texturized recipe was written from, read back from its `why`, if it was. */
export function settingsOf(r: TextureRecipe): TexturizerSettings | null {
  const w = r.why ?? "";
  if (!w.startsWith("texturizer: ")) return null;
  try {
    const s = JSON.parse(w.slice(12)) as TexturizerSettings;
    return (FAMILIES as readonly string[]).includes(s.family) ? { ...DEFAULT_SETTINGS, ...s } : null;
  } catch {
    return null;
  }
}

/** "Surprise me": settings drawn from a seed (the same seed, the same surprise). */
export function surprise(seed: number, size_m = 1): TexturizerSettings {
  let a = (seed * 2654435761) >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const family = FAMILIES[Math.floor(next() * FAMILIES.length)]!;
  return { family, size_m: m(size_m * (0.4 + next() * 1.6)), regularity: r3(next()), contrast: r3(0.25 + next() * 0.6), relief: r3(next() * 0.7), wear: r3(next() * 0.5), spread: r3(next() * 0.8), seed: Math.floor(next() * 289) };
}
