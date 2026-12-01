// The place line's trail below the system (free camera design 4.9, FC1): the steps from the system down to what is
// selected (a world, a moon, a craft), and for each step only its own level, so any object at any level is one pick
// away (Alex, 30 Nov 01:56: "every part of the breadcrumb is its own picker... it only shows its level"). Pure.

import type { SceneSubject } from "./scene.ts";

/** A row of one level: an object by address and its name. */
export interface LevelRow {
  id: string;
  label: string;
  caption?: string;
}

const row = (s: SceneSubject): LevelRow => ({ id: s.address, label: s.label });

/** The system's own body (its star, or the point its stars go round): the one with no parent in the scene. */
export function trailRoot(subjects: readonly SceneSubject[]): SceneSubject | undefined {
  const here = new Set(subjects.map((s) => s.address));
  return subjects.find((s) => !s.parent || !here.has(s.parent));
}

/**
 * The steps from the system down to `selection`, top first. The system's own body is left out when something below it
 * is chosen (the system's name stands for it), and kept when it is itself the choice.
 */
export function trailDown(subjects: readonly SceneSubject[], selection: string | null): SceneSubject[] {
  const by = new Map(subjects.map((s) => [s.address, s]));
  const out: SceneSubject[] = [];
  for (let s = selection ? by.get(selection) : undefined, n = 0; s && n < 32; s = s.parent ? by.get(s.parent) : undefined, n++) out.unshift(s);
  const root = trailRoot(subjects);
  return out.length > 1 && out[0] === root ? out.slice(1) : out;
}

/**
 * The level a step sits on: everything with the same parent, in the scene's order. The level just below the system
 * holds the system's own body first, then what goes round it.
 */
export function levelOf(subjects: readonly SceneSubject[], address: string): LevelRow[] {
  const s = subjects.find((x) => x.address === address);
  const root = trailRoot(subjects);
  if (!s) return [];
  if (s === root || s.parent === root?.address) return insideOf(subjects, null);
  return subjects.filter((x) => x.parent === s.parent).map(row);
}

/** What sits directly inside `address` (null: the system, its own body first and then what goes round it). */
export function insideOf(subjects: readonly SceneSubject[], address: string | null): LevelRow[] {
  const root = trailRoot(subjects);
  if (address === null || address === root?.address) return [...(root ? [root] : []), ...subjects.filter((x) => root && x.parent === root.address)].map(row);
  return subjects.filter((x) => x.parent === address).map(row);
}
