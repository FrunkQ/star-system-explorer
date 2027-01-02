// A world's air in True as a shell round its globe (VP-A3): the rim against space and the soft terminator, drawn by
// the look-up tables of air-luts.ts (Hillaire 2020). Per pixel the view ray is marched through the shell in a few
// steps; at each, the sun's light reaching that point is one read of a table and the light scattered many times two
// reads of another (how much, and which way it streams), so no step marches towards the light. The output is premultiplied: what is behind is dimmed by the view ray's transmittance, the scattered light added. The camera is at
// the origin (gpu.ts), so the ray's direction is the pixel's own position. The shell wears the globe's own turn and
// stretch (a giant's flattening), and the march runs where both are spheres (air-luts.ts `shapedRay`).
import { CustomBlending, DataTexture, DataUtils, FrontSide, HalfFloatType, LinearFilter, OneFactor, OneMinusSrcAlphaFactor, RGBAFormat, ClampToEdgeWrapping, Matrix3, Matrix4, Quaternion, Vector3 } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, Loop, clamp, dot, exp, float, length, max, min, mix, normalize, positionWorld, sqrt, texture, uniform, vec2, vec3, vec4 } from "three/tsl";
import { cloudSpan, hazeExt, MS_N, opaqueEnd, shapedRay, shellSpan, stepShare, TRANS_H, TRANS_W, type AirLuts, type AirShape } from "./air-luts.ts";
import { TSL } from "./ladder-node.ts";
import { STAR_LIGHT } from "./star-light.ts";
import { DIFFUSIVITY } from "./weather.ts";

function lutTexture(data: Float32Array, w: number, h: number): DataTexture {
  const half = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) half[i] = DataUtils.toHalfFloat(data[i]!);
  const t = new DataTexture(half, w, h, RGBAFormat, HalfFloatType);
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.wrapS = ClampToEdgeWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

export interface AirShell {
  material: MeshBasicNodeMaterial;
  /** The shell's radius over the globe's. */
  top: number;
  /**
   * OB1: the air between the eye and a cloud top `height` radii up (air-luts.ts `heightInAir`), for the cloud deck's own
   * shader: the light the air adds in front of it and what it lets through, colour by colour. The deck is drawn after
   * the shell, so the ground is seen through all the air and a cloud through what is over it.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  over(height: any): { light: any; through: any };
  /** OB1: the starlight on a cloud top `height` radii up where the star stands at zenith cosine `mu`, as a share of what reaches the top of the air: the beam, and the beam with the light the air above scatters down. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  starAt(height: any, mu: any): { beam: any; all: any };
  /**
   * Each frame: the globe's camera-relative centre and drawn radius, the unit direction to the star, the sun's
   * strength, and the globe's turn and stretch along its own axes (its mesh's quaternion and scale over the radius;
   * absent, a round world). The shell's mesh must wear the same turn, and the stretch times `top`. `look`: under an
   * orthographic camera (the Body screen's globe, the card's), the one direction every ray takes; absent, the rays
   * spread from the camera at the origin.
   */
  set(centre: readonly number[], radius: number, toStar: readonly number[], sun: number, turn?: Quaternion, stretch?: readonly number[], look?: readonly number[] | null): void;
  dispose(): void;
}

/** A shell material for one world's air. `steps` view-ray steps (8 on phones, 16 by default). */
export function makeAirShell(shape: AirShape, luts: AirLuts, steps = 16): AirShell {
  // The light that scatters: the star's beam and, in a thick haze, what is only nudged off it (air-luts.ts `beam`).
  const tTex = lutTexture(luts.beam, TRANS_W, TRANS_H);
  // The many-times-scattered light, and above it in the same picture its stream (air-luts.ts `stream`).
  const many = new Float32Array(luts.multiple.length + luts.stream.length);
  many.set(luts.multiple);
  many.set(luts.stream, luts.multiple.length);
  const mTex = lutTexture(many, MS_N, 2 * MS_N);
  const uC = uniform(new Vector3());
  const uR = uniform(1);
  const uL = uniform(new Vector3(0, 0, 1));
  // The world's own frame (world to globe, rotation only) and one over its stretch along each of its axes.
  const uTurn = uniform(new Matrix3());
  const uInv = uniform(new Vector3(1, 1, 1));
  // An orthographic camera's one view direction, and 1 when the camera is orthographic (0: perspective from the origin).
  const uLook = uniform(new Vector3(0, 0, -1));
  const uFlat = uniform(0);
  const uSun = uniform(STAR_LIGHT);
  const uBeta = uniform(new Vector3(...shape.beta));
  // LT3: the gas's own absorption (methane's red bands), extinction only.
  const uAbs = uniform(new Vector3(...(shape.absorb ?? [0, 0, 0])));
  const uH = uniform(shape.scale_height);
  // PQ4: the weather's haze in the same shell (air-luts.ts): its extinction at the ground, each colour's share it
  // scatters, and its forward-throwing phase (Henyey-Greenstein).
  const uExt = uniform(hazeExt(shape));
  const uW = uniform(new Vector3(...(shape.haze?.albedo ?? [1, 1, 1])));
  // Every number of the shape is a uniform, none written into the shader: one source for every world's air, so a second
  // world (or a shader prepared ahead, stage/warm.ts) finds it built.
  const uG = uniform(shape.haze?.g ?? 0);
  // FE3k: the haze's depth straight up, and the sine of the height at which a level ray through it is counted (1 over the
  // round air's own longest way, sqrt(π / 2H)).
  const uDeep = uniform(hazeExt(shape) * shape.scale_height);
  const uLow = uniform(Math.sqrt((2 * shape.scale_height) / Math.PI));
  // FE3k: what a depth `x` of haze lets through of the light from a wide sheet (the ground, a cloud), colour by colour:
  // the beam and what the grains throw on forward, which still comes from the same ground (the slab the weather's faces
  // use, weather.ts `slabReflectance`, and its absorption). The beam alone, e^-x, hid Mars's canyons: a dust of depth a
  // half sends most of the light it meets on towards the eye.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hazeLets = (x: any, spread = 1) => exp(vec3(1, 1, 1).sub(uW).mul(x).mul(-spread)).mul(float(2).div(x.mul(float(1).sub(uG)).add(2)));
  // FE3k: the same along a slanting way through it that meets the sheet at a sine `mu`. The light thrown on comes from
  // the sheet only where the grains' forward cone (half as wide as the angle whose cosine is g) still meets it: towards
  // the world's edge more and more of the cone looks past it at the sky, and at the edge only the beam is left, so the
  // ground fades into the air beside it with no line between.
  const uCone = uniform(Math.sqrt(Math.max(1e-4, 1 - (shape.haze?.g ?? 0) ** 2)));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const slantLets = (x: any, mu: any) => mix(vec3(exp(x.negate())), hazeLets(x), clamp(mu.div(uCone), 0, 1));
  // The clearest colour's extinction at the ground, for where the march can stop (air-luts.ts `opaqueEnd`).
  const ext0 = Math.min(...[0, 1, 2].map((c) => shape.beta[c]! + (shape.absorb?.[c] ?? 0))) + hazeExt(shape);
  const top = luts.top;
  const uExt0 = uniform(ext0);
  const uTop = uniform(top);
  const uTall = uniform(top - 1);
  // The share of what the air takes from a beam that it scatters rather than absorbs, colour by colour.
  const uSca = uniform(new Vector3(...([0, 1, 2] as const).map((c) => (shape.beta[c]! + hazeExt(shape) * (shape.haze?.albedo[c] ?? 1)) / Math.max(1e-30, shape.beta[c]! + (shape.absorb?.[c] ?? 0) + hazeExt(shape)))));
  const material = new MeshBasicNodeMaterial({ side: FrontSide, transparent: true, depthWrite: false });
  material.blending = CustomBlending;
  material.blendSrc = OneFactor;
  material.blendDst = OneMinusSrcAlphaFactor;
  material.blendSrcAlpha = OneFactor;
  material.blendDstAlpha = OneMinusSrcAlphaFactor;
  const N = Math.max(4, Math.round(steps));
  // Table coordinates: u from the zenith cosine (-1..1), v from the height (0..top-1), half-texel inset.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const uvOf = (mu: any, h: any, w: number, hh: number) =>
    vec2(clamp(mu.add(1).mul(0.5), 0, 1).mul((w - 1) / w).add(0.5 / w), clamp(h.div(uTall), 0, 1).mul((hh - 1) / hh).add(0.5 / hh));
  /** The view ray through the pixel, from the shell's or the deck's own fragment, in the globe's units and shape. */
  const viewRay = () => {
    // In the globe's own units, measured from this fragment of the shell's front face, so the numbers stay near 1
    // however far the camera is. The march runs where the ray is in the shell's true sphere (air-luts.ts `shellSpan`),
    // not from the fragment: the mesh's flat facets dip inside that sphere, below the ground on a giant (issue 1236).
    // In the globe's own shape (air-luts.ts `shapedRay`): a flattened giant's bulge no longer pokes through a round air.
    // The view ray: from the camera at the origin through the fragment, or, under an orthographic camera, the camera's
    // one direction. The Body screen and the card draw their globe orthographic; marching perspective rays there put
    // the air's ground where it is not: a second edge inside a world's limb (Nati), a tall air's disc slid off its
    // moon (Kappa Beashykis f II) and a black ring round the card's globe (issue 1236, fourth report).
    const d = normalize(mix(normalize(positionWorld), uLook, uFlat));
    const oT = uTurn.mul(positionWorld.sub(uC).div(uR));
    const dT = uTurn.mul(d);
    const ray = shapedRay(TSL, [oT.x, oT.y, oT.z], [dT.x, dT.y, dT.z], [uInv.x, uInv.y, uInv.z]);
    const o = vec3(ray.o[0], ray.o[1], ray.o[2]);
    const dS = vec3(ray.d[0], ray.d[1], ray.d[2]);
    // How far behind the fragment the camera is (shaped units); an orthographic camera is as good as infinitely far.
    const camBack = mix(length(positionWorld).div(uR).mul(ray.k), float(1e6), uFlat);
    return { d, o, dS, k: ray.k, b: dot(o, dS), oo: dot(o, o), camBack };
  };
  /** The light the air adds along the ray from tIn to tEnd, and the depth it has there, in `steps` steps. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const march = ({ d, o, dS, k }: ReturnType<typeof viewRay>, tIn: any, tEnd: any, steps: number) => {
    // A step in the shaped space; its true length (for the air's depth) is that over k.
    const dsS = max(tEnd.sub(tIn), 0).div(steps);
    const ds = dsS.div(k);
    const lT = uTurn.mul(uL);
    const tau = vec3(0, 0, 0).toVar();
    const haze = float(0).toVar();
    const sum = vec3(0, 0, 0).toVar();
    const nu = dot(d, uL);
    const rayleigh = float(3 / (16 * Math.PI)).mul(nu.mul(nu).add(1));
    // Henyey-Greenstein: (1 - g²) / (4π (1 + g² - 2gν)^1.5).
    const hgBase = max(float(1).add(uG.mul(uG)).sub(nu.mul(uG).mul(2)), 1e-4);
    const henyey = float(1).sub(uG.mul(uG)).div(4 * Math.PI).div(hgBase.mul(sqrt(hgBase)));
    Loop(steps, ({ i }) => {
      const p = o.add(dS.mul(tIn.add(float(i).add(0.5).mul(dsS))));
      const r = length(p);
      const h = max(r.sub(1), 0);
      // OB1: the step's mean density, not its middle's: over a step that rises by 2y scale heights the mean of e^-h is
      // the middle's times sinh(y)/y, near 1 + y²/6 for the steps here (y at most 5/8). The middle alone left out one
      // part in sixteen of the air straight over a cloud (deck-folds.e2e.mjs, the air above a cloud).
      const y = dot(p, dS).div(r).mul(dsS).mul(0.5).div(uH);
      const rho = exp(h.div(uH).negate()).mul(min(y.mul(y), 1).div(6).add(1));
      const sigma = uBeta.mul(rho);
      const hazeE = uExt.mul(rho);
      const hazeS = uW.mul(hazeE);
      const muS = dot(p, lT).div(r);
      const tSun = texture(tTex, uvOf(muS, h, TRANS_W, TRANS_H)).xyz;
      const mUv = uvOf(muS, h, MS_N, MS_N);
      const stream = texture(mTex, vec2(mUv.x, mUv.y.mul(0.5).add(0.5))).xyz;
      // Below 0 a sum means nothing: the straight-line stream overshoots at the edges of a deep dusk.
      const psi = max(texture(mTex, vec2(mUv.x, mUv.y.mul(0.5))).xyz.add(stream.mul(dot(p, dS).div(r))), 0);
      const ext = sigma.add(uAbs.mul(rho)).add(hazeE);
      // Single scattering by each kind with its own phase, and the many-times-scattered light by both, over the
      // step's own depth integrated exactly (air-luts.ts `stepShare`): an opaque step gives its source, not nothing.
      const single = tSun.mul(sigma.mul(rayleigh).add(hazeS.mul(henyey)));
      const share = vec3(stepShare(TSL, ext.x, ds), stepShare(TSL, ext.y, ds), stepShare(TSL, ext.z, ds));
      sum.addAssign(exp(tau.negate()).mul(single.add(sigma.add(hazeS).mul(psi))).mul(share));
      tau.addAssign(ext.mul(ds));
      haze.addAssign(hazeE.mul(ds));
    });
    return { sum, tau, haze };
  };
  material.outputNode = Fn(() => {
    const ray = viewRay();
    const span = shellSpan(TSL, ray.b, ray.oo, ray.camBack, uTop);
    // An opaque air ends the march where nothing behind reaches the eye (air-luts.ts `opaqueEnd`), so the steps fall
    // where the light comes from. Along the ray a shaped unit is 1/k of a true radius, so its extinction is over k.
    const tEnd = opaqueEnd(TSL, ray.b, ray.oo, span.tIn, span.tEnd, uExt0.div(ray.k), uH);
    const { sum, tau, haze } = march(ray, span.tIn, tEnd, N);
    // FE3k: over the ground the haze's own share of the dimming is laid already, straight up and down and colour by
    // colour (true-look.ts `filter`), so only the gas dims it here, and the haze by how much longer the eye's and the
    // star's slant ways through it are. Beside the world, the haze dims what lies behind it as the gas does.
    const disc = ray.b.mul(ray.b).sub(ray.oo.sub(1));
    const at = ray.o.add(ray.dS.mul(ray.b.negate().sub(sqrt(max(disc, 0)))));
    const slant = (mu: typeof disc) => hazeLets(uDeep.div(clamp(mu, 0, 1).add(uLow)));
    const seen = clamp(dot(at, ray.dS).negate(), 0, 1);
    const both = slantLets(uDeep.div(seen.add(uLow)), seen).mul(slant(dot(at, uTurn.mul(uL))));
    const level = hazeLets(uDeep, DIFFUSIVITY);
    const more = min(both.div(max(level.mul(level), 1e-6)), 1);
    const onGround = float(disc.greaterThan(0)).mul(float(ray.b.lessThan(0)));
    const tv = mix(exp(tau.negate()), exp(haze.sub(tau)).mul(more), onGround);
    return vec4(sum.mul(uSun), float(1).sub(tv.x.add(tv.y).add(tv.z).div(3)));
  })();
  const turnM = new Matrix4();
  return {
    material,
    top,
    over(height) {
      const ray = viewRay();
      const span = cloudSpan(TSL, ray.b, ray.oo, ray.camBack, uTop, max(height, 0).add(1));
      const tEnd = opaqueEnd(TSL, ray.b, ray.oo, span.tIn, span.tEnd, uExt0.div(ray.k), uH);
      const { sum, tau, haze } = march(ray, span.tIn, tEnd, Math.max(4, N / 2));
      const low = max(height, 0).add(1);
      const mu = sqrt(max(ray.b.mul(ray.b).sub(ray.oo).add(low.mul(low)), 0)).div(low);
      return { light: sum.mul(uSun), through: exp(haze.sub(tau)).mul(slantLets(haze, mu)) };
    },
    starAt(height, mu) {
      const beam = texture(tTex, uvOf(mu, max(height, 0), TRANS_W, TRANS_H)).xyz;
      // Of what a thin air scatters out of the beam half goes on down (Coakley and Chylek 1975, the two-stream answer
      // for a thin layer): the clouds' own skylight, blue where the beam has lost its blue.
      return { beam, all: beam.add(uSca.mul(vec3(1, 1, 1).sub(beam)).mul(0.5)) };
    },
    set(centre, radius, toStar, sun, turn, stretch, look) {
      if (look) uLook.value.set(look[0]!, look[1]!, look[2]!).normalize();
      uFlat.value = look ? 1 : 0;
      uC.value.set(centre[0]!, centre[1]!, centre[2]!);
      // World to globe: the inverse (transpose) of the globe's turn.
      if (turn) uTurn.value.setFromMatrix4(turnM.makeRotationFromQuaternion(turn)).transpose();
      else uTurn.value.identity();
      uInv.value.set(1 / (stretch?.[0] ?? 1), 1 / (stretch?.[1] ?? 1), 1 / (stretch?.[2] ?? 1));
      uR.value = radius;
      uL.value.set(toStar[0]!, toStar[1]!, toStar[2]!).normalize();
      uSun.value = sun;
    },
    dispose() {
      material.dispose();
      tTex.dispose();
      mTex.dispose();
    },
  };
}
