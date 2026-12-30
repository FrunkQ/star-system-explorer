// A player's scene as the system picture draws it. The game master's chart draws a `SystemScene`; a player's screen has
// a `PlayerScene`, the facts its audience has been given. This turns one into the other through the same reader the
// chart uses (make.ts `sceneFromResolved`), so both screens draw from the same words. Nothing is worked out for a fact
// that is not there: a world whose distance is not known is named and never placed, and one whose place on its orbit
// is not known says its phase is only spread.
import { subjectName, type PlayerFact, type PlayerScene, type PlayerSubject } from "./player-scene.ts";
import type { Json } from "./json.ts";
import type { SceneSubject, SystemScene } from "./scene.ts";
import { sceneFromResolved, type SystemResolved } from "./make.ts";

/** What this audience was told of a fact: its value, or the middle of the range it was given. */
const told = (f: PlayerFact): Json | undefined => (f.value !== undefined && f.value !== null ? f.value : f.band ? (f.band[0] + f.band[1]) / 2 : undefined);

/** The system as one audience knows it, in the shape the kernel's own read has. */
export function systemKnown(scene: PlayerScene): SystemResolved {
  const facts: Record<string, Record<string, Json>> = {};
  for (const s of scene.subjects) {
    const row: Record<string, Json> = {};
    for (const f of s.facts) {
      const v = told(f);
      if (v !== undefined) row[f.field] = v;
    }
    facts[s.address] = row;
  }
  return { type: "system_resolved", system: scene.scope, source: "facts", facts, surfaces: [], tiles: [], refused: [] };
}

const isCraft = (address: string) => /\/(construct|craft):[^/]*$/.test(address);
/** A belt or the comets' cloud, which a name given to it brings into the scene: never a world out of its place. */
const isCloud = (address: string) => /\/cloud:[^/]*$/.test(address);
const isSystem = (scope: string) => /\/sys:[^/]*$/.test(scope);

/** A player's scene of a star system as the chart's own scene; null for a scene of anything else. */
export function systemFromPlayer(scene: PlayerScene): SystemScene | null {
  if (!isSystem(scene.scope)) return null;
  const top = scene.subjects.find((s) => s.address === scene.scope);
  const known = systemKnown(scene);
  // The chart's reader takes a body of no kind and no mass for a stray record. Here it is a world whose mass is not known.
  for (const [a, row] of Object.entries(known.facts)) if (/\/body:[^/]*$/.test(a) && row["body.kind"] === undefined) row["body.kind"] = "planetary-body";
  const read = sceneFromResolved(known, top ? subjectName(top) : undefined);
  const subjects: SceneSubject[] = read.subjects.map((s) => (s.orbit ? { ...s, orbit: { ...s.orbit, spread: true } } : s));
  // A campaign that keeps the star's facts on the system itself has no star of its own under it: the system is the star.
  if (top && !subjects.some((s) => s.kind === "star")) {
    subjects.unshift(starOf(scene, top));
    for (const s of subjects) if (s.parent === undefined && s.address !== top.address) s.parent = top.address;
  }
  const star = subjects.find((s) => s.kind === "star" && !s.orbit)?.address;
  // Known to be here, but not where: named in the note, never placed by guess.
  const have = new Set(subjects.map((s) => s.address));
  for (const s of scene.subjects) {
    if (s.address === scene.scope || have.has(s.address) || isCraft(s.address) || isCloud(s.address)) continue;
    const up = s.address.slice(0, s.address.lastIndexOf("/"));
    subjects.push({ address: s.address, kind: "planet", label: subjectName(s), parent: have.has(up) ? up : star, unplaced: true, facts: [], stamps: [], tags: [] });
  }
  return { ...read, subjects };
}

function starOf(scene: PlayerScene, top: PlayerSubject): SceneSubject {
  // Read through the chart's reader as a star of its own, then given the system's address.
  const at = `${scene.scope}/star:0`;
  const alone: PlayerScene = { ...scene, subjects: [{ ...top, address: at }] };
  const s = sceneFromResolved(systemKnown(alone)).subjects[0];
  return s ? { ...s, address: top.address, label: subjectName(top) } : { address: top.address, kind: "star", label: subjectName(top), facts: [], stamps: [], tags: [] };
}

/** The facts a world's drawn face shows. */
const PAINTS = /^(surface|atmosphere|ocean|planet|life|settlements)\./;

/**
 * The worlds whose whole face an audience may see drawn: it has been given something of what the face shows, and
 * nothing the face shows is being kept from it (`all` is the game master's scene). A face is one picture, so it is
 * drawn whole or not at all.
 */
export function facesOpen(own: PlayerScene, all: PlayerScene): string[] {
  const gm = new Map(all.subjects.map((s) => [s.address, s]));
  return own.subjects.flatMap((s) => {
    const given = new Set(s.facts.filter((f) => PAINTS.test(f.field) && f.value !== undefined && f.value !== null).map((f) => f.field));
    if (!given.size) return [];
    const whole = gm.get(s.address)?.facts.every((f) => !PAINTS.test(f.field) || given.has(f.field));
    return whole ? [s.address] : [];
  });
}
