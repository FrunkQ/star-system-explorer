// What a galaxy is by its broad type (the kernel's `classify` of its state: dwarf, irregular, disc, barred, lenticular,
// elliptical), for every galaxy whose own light has not been read: which parts it has, how blue its star formation makes
// it, and the rates its light is counted by. The galaxies nearby are drawn in 3D from these (galaxies-far.ts) and the web
// counts its light by them, so a spot in the web and the galaxy it becomes agree. The shares of light between bulge and
// disc, the bar, the arm pitch and contrast are stand-ins (fudge GZ-F14). The galaxy being looked at is drawn from the
// kernel's own light (galaxy-light.ts); these rates serve only galaxies whose chart has not been read.
import { tempFromBV } from "./sky.ts";

/** Quick light rates for galaxies without a read chart. Old stars: L☉ per M☉ in V (a mass-to-light ratio of about
 * 2.5 for an old disc, Bell and de Jong 2001). Young stars: L☉ per M☉/yr (a population forming steadily for
 * 100 Myr, Starburst99, Leitherer et al. 1999). Colours of the two populations as stars of these temperatures. The
 * bar's width is a share of its half-length (stand-in, fudge GZ-F14). */
export const GALAXY_LIGHT = {
  old_l_per_m: 0.4,
  young_l_per_sfr: 2e9,
  old_k: 4800,
  young_k: 15000,
  bar_width: 0.3,
} as const;

/**
 * The parts each type is drawn with (fudge GZ-F14, stand-ins): bulge share of the light, the bulge's half-light
 * radius over the galaxy's, arms (count, pitch in degrees, contrast), a bar (half-length over the galaxy's half-light
 * radius), and how lumpy the light is (0 smooth, 1 fully broken).
 */
export const GALAXY_TYPES: Record<string, { bulge: number; bulge_re: number; arms: number; pitch_deg: number; arm_contrast: number; bar: number; lumps: number }> = {
  elliptical: { bulge: 1, bulge_re: 1, arms: 0, pitch_deg: 0, arm_contrast: 0, bar: 0, lumps: 0 },
  lenticular: { bulge: 0.5, bulge_re: 0.35, arms: 0, pitch_deg: 0, arm_contrast: 0, bar: 0, lumps: 0 },
  disc: { bulge: 0.15, bulge_re: 0.2, arms: 2, pitch_deg: 20, arm_contrast: 0.7, bar: 0, lumps: 0.15 },
  barred: { bulge: 0.2, bulge_re: 0.2, arms: 2, pitch_deg: 18, arm_contrast: 0.7, bar: 0.6, lumps: 0.15 },
  irregular: { bulge: 0, bulge_re: 0.2, arms: 0, pitch_deg: 0, arm_contrast: 0, bar: 0, lumps: 0.7 },
  dwarf: { bulge: 0, bulge_re: 0.2, arms: 0, pitch_deg: 0, arm_contrast: 0, bar: 0, lumps: 0.25 },
};

/** A colour temperature from the kernel's B-V (Ballesteros 2012, by the sky's one copy, `tempFromBV`); unknown reads as the Sun's 0.65. */
export function bvTemperature(b_v: number | null): number {
  return tempFromBV(Math.min(2, b_v ?? 0.65));
}

/** The young stars' share of a galaxy's visible light, by the True galaxy's own light laws. */
export function youngShare(stellar_mass_msun: number, sfr_msun_yr: number): number {
  const old = GALAXY_LIGHT.old_l_per_m * Math.max(0, stellar_mass_msun);
  const young = GALAXY_LIGHT.young_l_per_sfr * Math.max(0, sfr_msun_yr);
  return old + young > 0 ? young / (old + young) : 0;
}
