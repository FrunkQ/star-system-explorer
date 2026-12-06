// The giant lab's pictures (parity P4, row A7): every lab giant made by the kernel in one call (`lab_giants`), then each
// drawn in turn through the one True door every giant uses (`readTrueFace`), its weather asked with the giant's own
// conditions in place of a system and a body, and stood still as a portrait (`trueTurn`, one frame). Pictures are kept
// for the page's life by the cell's key, so going back to the lab never draws one twice.
import { labCells, labClip, labKey, LAB_BASE_AGE_MYR, LAB_ROWS, PRESENT_S, type AirClip, type Json, type LabGiant, type ViewSession } from "../../../ui-contract/src/index.ts";
import { readTrueFace, trueTurn, type FaceReader } from "../../../renderer/src/index.ts";

/** One lab giant's picture: drawing, drawn (a still and what it is), or why there is none. */
export type LabPicture = { state: "drawing" } | { state: "drawn"; src: string } | { state: "none"; why: string };

/** One cell of the sheet: the giant the kernel made (or why not) and its picture. */
export interface LabCell {
  key: string;
  row: string;
  label: string;
  giant: LabGiant | null;
  why?: string;
  clip: AirClip | null;
}

export const lab: { cells: LabCell[]; pictures: Record<string, LabPicture>; made: boolean; failed: string | null } = $state({ cells: [], pictures: {}, made: false, failed: null });

/** A portrait's size, px. */
export const LAB_PX = 128;

const BODY = "lab:giant";
const SYSTEM = "lab";

/**
 * The kernel doors a True face reads, with a lab giant in place of a world: its weather from its own conditions, no
 * ground (a giant's face is its decks), its air's facts (mix, gravity, 1 bar temperature, radius) and its star's light
 * for the gas over its decks.
 */
export function labReader(session: ViewSession, g: LabGiant): FaceReader {
  const c = g.conditions as { radius_m?: number; gravity_m_s2?: number; gases?: Record<string, number> };
  const facts: Record<string, Json> = { "body.radius": c.radius_m ?? 0 };
  for (const [gas, x] of Object.entries(c.gases ?? {})) facts[`atmosphere.composition.${gas}`] = x;
  const s = session as unknown as FaceReader;
  return {
    weather: (ask: Record<string, unknown>) => {
      const { system: _s, body: _b, at_s: _a, ...rest } = ask;
      return s.weather({ ...rest, conditions: g.conditions });
    },
    readMatter: (a) => s.readMatter(a),
    surfaceTiles: async () => ({ ok: true as const, tiles: [], refused: [], kind: "cloud-deck" }),
    campaignNow: async () => ({ ok: true as const, at_s: PRESENT_S, set: false }),
    resolvedSystem: async () => ({
      ok: true as const,
      result: {
        surfaces: [{ address: BODY, gravity_m_s2: c.gravity_m_s2, t_surface_now_k: g.t_k, reference_radius_m: c.radius_m } as { address: string }],
        facts: { [BODY]: facts, ...(g.star_t_k ? { [`${SYSTEM}/star:0`]: { "star.effective_temperature": g.star_t_k } } : {}) },
      },
    }),
    ...(s.readAirOptics ? { readAirOptics: (airs: Json[], wl?: number[]) => s.readAirOptics!(airs, wl) } : {}),
    ...(s.lightThroughGas ? { lightThroughGas: (p: Json[]) => s.lightThroughGas!(p) } : {}),
  };
}

let making: Promise<void> | null = null;
/** Whether the lab is on screen: pictures are drawn only while it is (the kernel's one worker is shared). */
let active = false;
let drawing = false;

/** Make every row's giants (once a page) and draw their portraits one at a time while the lab shows. Returns the close. */
export function openLab(session: ViewSession): () => void {
  active = true;
  making ??= make(session);
  void making.then(() => drawAll(session));
  return () => (active = false);
}

async function make(session: ViewSession): Promise<void> {
  if (!session.labGiants) {
    lab.failed = "this seat cannot make the lab's giants";
    return;
  }
  const asks = labCells(LAB_ROWS);
  const r = await session.labGiants(
    asks.map((a) => a.ask),
    { base_age_myr: LAB_BASE_AGE_MYR },
  );
  if (!r.ok) {
    lab.failed = r.message;
    making = null;
    return;
  }
  let made = 0;
  lab.cells = asks.map((a, n) => {
    const refused = r.result.refused.find((x) => x.n === n);
    const giant = refused ? null : (r.result.cells[made++] ?? null);
    return { key: labKey(a.row, a.ask.label), row: a.row, label: a.ask.label, giant, ...(refused ? { why: refused.why } : {}), clip: giant ? labClip(giant) : null };
  });
  lab.made = true;
}

async function drawAll(session: ViewSession): Promise<void> {
  if (drawing) return;
  drawing = true;
  try {
    for (const cell of lab.cells) {
      if (!active) return;
      const had = lab.pictures[cell.key];
      if (had && had.state !== "drawing") continue;
      if (!cell.giant) {
        lab.pictures[cell.key] = { state: "none", why: cell.why ?? "the kernel made no giant for it" };
        continue;
      }
      lab.pictures[cell.key] = { state: "drawing" };
      lab.pictures[cell.key] = await draw(session, cell.key, cell.giant).catch((e) => ({ state: "none" as const, why: e instanceof Error ? e.message : String(e) }));
    }
  } finally {
    drawing = false;
  }
}

async function draw(session: ViewSession, key: string, g: LabGiant): Promise<LabPicture> {
  const look = await readTrueFace(labReader(session, g), SYSTEM, BODY, { detail: false });
  if (typeof look === "string") return { state: "none", why: look };
  const radius_m = (g.conditions as { radius_m?: number }).radius_m;
  const turn = await trueTurn({ key, star: false, colour: "grey", ...(radius_m ? { radius_m } : {}), surface: look.tex, heat: { t_k: g.t_k } }, { size: LAB_PX, frames: 1 });
  if (!turn) return { state: "none", why: "this device has no GPU to draw True with" };
  if (!turn.lit) return { state: "none", why: "it drew dark" };
  const blob = await new Promise<Blob | null>((res) => turn.sheet.toBlob(res, "image/webp", 0.85));
  if (!blob) return { state: "none", why: "this browser could not keep the picture" };
  return { state: "drawn", src: URL.createObjectURL(blob) };
}
