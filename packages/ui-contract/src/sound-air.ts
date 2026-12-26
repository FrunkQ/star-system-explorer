// Sound in a gas (AS2): what a world's air does to a clip on its way from
// where it is made to where it is heard. The physics is the kernel's (`weather
// {want: "sound"}`, `air`; blocks `sse.sound.*`); this module only compares two
// airs and hands the DSP (packages/sound/src/path.ts) what to do. Pure data.
//
// A clip was recorded in some air: its "home". That is a world like any other,
// asked of the kernel the same way, so nothing here knows Earth's numbers.
import { sayNumber } from "./figures.ts";

/** One pitch through the air, as the kernel gives it. */
export interface SoundBand {
  hz: number;
  speed_m_s: number;
  /** Share of the wave's height lost each metre (nepers per metre). */
  loss_per_m: number;
}

/** The air as sound meets it (kernel `SoundAir`). */
export interface SoundAir {
  temperature_k: number;
  pressure_bar: number;
  density_kg_m3: number;
  gases: Record<string, number>;
  bands: SoundBand[];
  voice: { tract_hz: number; fold_share: number; shout_pa: number; shout_reach_m: number };
  /** Gases whose waiting time is an estimate, not a measurement. */
  estimated?: string[];
}

/**
 * What makes the sound. A `voice` breathes the air: its mouth rings at the air's
 * speed and its folds swing the air's weight. A `speaker` (a suit's, a ship's)
 * keeps its own pitch and colour; only its push and the way over change. So does
 * anything whose own stiffness sets its note: a string, a clap, a dropped spanner.
 * A `pipe` (a flute) is played full of the air: its note follows the air's speed.
 */
export type SoundMaker = "voice" | "speaker" | "pipe";

/** What to do to a clip. */
export interface AirPath {
  /** The colour of the voice (its resonances) times this. */
  colour: number;
  /** The voice's own note times this. */
  note: number;
  /** Loudness at one metre, over the clip's own. */
  push: number;
  /** Metres from maker to listener. */
  distance_m: number;
  /** Seconds before the first of it arrives. */
  delay_s: number;
  /** Seconds the slowest pitch arrives after the quickest. */
  smear_s: number;
  bands: PathBand[];
}

export interface PathBand {
  hz: number;
  /** Height of the wave left at the listener, over its height at one metre. */
  left: number;
  /** Seconds this pitch arrives after the quickest. */
  late_s: number;
}

/** The distance a clip's microphone is taken to be from its maker. */
export const NEAR_M = 1;

/** The way a clip made in `home` air sounds in `here` air, `distance_m` away. */
export function airPath(home: SoundAir, here: SoundAir, distance_m: number, maker: SoundMaker = "voice"): AirPath {
  const d = Math.max(NEAR_M, distance_m);
  const over = d - NEAR_M;
  const quickest = Math.max(...here.bands.map((b) => b.speed_m_s));
  const slowest = Math.min(...here.bands.map((b) => b.speed_m_s));
  // A mouth and a flute both ring at the air's speed; only a voice's note is made apart from its ringing.
  const rings = here.voice.tract_hz / home.voice.tract_hz;
  return {
    colour: maker === "speaker" ? 1 : rings,
    note: maker === "speaker" ? 1 : maker === "pipe" ? rings : here.voice.fold_share / home.voice.fold_share,
    push: here.voice.shout_pa / home.voice.shout_pa,
    distance_m: d,
    delay_s: d / quickest,
    smear_s: over / slowest - over / quickest,
    bands: here.bands.map((b) => ({ hz: b.hz, left: (NEAR_M / d) * Math.exp(-b.loss_per_m * over), late_s: over / b.speed_m_s - over / quickest })),
  };
}

/** A band's value at any pitch: straight between neighbours by octave, held at the bottom; loss keeps growing with pitch squared past the top. */
export function bandAt(bands: readonly PathBand[], hz: number, near: number = NEAR_M): PathBand {
  const first = bands[0]!;
  const last = bands[bands.length - 1]!;
  if (hz <= first.hz) return { ...first, hz };
  if (hz >= last.hz) {
    const all = bands.length > 1 ? (hz / last.hz) ** 2 : 1;
    const spread = near;
    return { hz, left: spread * (last.left / spread) ** all, late_s: last.late_s };
  }
  let i = 1;
  while (bands[i]!.hz < hz) i++;
  const a = bands[i - 1]!;
  const b = bands[i]!;
  const u = Math.log(hz / a.hz) / Math.log(b.hz / a.hz);
  const floor = 1e-30;
  const left = Math.exp((1 - u) * Math.log(Math.max(a.left, floor)) + u * Math.log(Math.max(b.left, floor)));
  return { hz, left, late_s: (1 - u) * a.late_s + u * b.late_s };
}

const DB = (x: number) => 20 * Math.log10(Math.max(x, 1e-30));

/** Plain words for the sound's caption: never sound alone. */
export function airWords(path: AirPath): string[] {
  const out: string[] = [];
  const share = (r: number) => (r >= 2 ? `${sayNumber(r, 2)} times` : `${Math.round(Math.abs(r - 1) * 100)}%`);
  if (Math.abs(path.colour - 1) >= 0.03 && path.colour !== path.note) out.push(`The voice's colour is ${share(path.colour)} ${path.colour > 1 ? "higher" : "deeper"}.`);
  if (Math.abs(path.note - 1) >= 0.02) out.push(`Its note is ${share(path.note)} ${path.note > 1 ? "higher" : "deeper"}.`);
  const push = DB(path.push);
  if (Math.abs(push) >= 1) out.push(`The same effort is ${Math.round(Math.abs(push))} decibels ${push > 0 ? "louder" : "quieter"}.`);
  // Against the lowest pitch: what the air alone took from a high one.
  const lost = DB(bandAt(path.bands, 250, NEAR_M / path.distance_m).left) - DB(bandAt(path.bands, 4000, NEAR_M / path.distance_m).left);
  if (lost >= 3) out.push(`Over ${Math.round(path.distance_m)} m the air takes ${Math.round(lost)} decibels more from high notes than from low ones.`);
  if (path.smear_s >= 0.005) out.push(`High notes arrive ${Math.round(path.smear_s * 1000)} thousandths of a second early.`);
  return out;
}
