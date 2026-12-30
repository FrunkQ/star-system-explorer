// Light added to a picture (a glow, a plume, a jet): it brightens what is behind and hides none of it, so it leaves the
// picture's coverage alone. three.js's AdditiveBlending adds to the coverage as well, and a plain colour laid behind the
// picture (finish.ts `behind`) then went dark round every star. The colours are the same either way.
import { CustomBlending, OneFactor, SrcAlphaFactor, ZeroFactor } from "three";

export const ADDED = { blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;
