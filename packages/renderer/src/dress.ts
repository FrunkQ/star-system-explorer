// What each piece of a built craft wears: its style's skin, its part's paint, and its design's livery (livery.ts) over
// both. One place for every drawing of a build, so the ship in the Shipyard and the same ship beside a world (gpu-space-built.ts)
// are painted alike.
import { BufferAttribute, type BufferGeometry } from "three";
import type { Cover, Livery } from "./belly-lander.ts";
import type { Finish, ShapePiece } from "./builder-shapes.ts";
import { hullIs, liveryPaint } from "./livery.ts";
import { hotSide, scorchOn } from "./livery-marks.ts";
import type { MaterialMaker, MaterialOptions } from "./materials/gpu-material.ts";
import { FINISH_MATERIAL, hexToLinear, paintedMaterial, skinMaterial } from "./materials/library.ts";
import type { Material } from "./materials/material.ts";
import type { PlacedPart } from "./ship-build.ts";
import type { SkinSpec } from "./ship-mesh.ts";

/** What a craft in its livery wears on one piece: which cover it is, and the material under the paint. */
export interface Coat {
  cover: Cover;
  m: Material;
}

/** What the pieces of a coat carry beyond a position, a normal and a `uv`. */
export const COAT_ATTRIBUTES = ["tint", "scorch", "coord", "place", "facing"] as const;

export interface Dress {
  /** A piece's livery, and the attributes its paint reads written on its geometry; null: it keeps its own finish. */
  coat(g: BufferGeometry, f: Finish, paint: string | undefined): Coat | null;
  /** How a coat's material is painted. `letter`: more paint on it (a ship's name). */
  painted(cover: Cover, letter?: MaterialOptions["paint"]): Pick<MaterialOptions, "paint" | "over">;
  dispose(): void;
}

/** What a piece wears when no livery covers it: what its form says it is made of, or its finish in the part's paint. */
export function wornBy(maker: MaterialMaker, skin: SkinSpec, p: Pick<ShapePiece, "finish" | "material" | "colour">, paint: string | undefined): { m: Material; side: "front" | "double" } {
  const own = p.material ? maker.library.material(p.material) : undefined;
  if (own) return { m: p.colour ? { id: `${own.id}.${p.colour.slice(1).toLowerCase()}`, base: own.id, colour: hexToLinear(p.colour) } : own, side: "double" };
  return finishOf(maker, skin, p.finish, p.colour ?? paint);
}

/** A piece's own finish: the skin's surface in its paint, or one of the few finishes the skin has no entry for. */
export function finishOf(maker: MaterialMaker, skin: SkinSpec, f: Finish, paint: string | undefined): { m: Material; side: "front" | "double" } {
  const lib = maker.library;
  if (f === "cells" || f === "window" || f === "dark" || f === "rock") {
    const own = lib.material(FINISH_MATERIAL[f]) ?? { id: FINISH_MATERIAL[f] };
    return { m: f === "rock" ? paintedMaterial(lib, own, paint) : own, side: f === "window" ? "front" : "double" };
  }
  const s = skinMaterial(lib, `skin.${f}`, skin.surfaces[f] ?? skin.surfaces.hull, skin);
  return { m: f === "hull" || f === "tanks" ? paintedMaterial(lib, s, paint) : s, side: "double" };
}

/**
 * How a build is dressed, and its hull's state set on the maker. A livery dresses the parts painted a colour in its plate
 * and the shields in its tiles; everything else keeps its own finish. A ship that never meets air reads along its length.
 */
export function dressFor(maker: MaterialMaker, o: { name: string; placed: readonly PlacedPart[]; livery?: Livery | undefined }): Dress {
  const { livery } = o;
  maker.setHull(hullIs(o.name, livery));
  const hot = livery && o.placed.length ? hotSide(o.placed) : null;
  // A hull with no wear at all is kept spotless: its tiles leave no soot on the paint beside them.
  const paint = livery && hot ? liveryPaint(maker.library, livery, hot.foot_m, { stance: livery.soot_m ? hot.stance : "belly", scorched: livery.wear !== 0, name: o.name }) : null;
  const at = paint ? scorchOn(o.placed) : null;
  return {
    coat(g, f, colour) {
      if (!livery || !at) return null;
      const hex = colour && /^#[0-9a-f]{6}$/i.test(colour) ? hexToLinear(colour) : null;
      const cover: Cover | null = f === "shield" ? "tiles" : hex && (f === "hull" || f === "tanks") ? "plate" : null;
      const id = cover === "tiles" ? livery.tiles : livery.plate;
      const m = cover && id ? maker.library.material(id) : undefined;
      if (!cover || !m) return null;
      const p = g.attributes.position!;
      const n = p.count;
      const tint = hex ?? maker.library.resolve(m).colour;
      const [tints, scorch] = [new Float32Array(3 * n), new Float32Array(n)];
      for (let i = 0; i < n; i++) tints.set(tint, 3 * i), (scorch[i] = at(p.getX(i), p.getY(i), p.getZ(i)));
      g.setAttribute("tint", new BufferAttribute(tints, 3));
      g.setAttribute("scorch", new BufferAttribute(scorch, 1));
      g.setAttribute("coord", g.attributes.uv!);
      // Where it is on the ship as built: its state may move it, and its paint goes with it.
      g.setAttribute("place", p.clone());
      g.setAttribute("facing", g.attributes.normal!.clone());
      return { cover, m };
    },
    painted: (cover, letter) => (paint ? { paint: () => paint.under(cover, letter), over: (c) => paint.over(cover, c) } : {}),
    dispose: () => paint?.dispose(),
  };
}
