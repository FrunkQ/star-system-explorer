/** The pitches a sound's loudness is read at, Hz: the laws fill them and the synth draws between them. */
export const BANDS = 48;
export const LOW_HZ = 25;
export const HIGH_HZ = 18000;
export const PITCHES: readonly number[] = Array.from({ length: BANDS }, (_, i) => LOW_HZ * Math.pow(HIGH_HZ / LOW_HZ, i / (BANDS - 1)));
/** How much of the scale each stands for, Hz. */
export const WIDTHS: readonly number[] = PITCHES.map((f) => f * (Math.log(HIGH_HZ / LOW_HZ) / (BANDS - 1)));
