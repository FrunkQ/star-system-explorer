// The camera's contrast wheel and its filters (Alex, 1 Jan 2027: "a manual wheel the user can tweak to get deep colour,
// obviously false as they twiddled an enhancement control. Perhaps have that among other camera filters... stuff
// relevant to stellar stuff"). Both are one thing to the picture: a `Grade`, a row of numbers for the one step the
// shared finish takes (renderer grade.ts). Nothing here is light the engine has worked out: a grade changes the finished
// picture and says so. Light itself, band by band and line by line, is the Sensor's (view-lens.ts).
//
// Natural is the default everywhere, and stays what the picture is until a hand turns the wheel or picks a filter.

export type Rgb = readonly [number, number, number];

/** What is done to a finished picture. Every part has a value that does nothing (`NO_GRADE`). */
export interface Grade {
  /** Contrast about the brightness round each place, as a power: 1 leaves it. */
  power: number;
  /** How far each colour is taken from grey, as a power: 1 leaves it. */
  colour: number;
  /** How much of that is measured from the colour round each place rather than from grey, 0 to 1: at 0 a pale yellow
   * world turns yellower all over, at 1 only what differs from its surroundings is brought out. */
  local: number;
  /** What red, green and blue are made from, row by row. */
  mix: readonly [Rgb, Rgb, Rgb];
  /** What black and white are printed as, on the screen's own scale (0 to 1). */
  black: Rgb;
  white: Rgb;
  /** Film grain, as a share of the screen's range. */
  grain: number;
}
const AS_IS = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const;
export const NO_GRADE: Grade = { power: 1, colour: 1, local: 0.5, mix: AS_IS, black: [0, 0, 0], white: [1, 1, 1], grain: 0 };

/** The wheel's stops: 0 is Natural. Each is a fifth more power, so 7 is the 2.4 that NASA's published map of Jupiter
 * (PIA19643) has over Hubble's measured brightness. */
export const CONTRAST_STEPS: readonly number[] = Array.from({ length: 11 }, (_, i) => i);
const PER_STEP = 0.2;
export const contrastPower = (step: number): number => 1 + PER_STEP * step;
export const contrastWords = (step: number): string => (step === 0 ? "Natural" : `+${step}`);

/** One filter: its name, what it is after, and its numbers. */
export interface CameraFilter {
  id: string;
  name: string;
  /** What it is after and what it does, as its title. */
  says: string;
  grade: Partial<Grade>;
}
/** A picture in one colour, from these shares of its red, green and blue. */
const mono = (...row: Rgb): Grade["mix"] => [row, row, row];
/** The filters offered: looks borrowed from astronomy's own history of pictures, the names ours. */
export const CAMERA_FILTERS: readonly CameraFilter[] = [
  { id: "minerals", name: "Minerals", says: "Small differences in colour pushed hard, as on the probes' maps of what the Moon is made of", grade: { power: 1.5, colour: 4.5, local: 1 } },
  { id: "moon-film", name: "Moon film", says: "Colour film as it came home from the Moon: deep colour, blue shadows, warm whites, fine grain", grade: { power: 1.35, colour: 1.5, local: 0.3, mix: [[1.03, 0.02, 0], [0, 1, 0], [0, 0.06, 0.97]], black: [0.035, 0.045, 0.06], white: [1, 0.985, 0.94], grain: 0.035 } },
  { id: "silver", name: "Silver", says: "Black and white film, strong and grainy", grade: { power: 1.8, mix: mono(0.3, 0.5, 0.2), black: [0.02, 0.02, 0.022], grain: 0.05 } },
  { id: "red-glass", name: "Red glass", says: "Black and white from the red alone: what an observer screws in to bring out dark ground on Mars", grade: { power: 1.7, mix: mono(0.95, 0.05, 0) } },
  { id: "gold-and-teal", name: "Gold and teal", says: "The colours a narrow-band nebula picture is printed in. Only the colours: the real light, line by line, is the Sensor's Hubble palette", grade: { power: 1.5, colour: 1.8, local: 0.6, mix: [[1.05, 0.1, -0.1], [0.5, 0.35, 0.15], [-0.1, 0.55, 0.65]] } },
  { id: "faded-print", name: "Faded print", says: "A colour print left in a drawer since the seventies", grade: { power: 0.9, colour: 0.8, mix: [[1.05, 0.05, 0], [0.03, 0.95, 0.02], [0.03, 0.1, 0.8]], black: [0.14, 0.1, 0.11], white: [0.98, 0.93, 0.82], grain: 0.02 } },
  { id: "blueprint", name: "Blueprint", says: "White on draughtsman's blue", grade: { power: 1.5, mix: mono(0.3, 0.6, 0.1), black: [0.02, 0.09, 0.24], white: [0.93, 0.97, 1] } },
];
export const FILTER_AMOUNTS: readonly number[] = [0.25, 0.5, 0.75, 1];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** The picture's grade for a wheel's stop and a filter at its strength; null where neither does anything, so the
 * finish draws as if there were none. The wheel's power is laid on the filter's own. */
export function gradeFor(contrast: number, filter: CameraFilter | undefined, amount = 1): Grade | null {
  if (!contrast && !(filter && amount > 0)) return null;
  const f = { ...NO_GRADE, ...filter?.grade };
  const t = filter ? amount : 0;
  const wheel = contrastPower(contrast);
  return {
    power: lerp(1, f.power, t) * wheel,
    colour: lerp(1, f.colour, t) * wheel,
    local: lerp(NO_GRADE.local, f.local, t),
    mix: [lerp3(AS_IS[0], f.mix[0], t), lerp3(AS_IS[1], f.mix[1], t), lerp3(AS_IS[2], f.mix[2], t)],
    black: lerp3(NO_GRADE.black, f.black, t),
    white: lerp3(NO_GRADE.white, f.white, t),
    grain: f.grain * t,
  };
}

/** What the camera bar and a postcard say of a picture that has been enhanced; null of one that has not. */
export function gradeNote(contrast: number, filter: CameraFilter | undefined, amount = 1): string | null {
  const parts = [filter && amount > 0 ? `${filter.name}${amount < 1 ? ` ${Math.round(amount * 100)}%` : ""}` : null, contrast ? `contrast ${contrastWords(contrast)}` : null].filter(Boolean);
  return parts.length ? `Enhanced \u00b7 ${parts.join(" \u00b7 ")}` : null;
}

/** The colour a filter prints black space as, for what is drawn behind a clear canvas; null where black stays black. */
export const liftCss = (g: Grade | null): string | null => (g && g.black.some((x) => x > 0) ? `rgb(${g.black.map((x) => Math.round(x * 255)).join(", ")})` : null);
