// Shadows, eclipses and the sea's glint on the GPU (renderer audit items 1 and 2): the sums of eclipse.ts, per pixel,
// in one TSL source for WebGPU and WebGL2. A world's lit materials take a lighting model whose direct light (the star's)
// is first passed through what stands in the way: the bodies covering part of the star's disc (penumbra, umbra, an
// annular eclipse), leaving the umbra's own bent light, and the world's rings along the slant path. The ambient trace
// is not shadowed (it stands for light from everywhere). Where the ground is liquid the sun's glint off the wind-ruffled
// surface is added (Cox and Munk 1954). A ring's material takes the world's shadow across it by the same disc cover.
// Everything a pixel needs is in uniforms set each frame from the item (setShade), so the materials compile once.
import { DataTexture, RGBAFormat, UnsignedByteType, Vector3, Vector4, LinearFilter } from "three";
import { PhysicalLightingModel, type NodeMaterial } from "three/webgpu";
import { abs, acos, asin, atan, clamp, cross, diffuseColor, dot, exp, float, Fn, length, max, min, normalize, normalView, positionView, positionViewDirection, positionWorld, pow, select, smoothstep, sqrt, tanh, texture, uniform, vec2, vec3 } from "three/tsl";
import { GLINT_FALLBACK, MAX_CASTERS, type Shade } from "./eclipse.ts";
import type { Vec3 } from "./frames.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The star's angular radius used where a view does not give one: the Sun's from Earth (fudge register, "Shadows in True"). */
export const STAR_FALLBACK = 0.00465;

/** The share of a unit disc covered by a disc of radius r at d (eclipse.ts `discCover`), as a node. */
const discCover = Fn(([r0, d0]: [N, N]) => {
  const r = max(r0, 1e-6);
  const d = max(d0, 1e-6);
  const inside = select(r.greaterThanEqual(1), float(1), r.mul(r));
  const a1 = acos(clamp(d.mul(d).add(1).sub(r.mul(r)).div(d.mul(2)), -1, 1));
  const a2 = acos(clamp(d.mul(d).add(r.mul(r)).sub(1).div(d.mul(r).mul(2)), -1, 1));
  const k = sqrt(max(float(0), d.negate().add(1).add(r).mul(d.add(1).sub(r)).mul(d.sub(1).add(r)).mul(d.add(1).add(r))));
  const lens = clamp(a1.add(r.mul(r).mul(a2)).sub(k.mul(0.5)).div(Math.PI), 0, 1);
  return select(d.greaterThanEqual(r.add(1)), float(0), select(d.lessThanEqual(abs(float(1).sub(r))), inside, lens));
});

/** The cover of the star (angular radius `as`, toward `s`) by a ball of radius `rc` at `c`, seen from `p`. */
const coverBy = Fn(([p, c, rc, s, as]: [N, N, N, N, N]) => {
  const dv = c.sub(p);
  const dist = length(dv);
  const ac = asin(min(float(1), rc.div(max(dist, 1e-6))));
  const theta = atan(length(cross(dv, s)), dot(dv, s));
  // Inside the ball (or a slot left empty, radius 0) casts nothing.
  return select(dist.greaterThan(rc).and(rc.greaterThan(0)), discCover(ac.div(as), theta.div(as)), float(0));
});

const blank = () => {
  const t = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat, UnsignedByteType);
  // Read like the real rows: WebGPU's shader is written another way for a texture that is not smoothed, and a world
  // with rings and one without should share one shader.
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
};

/** One world's shadow uniforms, shared by its surface, cloud and ring materials. */
export interface ShadeState {
  /** Set from the item each frame: where it is drawn, how big, the way to its star and what stands in the way. */
  set(o: { rel: Vec3; radius: number; toStar: Vec3; shade?: Shade; rings?: { normal: Vec3; inner: number; outer: number; tex: DataTexture } | null; glint?: { slope_variance?: number; normal_reflectance?: number } | null }): void;
  /**
   * Give a lit material this world's shadows (and, with `wet`, its glint where `wet` is above zero; with `cloud`, the
   * light of a cloud deck's tops, `CloudLight`). Once per material.
   */
  wear(m: NodeMaterial, wet?: N, cloud?: CloudLight): void;
  /**
   * Give a world's haze layer (gpu.ts `cloudMat`) this world's shadows. Its light is its own reflectance and nothing
   * more, as a cloud deck's is: a solid's gloss laid 4% of the star's light over the clearest sky.
   */
  veil(m: NodeMaterial): void;
  /** The ring material's light: the world's shadow across it, times `scale` (the ring's own lighting). */
  ringLight(): N;
  readonly uRingScale: { value: number };
}

/**
 * How a cloud deck's tops take the light (render-mining item 1), as per-pixel values its colour writes (TSL
 * properties, read here after the colour is worked out):
 * - `slope`: how the tops' relief changes across the pixel and up it, in the world's radii. The light falls on the slope
 *   of the tops (Mikkelsen 2010, the surface gradient from its change over a pixel), so thick cloud stands up with a
 *   lit side and a shaded side and thin cloud lies flat.
 * - `star`: OB1, the starlight that gets down to the top through the air over it (gpu-air-shell.ts `starAt`), by the
 *   star's zenith cosine there: white from high up, less and redder at dusk. Absent, all of it.
 * - `lift`: the tops' height above the ground, in radii. A top sees the star until it sets below that top's own
 *   horizon, which lies below the ground's by the dip angle (cos dip = 1 / (1 + lift)): the tops stay lit past the
 *   ground's terminator. Plain geometry of a sphere.
 * - `rough`: the slope (standard deviation, along one direction) of tops too fine to draw at this pixel. Their light is
 *   the mean over those slopes of the light on each, μ̄ = σ φ(μ/σ) + μ Φ(μ/σ) for normally spread slopes, so the
 *   unseen heaps still catch a low sun (the sea glint's rule for unseen waves, render-mining items 2 and 9).
 * - `tau`: the deck's optical depth over the pixel (cover-weighted). Light scattered once by the droplets is thrown
 *   forward (Henyey and Greenstein 1941, asymmetry CLOUD_G); the slab's reflectance already holds the even part of
 *   it, so only the forward excess is added: thin cloud between the eye and the star glows (single scattering in a
 *   slab, Chandrasekhar 1960 / Liou 2002 eq. 3.5.13 form).
 */
export interface CloudLight {
  slope: N;
  star?: ((mu: N) => { beam: N; all: N }) | undefined;
  lift: N;
  tau: N;
  rough: N;
  /** The most a top seen from space slopes (rise over run; gpu-cloud-decks.ts `STEEPEST_TOP`). */
  steepest: number;
  /** The droplets' asymmetry parameter (weather.ts CLOUD_G). */
  g: number;
}

export function makeShade(): ShadeState {
  const uC = uniform(new Vector3());
  const uR = uniform(1);
  const uS = uniform(new Vector3(0, 0, 1));
  const uAs = uniform(STAR_FALLBACK);
  const uCast = Array.from({ length: MAX_CASTERS }, () => uniform(new Vector4(0, 0, 0, 0)));
  const uUmbra = Array.from({ length: MAX_CASTERS }, () => uniform(new Vector3(0, 0, 0)));
  const uRingN = uniform(new Vector3(0, 0, 1));
  const uRingIn = uniform(1);
  const uRingOut = uniform(1);
  const uRingOn = uniform(0);
  // The rings' profile: the item's own texture, set before its materials first compile (gpu.ts sets the shade first):
  // the 1-pixel placeholder swapped for the profile after compiling was not rebound on WebGL2. A later profile (a new
  // ring key, another width) swapped in by value is read at once (checked in the browser, EC2).
  let ringTex: DataTexture = blank();
  const uSigma2 = uniform(GLINT_FALLBACK.slope_variance);
  const uF0 = uniform(GLINT_FALLBACK.normal_reflectance);
  const uGlint = uniform(0);
  const uRingScale = uniform(1);
  const ringNodes: N[] = [];

  // Where a pixel is on the world, in its radii from its centre (camera-relative numbers only: rendering rule 3).
  const local = () => positionWorld.sub(uC).div(uR);
  const s = () => normalize(uS);

  /** The starlight reaching point p past the casters, per channel. */
  const pastCasters = (p: N): N => {
    let light: N = vec3(1, 1, 1);
    for (let i = 0; i < MAX_CASTERS; i++) {
      const c = uCast[i]!;
      const f = coverBy(p, c.xyz, c.w, s(), uAs);
      light = light.mul(vec3(1, 1, 1).sub(vec3(f, f, f)).add(uUmbra[i]!.mul(f)));
    }
    return light;
  };

  /** The share the rings let through to p (eclipse.ts `ringPassAt`). */
  const ringPass = (p: N): N => {
    const tex = texture(ringTex);
    ringNodes.push(tex);
    const n = normalize(uRingN);
    const mu0 = dot(s(), n);
    const t = p.dot(n).negate().div(select(abs(mu0).greaterThan(1e-4), mu0, float(1e-4)));
    const q = p.add(s().mul(t));
    const rho = length(q);
    const u = rho.sub(uRingIn).div(max(uRingOut.sub(uRingIn), 1e-6));
    const cover = clamp((tex.sample(vec2(clamp(u, 0, 1), 0.5)) as N).w, 0, 1);
    const pass = pow(max(float(1).sub(cover), 0), float(1).div(max(abs(mu0), 1e-4)));
    const crosses = t.greaterThan(0).and(u.greaterThanEqual(0)).and(u.lessThanEqual(1)).and(uRingOn.greaterThan(0));
    return select(crosses, pass, float(1));
  };

  class Shadowed extends PhysicalLightingModel {
    constructor(
      private readonly wet: N | null,
      private readonly cloud: CloudLight | null = null,
    ) {
      super();
    }
    direct(args: N, builder: N) {
      const p = local();
      const light = pastCasters(p).mul(ringPass(p));
      const lightColor = args.lightColor.mul(light);
      if (this.cloud) return this.cloudDirect(args, lightColor, this.cloud);
      super.direct({ ...args, lightColor }, builder);
      if (!this.wet) return;
      // The glint (eclipse.ts `glintBrdf`), in view space: the facets tipped to mirror the star into the eye.
      const nn = normalView;
      const l = args.lightDirection;
      const v = positionViewDirection;
      const mu0 = max(dot(nn, l), 0);
      const mu = max(dot(nn, v), 1e-3);
      const h = normalize(l.add(v));
      const cb = max(dot(nn, h), 1e-3);
      const cb2 = cb.mul(cb);
      const tan2 = float(1).sub(cb2).div(cb2);
      const pdf = exp(tan2.div(uSigma2).negate()).div(uSigma2.mul(Math.PI));
      const fres = uF0.add(float(1).sub(uF0).mul(pow(float(1).sub(max(dot(v, h), 0)), 5)));
      const brdf = fres.mul(pdf).div(max(mu0, 1e-3).mul(mu).mul(cb2).mul(cb2).mul(4));
      args.reflectedLight.directSpecular.addAssign(lightColor.mul(mu0).mul(brdf).mul(this.wet).mul(uGlint));
    }
    /** A cloud deck's tops (CloudLight): no gloss, the light on the tops' own slope while the star is above their horizon. */
    cloudDirect(args: N, lightColor: N, c: CloudLight) {
      const l = args.lightDirection;
      const v = positionViewDirection;
      const nn = normalView;
      // The tops' slope (Mikkelsen 2010, listing 1): the height in view-space units, its change across the pixel.
      const sx = positionView.dFdx();
      const sy = positionView.dFdy();
      const r1 = cross(sy, nn);
      const r2 = cross(nn, sx);
      const det = dot(sx, r1);
      // Radii to the scene's units: the world's radius as drawn.
      const h = c.slope.mul(uR);
      const steep = det.sign().mul(r1.mul(h.x).add(r2.mul(h.y)));
      // No steeper than real tops stand over this width: gentle slopes as they are, steep ones easing to the most.
      const grad = steep.div(sqrt(dot(steep, steep).div(max(det.mul(det).mul(c.steepest * c.steepest), 1e-30)).add(1)));
      const tilted = normalize(abs(det).mul(nn).sub(grad));
      // The star above this top's own horizon (its centre sets at μ = −sin dip, its disc spans ±its angular radius).
      const rho = float(1).add(max(c.lift, 0));
      const dip = sqrt(max(float(1).sub(float(1).div(rho.mul(rho))), 0));
      const mu = dot(normalize(local()), s());
      const sees = smoothstep(dip.negate().sub(uAs), dip.negate().add(uAs), mu);
      const lit = lightColor.mul(sees);
      const star = c.star?.(mu);
      const mt = dot(tilted, l);
      const sg = max(c.rough, 1e-4);
      const x = mt.div(sg);
      const phi = exp(x.clamp(-6, 6).mul(x.clamp(-6, 6)).mul(-0.5)).mul(1 / Math.sqrt(2 * Math.PI));
      // The normal distribution's integral (Page 1977's tanh form, within 2e-4); x held to ±6, where it is 0 or 1, as
      // tanh of a large number is not a number on some GPUs.
      const xc = x.clamp(-6, 6);
      const big = float(0.5).mul(float(1).add(tanh(xc.add(xc.mul(xc).mul(xc).mul(0.044715)).mul(0.7978845608))));
      const mu0t = max(sg.mul(phi).add(mt.mul(big)), 0);
      args.reflectedLight.directDiffuse.addAssign((star ? lit.mul(star.all) : lit).mul(mu0t).mul(diffuseColor.rgb).mul(1 / Math.PI));
      // Thin cloud's forward glow: once-scattered light, the excess of the droplets' phase function over an even one.
      const g = c.g;
      const mu0 = max(dot(nn, l), 1e-3);
      const muv = max(dot(nn, v), 1e-3);
      const cosT = dot(l, v).negate();
      const hg = float((1 - g * g) / (4 * Math.PI)).div(pow(float(1 + g * g).sub(cosT.mul(2 * g)), 1.5));
      const excess = max(hg.sub(1 / (4 * Math.PI)), 0);
      const once = float(1).sub(exp(c.tau.mul(float(1).div(mu0).add(float(1).div(muv))).negate()));
      const tint = diffuseColor.rgb.div(max(max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b), 1e-4));
      const lit0 = select(dot(nn, l).greaterThan(0), float(1), float(0));
      args.reflectedLight.directDiffuse.addAssign((star ? lit.mul(star.beam) : lit).mul(tint).mul(excess).mul(once).mul(mu0.div(mu0.add(muv))).mul(lit0));
    }
  }

  /** Haze (`veil`): what it scatters back, evenly, and no gloss of a surface it does not have. */
  class Veiled extends PhysicalLightingModel {
    direct(args: N) {
      const p = local();
      const mu0 = max(dot(normalView, args.lightDirection), 0);
      args.reflectedLight.directDiffuse.addAssign(args.lightColor.mul(pastCasters(p)).mul(ringPass(p)).mul(mu0).mul(diffuseColor.rgb).mul(1 / Math.PI));
    }
    indirectDiffuse(builder: N) {
      builder.context.reflectedLight.indirectDiffuse.addAssign(builder.context.irradiance.mul(diffuseColor.rgb).mul(1 / Math.PI));
    }
    indirectSpecular() {}
  }

  return {
    uRingScale,
    set(o) {
      uC.value.set(o.rel[0], o.rel[1], o.rel[2]);
      uR.value = o.radius;
      uS.value.set(o.toStar[0], o.toStar[1], o.toStar[2]);
      uAs.value = o.shade && o.shade.star > 0 ? o.shade.star : STAR_FALLBACK;
      const cs = o.shade?.casters ?? [];
      for (let i = 0; i < MAX_CASTERS; i++) {
        const c = cs[i];
        uCast[i]!.value.set(c?.at[0] ?? 0, c?.at[1] ?? 0, c?.at[2] ?? 0, c?.radius ?? 0);
        const u = c?.umbra ?? [0, 0, 0];
        uUmbra[i]!.value.set(u[0], u[1], u[2]);
      }
      const r = o.rings;
      uRingOn.value = r ? 1 : 0;
      if (r) {
        uRingN.value.set(r.normal[0], r.normal[1], r.normal[2]);
        uRingIn.value = r.inner;
        uRingOut.value = r.outer;
        if (ringTex !== r.tex) {
          ringTex = r.tex;
          for (const t of ringNodes) t.value = r.tex;
        }
      }
      uGlint.value = o.glint ? 1 : 0;
      if (o.glint) {
        uSigma2.value = o.glint.slope_variance ?? GLINT_FALLBACK.slope_variance;
        uF0.value = o.glint.normal_reflectance ?? GLINT_FALLBACK.normal_reflectance;
      }
    },
    wear(m, wet, cloud) {
      (m as unknown as { setupLightingModel: () => unknown }).setupLightingModel = () => new Shadowed(wet ?? null, cloud ?? null);
      m.needsUpdate = true;
    },
    veil(m) {
      (m as unknown as { setupLightingModel: () => unknown }).setupLightingModel = () => new Veiled();
      m.needsUpdate = true;
    },
    ringLight() {
      // A ring's particle: the world (radius 1 at the centre) covering the star as seen from it.
      const f = coverBy(local(), vec3(0, 0, 0), float(1), s(), uAs);
      return float(1).sub(f).mul(uRingScale);
    },
  };
}
