// Light added to a picture (a glow, a plume, a jet): it brightens what is behind and hides none of it, so it leaves the
// picture's coverage alone. three.js's AdditiveBlending adds to the coverage as well, and a plain colour laid behind the
// picture (finish.ts `behind`) then went dark round every star. The colours are the same either way.
import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, SrcAlphaFactor, ZeroFactor } from "three";

export const ADDED = { blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;

/** Dust in the way: its own light is added and it dims what is behind by its alpha; the picture's coverage is left alone as above. */
export const VEILED = { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;
