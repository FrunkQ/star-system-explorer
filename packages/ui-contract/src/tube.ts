// The campaign's old screens: one choice for every old-tube screen in the app, whatever draws it (the players' Phosphor
// look, the Hauler kit, the ship's own screen on the way down). Alex, 30 Dec 2026: "update all green screen to this [red
// and green]... and other pair amber/???", then "a few more ultra cool pairs and keep the basic monocolour that can be ANY
// colour. defined once in some type of settings for the campaign... crt level... and have vector there as an option and
// colour vector... no raster but points glow". Kept with the campaign and sent to its players' screens. Presentation only.
//
// A screen has two inks. The first draws everything. The second is kept for two things: what the crew is going to
// (`target`), and what is wrong (`alert`). It is never decoration, and never says a thing alone: a word, a shape or a
// flash goes with it, so nothing hangs on telling two colours apart. Each pair is checked for every colour vision.
import { contrastOf, type Palette } from "./atlas/kit.ts";

/** Tube: drawn in lines, with scan lines and flicker. Vector: the beam draws each line itself, so there is no raster, and
 * its end points glow. Colour vector: the same with a beam of any colour, so maps and symbols keep theirs. */
export const TUBE_KINDS = ["tube", "vector", "colour-vector"] as const;
export type TubeKind = (typeof TUBE_KINDS)[number];
export const TUBE_KIND_WORDS: Record<TubeKind, string> = { tube: "Tube", vector: "Vector", "colour-vector": "Colour vector" };
export const TUBE_KIND_SAYS: Record<TubeKind, string> = {
  tube: "An old picture tube: scan lines, glow and flicker.",
  vector: "Drawn by the beam itself: no scan lines, sharp glowing lines, bright points where they end.",
  "colour-vector": "A vector screen with a beam of every colour: maps and symbols keep their own.",
};

export interface TubePair {
  id: string;
  name: string;
  ink: string;
  second: string;
}
/** The green tube's inks, which every old screen starts with. */
export const GREEN_TUBE = { ink: "#5CFF8A", second: "#FF5B45" } as const;
/** The red a red alert is called in where the beam can be any colour. */
export const ALERT_RED = GREEN_TUBE.second;
export const TUBE_PAIRS: readonly TubePair[] = [
  { id: "green-red", name: "Green and red", ...GREEN_TUBE },
  // Red is too near amber: to eyes that see no green the two are ΔE 20 apart, where ice blue is 80 or more for everyone.
  { id: "amber-ice", name: "Amber and ice blue", ink: "#FFB547", second: "#7FD4FF" },
  { id: "ice-orange", name: "Ice blue and orange", ink: "#8FE3FF", second: "#FF8A3D" },
  { id: "violet-lime", name: "Violet and lime", ink: "#B79CFF", second: "#C8FF3D" },
  { id: "cyan-magenta", name: "Cyan and magenta", ink: "#3DF5F0", second: "#FF5FC4" },
  { id: "pink-aqua", name: "Pink and aqua", ink: "#FF8AD8", second: "#3DFFE0" },
  { id: "gold-violet", name: "Gold and violet", ink: "#FFD84D", second: "#B98CFF" },
  { id: "red-ice", name: "Night red and ice", ink: "#FF5B45", second: "#BFEFFF" },
  { id: "white-red", name: "White and red", ink: "#E8ECF2", second: "#FF5B45" },
];

export interface OldScreens {
  kind: TubeKind;
  ink: string;
  /** The second ink; null: one colour, where targets and warnings are the same ink, brighter. */
  second: string | null;
  /** How much of a CRT it is, 0 (clean) to 1: glow, scan lines, flicker, dark corners, and the glass until a device says otherwise. */
  level: number;
}
export const DEFAULT_OLD_SCREENS: OldScreens = { kind: "tube", ...GREEN_TUBE, level: 0.5 };

const HEX = /^#[0-9a-f]{6}$/i;
/** A kept choice, read back field by field: anything missing or wrong is the usual one. */
export function readOldScreens(raw: unknown): OldScreens {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const D = DEFAULT_OLD_SCREENS;
  const hex = (v: unknown) => (typeof v === "string" && HEX.test(v) ? v.toUpperCase() : null);
  const ink = hex(r.ink);
  return {
    kind: (TUBE_KINDS as readonly unknown[]).includes(r.kind) ? (r.kind as TubeKind) : D.kind,
    ink: ink ?? D.ink,
    second: r.second === null ? null : (hex(r.second) ?? (ink ? null : D.second)),
    level: typeof r.level === "number" && r.level >= 0 && r.level <= 1 ? r.level : D.level,
  };
}
/** The pair these inks are, if they are one of ours. */
export const tubePairOf = (s: OldScreens): TubePair | undefined => TUBE_PAIRS.find((p) => p.ink === s.ink && p.second === s.second);
/** What the level is called. */
export const levelSays = (l: number): string => (l <= 0 ? "Clean" : l < 0.35 ? "Light" : l < 0.65 ? "Usual" : l < 0.9 ? "Heavy" : "Worn out");
/** How curved the glass is at a level, until a device chooses for itself: the usual level gives the usual glass. */
export const glassAt = (level: number): number => Math.round(level * 80) / 100;

const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => {
  const y = parts(b);
  return `#${parts(a).map((c, i) => Math.round(c + (y[i]! - c) * t).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
};
/** The dark of an unlit tube: the ink's own hue, deep, so the green tube keeps the ground it always had. */
const unlit = (ink: string, top: number) => `#${parts(ink).map((c) => Math.round((c / 255) ** 2 * top).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
/** An ink lifted toward white just far enough to read on its ground: any colour may be asked for, a dark blue too. */
export function readable(ink: string, ground: string, least: number): string {
  let out = ink;
  for (let t = 0.05; t <= 1 && (contrastOf(out, ground) ?? 21) < least; t += 0.05) out = mix(ink, "#FFFFFF", t);
  return out;
}

/** The two inks and the ground an old screen is drawn in, each made readable. */
export interface TubeInks {
  ink: string;
  /** Where the crew is going. */
  target: string;
  /** What is wrong. */
  alert: string;
  /** The picture's own lines while an alert is called: the alert's ink held back, so what is written over it stands out. */
  alertPicture: string;
  ground: string;
  /** What an alert is called: "Red alert" only where its ink is red. */
  alertWords: string;
}
const isRed = (hex: string) => {
  const [r, g, b] = parts(hex) as [number, number, number];
  return r > 150 && g < 0.45 * r && b < 0.45 * r;
};
export function tubeInks(s: OldScreens): TubeInks {
  const ground = unlit(s.ink, 20);
  const ink = readable(s.ink, ground, 6);
  const second = s.second ? readable(s.second, ground, 5) : mix(ink, "#FFFFFF", 0.55);
  const alert = s.kind === "colour-vector" ? readable(ALERT_RED, ground, 5) : second;
  return { ink, target: second, alert, alertPicture: alert === ALERT_RED ? "#C22F20" : mix(alert, ground, 0.27), ground, alertWords: isRed(alert) ? "Red alert" : "Alert" };
}

/** The choice as a palette the Phosphor look wears (atlas kits' own mechanism, shell kitlook.ts). */
export function tubePalette(s: OldScreens): Palette {
  const t = tubeInks(s);
  const raised = unlit(s.ink, 32);
  return { id: "old-screens", name: "The campaign's", tokens: { ground: t.ground, "ground-raised": raised, ink: t.ink, "ink-muted": readable(mix(t.ink, t.ground, 0.27), raised, 4.6), accent: t.ink, "accent-ink": mix(t.ink, "#FFFFFF", 0.55), alert: t.alert, target: t.target } };
}

/** A change as the `old_screens` command's arguments. */
export const oldScreensArgs = (c: Partial<OldScreens>): Record<string, string | number> => ({ ...(c.kind ? { kind: c.kind } : {}), ...(c.ink ? { ink: c.ink } : {}), ...(c.second !== undefined ? { second: c.second ?? "none" } : {}), ...(c.level !== undefined ? { level: c.level } : {}) });
