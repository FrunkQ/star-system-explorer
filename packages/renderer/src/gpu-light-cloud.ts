// Light clouds: many soft emitters and point sources added as light, in real units (Alex, 18 Dec 2026: "unify our
// render engine... Nebula and Galactic Glow being the same thing mechanically in the renderer"). One primitive for
// any glow made of many parts: the cosmic web's matter first (web-light.ts), and in time a galaxy's star clouds, a
// nebula's knots, a coma. Each emitter is a Gaussian facing the eye, its centre luminance given in cd/m² (linear r g
// b); each point source is drawn over one pixel at its flux there. Both add into the finish's half-float picture, so
// the camera's meter and exposure apply as to any True view. Buffers are built once per cloud's key; each frame only
// moves the origin (the eye) and the scale.
//
// Why not the other ways light is added: a `glow` is one textured sprite per object, a `sheet` a textured plane, and
// a `dot` a three.js Points, one pixel across on the WebGPU renderer however large it is asked to be.
import { AdditiveBlending, Vector3, BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, Object3D, Points, Sprite } from "three";
import { PointsNodeMaterial, SpriteNodeMaterial } from "three/webgpu";
import { attribute, dot, exp, float, length, max, modelViewMatrix, positionLocal, positionView, select, uniform, uv, varying, vec2, vec4 } from "three/tsl";
import type { Vec3 } from "./frames.ts";

/**
 * How far out each emitter is drawn, in its own widths (sigma). The Gaussian is eased to nothing there (its value at
 * the edge taken off and the rest scaled so the whole light is kept), so the square never shows. 2.5 holds 96% of a
 * Gaussian's light and draws 30% fewer pixels than 3: the many overlapping emitters cost fill, not vertices.
 */
export const CLOUD_REACH = 2.5;
/** The eased Gaussian's middle over a plain one of the same whole light (1 / (1 − e^(−R²/2) (1 + R²/2))). */
const EDGE = Math.exp(-(CLOUD_REACH * CLOUD_REACH) / 2);
const KEEP = 1 / (1 - EDGE * (1 + (CLOUD_REACH * CLOUD_REACH) / 2));

export interface LightCloud {
  /** What the buffers are: a new key rebuilds them. */
  key: string;
  /** Emitters: centres (x y z, the cloud's units), widths (sigma, the same units), centre luminance (r g b, cd/m²). */
  at: Float32Array;
  sigma: Float32Array;
  rgb: Float32Array;
  /** Point sources: places, and r g b of the illuminance each gives at one unit's distance (lux). */
  points?: Float32Array;
  points_rgb?: Float32Array;
  /** Where the eye is, in the cloud's units (the scene's origin is the eye). */
  origin: Vec3;
  /** cd/m² to the scene's linear units (the view's meter: 0.18 / the metered luminance). */
  scale: number;
  /** One pixel's solid angle, steradians (point sources' light is spread over it). */
  pixel_sr: number;
  /** A share of the light drawn, 0..1 (a level fading out; 1 by default). */
  alpha?: number;
  /** A sphere (the cloud's units) inside which the light is drawn at `inside` of itself (a level below taking it over). */
  fade?: { centre: Vec3; radius: number; inside: number } | null;
  /** Optional weight per emitter (0..1, default 1), so a parent's summary and its children cross-dissolve one by one. */
  weight?: Float32Array;
  /** Optional stable ids, emitters then points (a galaxy's halo address), so a level below can take the same one over. */
  ids?: readonly string[];
}

interface Built {
  key: string;
  glow: Sprite | null;
  stars: Points | null;
  uScale: { value: number };
  uPoint: { value: number };
  uPix: { value: number };
  uFadeAt: { value: Vector3 };
  uFadeR: { value: number };
  uFadeIn: { value: number };
}

export interface LightClouds {
  /** The objects for this frame's clouds, built or reused. */
  objects(clouds: readonly LightCloud[]): Object3D[];
  dispose(): void;
}

export function makeLightClouds(): LightClouds {
  const built = new Map<string, Built>();
  const build = (c: LightCloud): Built => {
    const uScale = uniform(1);
    const uPoint = uniform(1);
    // One pixel's angle, radians: an emitter narrower than about a pixel is drawn a pixel wide with the same whole
    // light (its middle dimmed by the square of the widening), so a glow and a point are the same object at any size.
    const uPix = uniform(1e-3);
    // The fade sphere, in the cloud's units (a radius of 0: none).
    const uFadeAt = uniform(new Vector3());
    const uFadeR = uniform(0);
    const uFadeIn = uniform(1);

    let glow: Sprite | null = null;
    const n = c.sigma.length;
    if (n > 0) {
      const geo = new BufferGeometry();
      geo.setAttribute("position", new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
      geo.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      geo.setAttribute("cloudAt", new InstancedBufferAttribute(c.at, 3));
      geo.setAttribute("cloudSigma", new InstancedBufferAttribute(c.sigma, 1));
      geo.setAttribute("cloudRgb", new InstancedBufferAttribute(c.rgb, 3));
      geo.setAttribute("cloudWeight", new InstancedBufferAttribute(c.weight && c.weight.length === n ? c.weight : new Float32Array(n).fill(1), 1));
      const m = new SpriteNodeMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false });
      const at = attribute("cloudAt", "vec3");
      const sig = attribute("cloudSigma", "float");
      const depth = max(modelViewMatrix.mul(vec4(at, 1)).z.negate(), float(1e-9));
      const wide = max(sig, depth.mul(uPix).mul(0.7));
      const keep = varying(sig.div(wide).pow(2).mul(attribute("cloudWeight", "float")).mul(select(length(at.sub(uFadeAt)).lessThan(uFadeR), uFadeIn, float(1))));
      m.positionNode = at;
      m.scaleNode = vec2(wide.mul(2 * CLOUD_REACH));
      const q = uv().sub(0.5).mul(2 * CLOUD_REACH);
      m.colorNode = vec4(attribute("cloudRgb", "vec3").mul(max(exp(dot(q, q).mul(-0.5)).sub(EDGE), float(0)).mul(KEEP)).mul(keep).mul(uScale), float(1));
      glow = new Sprite(m as unknown as ConstructorParameters<typeof Sprite>[0]);
      glow.geometry = geo;
      glow.count = n;
      glow.frustumCulled = false;
    }
    let stars: Points | null = null;
    if (c.points && c.points_rgb && c.points.length) {
      const geo = new BufferGeometry();
      geo.setAttribute("position", new Float32BufferAttribute(c.points, 3));
      geo.setAttribute("cloudLux", new Float32BufferAttribute(c.points_rgb, 3));
      const m = new PointsNodeMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false, sizeAttenuation: false });
      // Illuminance falls as the square of the distance; spread over one pixel it is that pixel's luminance.
      const keep = varying(select(length(positionLocal.sub(uFadeAt)).lessThan(uFadeR), uFadeIn, float(1)));
      m.colorNode = vec4(attribute("cloudLux", "vec3").div(dot(positionView, positionView)).mul(keep).mul(uPoint), float(1));
      stars = new Points(geo, m);
      stars.frustumCulled = false;
    }
    return { key: c.key, glow, stars, uScale, uPoint, uPix, uFadeAt, uFadeR, uFadeIn };
  };
  const drop = (b: Built) => {
    for (const o of [b.glow, b.stars]) {
      if (!o) continue;
      o.geometry.dispose();
      (o.material as { dispose(): void }).dispose();
    }
  };
  return {
    objects(clouds) {
      const out: Object3D[] = [];
      const seen = new Set<string>();
      for (const c of clouds) {
        let b = built.get(c.key);
        if (!b) built.set(c.key, (b = build(c)));
        seen.add(c.key);
        const a = Math.max(0, Math.min(1, c.alpha ?? 1));
        b.uScale.value = c.scale * a;
        b.uPoint.value = (c.scale * a) / Math.max(1e-30, c.pixel_sr);
        b.uPix.value = Math.sqrt(Math.max(0, c.pixel_sr));
        b.uFadeAt.value.set(c.fade?.centre[0] ?? 0, c.fade?.centre[1] ?? 0, c.fade?.centre[2] ?? 0);
        b.uFadeR.value = c.fade ? c.fade.radius : 0;
        b.uFadeIn.value = c.fade ? Math.max(0, Math.min(1, c.fade.inside)) : 1;
        for (const o of [b.glow, b.stars]) {
          if (!o) continue;
          o.position.set(-c.origin[0], -c.origin[1], -c.origin[2]);
          o.userData.lightCloud = true;
          out.push(o);
        }
      }
      // Clouds not drawn this frame are let go (a level left, a new cube read).
      for (const [k, b] of built) if (!seen.has(k)) (drop(b), built.delete(k));
      return out;
    },
    dispose() {
      built.forEach(drop);
      built.clear();
    },
  };
}
