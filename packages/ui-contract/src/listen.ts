// Listen (FH13; From here design, section 9): a clip as a world's own air would carry it. The kernel says what the air
// is (`weather {want: "sound"}`), sound-air.ts compares it with the air the clip was recorded in, and this file holds
// what the panel chooses between and the words it says. Pure data: nothing here plays anything.
import { say, sayNumber } from "./figures.ts";
import type { Json } from "./json.ts";
import type { WeatherAsk } from "./session.ts";
import { airPath, airWords, NEAR_M, type AirPath, type SoundAir, type SoundMaker } from "./sound-air.ts";
import { constant } from "./sheet.ts";

/** What makes a clip's sound: someone (or something recorded, played back), a blown pipe, or a thing that rings by itself. */
export type ListenSource = "voice" | "pipe" | "thing";

/** Who is listening. */
export type HeardBy = "suit" | "ear" | "hull";
export const HEARD: readonly { value: HeardBy; label: string; hint: string }[] = [
  { value: "suit", label: "Suit", hint: "Suit to suit: the speaker breathes their own air and is heard through a suit's speaker and microphone" },
  { value: "ear", label: "Bare ear", hint: "As if speaker and listener both stood in this air and breathed it" },
  { value: "hull", label: "In the hull", hint: "From a suit's speaker outside, heard through the ship's wall" },
];

/** Inside a hull the outside comes through its walls: this much of it, and little above this pitch (fudge register, AS4-heard). */
export const WALL = { share: 0.45, hz: 1400 } as const;

/** What the panel remembers, on this device only. */
export interface ListenSettings {
  open: boolean;
  /** A built-in clip's id. The user's own clip is never kept: it goes when the page does. */
  clip: string;
  heard: HeardBy;
  distance_m: number;
  /** Raise or lower what is heard to the clip's own loudness, to compare; else its true loudness. */
  even: boolean;
}
export const defaultListen = (): ListenSettings => ({ open: false, clip: "flute", heard: "ear", distance_m: NEAR_M, even: true });

/** Settings read back from storage, anything unknown replaced by the default. */
export function readListen(raw: string | null, clips: readonly string[]): ListenSettings {
  const d = defaultListen();
  try {
    const o = (JSON.parse(raw ?? "null") ?? {}) as Partial<ListenSettings>;
    return {
      open: o.open === true,
      clip: clips.includes(o.clip!) ? o.clip! : d.clip,
      heard: HEARD.some((h) => h.value === o.heard) ? o.heard! : d.heard,
      distance_m: DISTANCES_M.includes(o.distance_m!) ? o.distance_m! : d.distance_m,
      even: o.even !== false,
    };
  } catch {
    return d;
  }
}

/** The distances offered, m: round figures, each about as many times further than the last. */
export const DISTANCES_M: readonly number[] = [1, 1.5, 2, 3, 5, 7, 10, 15, 20, 30, 50, 70, 100, 150, 200, 300, 500, 700, 1000];
/** The place in `DISTANCES_M` nearest a distance. */
export const distanceStep = (m: number): number => DISTANCES_M.reduce((best, d, i) => (Math.abs(d - m) < Math.abs(DISTANCES_M[best]! - m) ? i : best), 0);

/** The two airs a clip needs: the one it was recorded in, and the one here (null: nothing here carries sound). */
export interface ListenAirs {
  home: SoundAir;
  here: SoundAir | null;
}
export interface ListenReads {
  weather(ask: WeatherAsk): Promise<{ ok: true; data: Json } | { ok: false; message: string }>;
}

/** Where clips are recorded: open air on Earth, in spring. A world asked of the kernel like any other. */
const RECORDED: WeatherAsk = { want: "sound", world: "Earth", lat: 45, lon: 0, day: 100 };

export async function readListenAirs(reads: ListenReads, at: { system: string; body: string; lat: number; lon: number; day: number }): Promise<{ ok: true; airs: ListenAirs } | { ok: false; message: string }> {
  const [home, here] = await Promise.all([reads.weather(RECORDED), reads.weather({ want: "sound", ...at })]);
  if (!home.ok) return home;
  if (!here.ok) return here;
  const air = (d: Json) => (d as { air?: SoundAir } | null)?.air ?? null;
  const from = air(home.data);
  if (!from) return { ok: false, message: "the physics in force has no sound blocks" };
  return { ok: true, airs: { home: from, here: air(here.data) } };
}

/** Which of the airs' effects reach the source: a suit keeps a voice in its own air; a flute is always full of the air outside. */
export const makerOf = (source: ListenSource, heard: HeardBy): SoundMaker => (source === "pipe" ? "pipe" : source === "voice" && heard === "ear" ? "voice" : "speaker");

/** What the way over does to a clip; null where there is no air. */
export function listenPath(airs: ListenAirs, source: ListenSource, heard: HeardBy, distance_m: number): AirPath | null {
  if (!airs.here) return null;
  const p = airPath(airs.home, airs.here, distance_m, makerOf(source, heard));
  if (heard !== "hull") return p;
  return { ...p, bands: p.bands.map((b) => ({ ...b, left: (b.left * WALL.share) / Math.sqrt(1 + (b.hz / WALL.hz) ** 4) })) };
}

export interface ListenWords {
  /** The air and what it does to any sound. */
  air: string;
  /** What it did to this clip. */
  says: string[];
}

/** The panel's words: never sound alone. */
export function listenWords(airs: ListenAirs, source: ListenSource, heard: HeardBy, distance_m: number): ListenWords {
  const a = airs.here;
  // The way through the air alone: what a hull's wall takes is said as the wall's.
  const path = listenPath(airs, source, heard === "hull" ? "suit" : heard, distance_m);
  if (!a || !path) return { air: "Silence. There is no air here to carry sound.", says: [] };
  const zero = constant("T0C");
  const c = Math.round(a.temperature_k - zero);
  const speed = a.bands.reduce((p, b) => (Math.abs(b.hz - 1000) < Math.abs(p.hz - 1000) ? b : p)).speed_m_s;
  const warm = say(c + zero, "temperature", { class: "site" }, { sig: Math.max(1, String(Math.abs(c)).length), source: "typed" }).text;
  const says = airWords(path);
  if (path.delay_s >= 0.1) says.push(`It arrives ${sayNumber(path.delay_s, 2)} seconds after it is made.`);
  if (heard === "hull") says.push("The hull's wall takes most of the high notes.");
  return {
    air: `The air is at ${warm}. Sound goes ${sayNumber(Math.round(speed), 3)} m/s, and a shout carries ${say(a.voice.shout_reach_m, "length", undefined, { sig: 2, source: "typed" }).text}.`,
    says: says.length ? says : ["Just as it was recorded."],
  };
}
