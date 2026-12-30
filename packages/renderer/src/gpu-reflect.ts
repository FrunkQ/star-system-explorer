// The ground's one reflectance model as shader nodes (ground-materials.ts `sunRatio`, which works the same sum on the
// CPU): the baked ground, the rocks on it and the coarser sheets round it all take the sun by it. The sheets were matt
// until 30 Dec 2026, so the baked ground's square stood out paler wherever the eye looked along dusty ground.
import { acos, clamp, dot, exp, float, length, max, min, normalize, pow, reflect, select, sqrt, tan, vec3 } from "three/tsl";
import { LS_REFERENCE } from "./ground-materials.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/**
 * The one reflectance model (ground-materials.ts sunRatio): the sun's light off reflectance `alb` with a
 * structure's numbers `rp` and `rq` (two rows of `reflectanceTable`) at normal `nrm`, camera-relative point `p` — Lommel-Seeliger for the dusty share, the opposition
 * surge, a gloss lobe — ready for `light.lit` as the sun's part. The ground, its
 * coarser sheets and the rocks on it all use it.
 */
export function sunReflectOf(uSun: N): (rp: N, rq: N, alb: N, nrm: N, p: N) => N {
  /** Hapke's macroscopic roughness as ground-materials.ts `hapkeRoughness` works it: vec3(μ0e, μe, S). */
  const hapke = (m0: N, m: N, cp: N, tt: N): N => {
    const t = max(tt, float(1e-4));
    const c0 = clamp(m0, float(1e-4), float(1));
    const c = clamp(m, float(1e-4), float(1));
    const si = sqrt(float(1).sub(c0.mul(c0)));
    const se = sqrt(float(1).sub(c.mul(c)));
    const cot = float(1).div(t);
    const chi = float(1).div(sqrt(float(1).add(t.mul(t).mul(Math.PI))));
    const cotI = c0.div(max(si, float(1e-6)));
    const cotE = c.div(max(se, float(1e-6)));
    const E1 = (cx: N): N => exp(cot.mul(cx).mul(-2 / Math.PI));
    const E2 = (cx: N): N => exp(cot.mul(cot).mul(cx).mul(cx).mul(-1 / Math.PI));
    const eta = (cs: N, sn: N, cx: N): N => chi.mul(cs.add(sn.mul(t).mul(E2(cx).div(float(2).sub(E1(cx))))));
    const psi = acos(cp);
    const sin2 = float(1).sub(cp).mul(0.5);
    const f = exp(tan(min(psi, float(Math.PI - 1e-3)).mul(0.5)).mul(-2));
    const etaI = eta(c0, si, cotI);
    const etaE = eta(c, se, cotE);
    const share = psi.div(Math.PI);
    // The sun higher than the eye's line (i <= e), and the other way.
    const dA = float(2).sub(E1(cotE)).sub(share.mul(E1(cotI)));
    const m0A = chi.mul(c0.add(si.mul(t).mul(cp.mul(E2(cotE)).add(sin2.mul(E2(cotI))).div(dA))));
    const mA = chi.mul(c.add(se.mul(t).mul(E2(cotE).sub(sin2.mul(E2(cotI))).div(dA))));
    const sA = mA.div(etaE).mul(c0.div(etaI)).mul(chi).div(float(1).sub(f).add(f.mul(chi).mul(c0.div(etaI))));
    const dB = float(2).sub(E1(cotI)).sub(share.mul(E1(cotE)));
    const m0B = chi.mul(c0.add(si.mul(t).mul(E2(cotI).sub(sin2.mul(E2(cotE))).div(dB))));
    const mB = chi.mul(c.add(se.mul(t).mul(cp.mul(E2(cotI)).add(sin2.mul(E2(cotE))).div(dB))));
    const sB = mB.div(etaE).mul(c0.div(etaI)).mul(chi).div(float(1).sub(f).add(f.mul(chi).mul(c.div(etaE))));
    const a: N = c0.greaterThanEqual(c);
    const pick = (x: N, y: N): N => select(a, x, y);
    return vec3(max(pick(m0A, m0B), float(0)), max(pick(mA, mB), float(1e-4)), clamp(pick(sA, sB), float(0), float(1)));
  };
  return (rp: N, rq: N, alb: N, nrm: N, p: N): N => {
    const V = normalize(p.negate());
    const mu0 = max(dot(nrm, uSun), float(0));
    const mu = max(dot(nrm, V), float(1e-3));
    const cosg = clamp(dot(uSun, V), float(-0.999), float(1));
    const tanHalf = sqrt(float(1).sub(cosg).div(float(1).add(cosg)));
    const surge = float(1).add(rp.x.div(float(1).add(tanHalf.div(max(rp.y, float(1e-3)))))).div(max(rq.x, float(1e-3)));
    // Roughness finer than drawn (ground-materials.ts hapkeRoughness, Hapke 1984): the facets' own cosines and their
    // shadowing, so rough ground darkens under a low sun as the Moon's and Mars's do; divided by the same at the
    // reference geometry, where the ground is the kernel's reflectance.
    const lp = uSun.sub(nrm.mul(mu0));
    const vp = V.sub(nrm.mul(mu));
    const cpsi = clamp(dot(lp, vp).div(max(length(lp).mul(length(vp)), float(1e-6))), float(-1), float(1));
    const hk = hapke(mu0, mu, cpsi, rq.y);
    const dusty = float(1).sub(rp.z).add(rp.z.mul(float(LS_REFERENCE).div(max(hk.x.add(hk.y), float(1e-4)))))
      .mul(hk.z.mul(hk.x).div(max(mu0, float(1e-3))))
      .div(max(rq.z, float(1e-3)));
    // Gloss: a white lobe round the mirror direction (normalised Phong, exponent 40), its whole a few per cent.
    const lobe = pow(max(dot(reflect(V.negate(), nrm), uSun), float(0)), 40).mul(21);
    const spec = rp.w.mul(0.04).mul(lobe).div(max(mu0, float(0.05)));
    return alb.mul(dusty.mul(surge)).add(vec3(spec));
  };
}
