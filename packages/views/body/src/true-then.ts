// A world's True look at the date a look ahead shows (TP11): the same face maker and the same store as today's, asked
// through a reader that answers for that date (renderer face-then.ts). Today's faces are never touched, so putting the
// slider back shows them at once. One date is read at a time and only the last one asked for is waited on: a slider
// pulled through a star's life reads the few dates it rests near, and the last face stays up until the next is whole.
import { readerThen, readTrueFace, type FaceReader, type TrueTexture } from "../../../renderer/src/index.ts";
import { faceUnder, type DateUnder, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
import { noteTrue, trueAirs, type TrueAir } from "./true-store.ts";

export interface ThenLook {
  /** The date it was read for (`faceUnder`). */
  date: string;
  surface: TrueTexture;
  air: TrueAir | null;
}

/** Faces kept, the oldest let go first: each is as big as one of today's. */
const KEPT = 12;
const kept = new Map<string, ThenLook>();
const shown = new Map<string, ThenLook>();
const wanted = new Map<string, { date: string; under: DateUnder }>();
const reading = new Set<string>();

/** The look `address` wears in `scene`: the date's own, or the last read while that is on its way. Null: today's. */
export function thenLook(scene: Pick<SystemScene, "system" | "worlds_then">, address: string): ThenLook | null {
  const d = faceUnder(scene.worlds_then?.[address]);
  if (!d) return null;
  const key = `${scene.system}|${address}`;
  return kept.get(`${key}@${d.key}`) ?? shown.get(key) ?? null;
}

/** Have `address` read as it is in `scene`; `onTrue` tells whoever watches the world when it is in. */
export function wantThen(ctx: Pick<ViewContext, "session">, scene: Pick<SystemScene, "system" | "worlds_then">, address: string): void {
  const key = `${scene.system}|${address}`;
  const d = faceUnder(scene.worlds_then?.[address]);
  // Back at today: the next look ahead starts from today's face, not from this one's last.
  if (!d) return void (wanted.delete(key), shown.delete(key));
  if (kept.has(`${key}@${d.key}`)) return void (wanted.delete(key), shown.set(key, kept.get(`${key}@${d.key}`)!));
  wanted.set(key, { date: d.key, under: d.under });
  if (!reading.has(key)) void readWanted(ctx, scene.system, address, key);
}

async function readWanted(ctx: Pick<ViewContext, "session">, system: string, address: string, key: string): Promise<void> {
  reading.add(key);
  try {
    for (let w = wanted.get(key); w; w = wanted.get(key)) {
      const f = await readTrueFace(await readerThen(ctx.session as unknown as FaceReader, system, address, w.under), system, address, { stir: false, quick: true }).catch((e: unknown) => String(e));
      if (wanted.get(key) === w) wanted.delete(key);
      if (typeof f === "string") continue;
      const today = trueAirs.get(key);
      const air: TrueAir = {
        ...(f.ground ? { ground: f.ground } : {}),
        ...(f.clouds ? { clouds: f.clouds } : {}),
        ...(f.air ? { air: f.air } : {}),
        ...(today?.flatten !== undefined ? { flatten: today.flatten } : {}),
        ...(today?.stretch ? { stretch: today.stretch } : {}),
        // Its seas glint for as long as it has any.
        ...(today?.sea && w.under.sea_left > 0 ? { sea: today.sea } : {}),
      };
      const look = { date: w.date, surface: f.tex, air };
      kept.set(`${key}@${w.date}`, look);
      for (const old of [...kept.keys()].slice(0, Math.max(0, kept.size - KEPT))) kept.delete(old);
      shown.set(key, look);
      noteTrue(key);
    }
  } finally {
    reading.delete(key);
  }
}
