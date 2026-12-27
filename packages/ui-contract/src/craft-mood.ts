// How a craft feels (SF1): its readings go into the flow that starts when a craft with a face is drawn (`craft.drawn`,
// Ships with faces), and the strongest of the feelings that come out picks a face. The rules are the flow's, so a person
// can open and change them; the faces and how far a feeling goes for each are the pack's data. Presentation only: what
// comes out is drawn, and is never recorded or read by a sum.
import { CRAFT_DRAWN } from "./flow-starts.ts";
import type { Json } from "./json.ts";
import type { DescentPlan, DescentSample } from "./landing.ts";
import type { FlowDoc } from "./physics.ts";
import type { ShipNow } from "./ships.ts";

/** What a craft can tell of itself, by the quantity kind a flow reads it as; SI, shares from 0 to 1. */
export interface CraftReadings {
  "craft.heating": number;
  "craft.height": number;
  "craft.falling_speed": number;
  "craft.felt_g": number;
  "craft.propellant_left": number;
  "craft.arrived": number;
  "craft.damage": number;
}
/** How far each must move before the flow is asked again; past ten times that, an eighth of itself. */
const STIRS: CraftReadings = { "craft.heating": 2e4, "craft.height": 5, "craft.falling_speed": 1, "craft.felt_g": 0.15, "craft.propellant_left": 0.03, "craft.arrived": 0.5, "craft.damage": 0.1 };
/** The unit each is given in, as the kernel's units are named: what a person reads beside the number. */
const READ_IN: Record<keyof CraftReadings, string> = { "craft.heating": "w_m2", "craft.height": "m", "craft.falling_speed": "m_s", "craft.felt_g": "one", "craft.propellant_left": "one", "craft.arrived": "one", "craft.damage": "one" };
const READINGS = Object.keys(STIRS) as (keyof CraftReadings)[];

/** Whether a craft's readings have moved enough to ask how it feels again. */
export function stirred(a: CraftReadings, b: CraftReadings): boolean {
  return READINGS.some((k) => Math.abs(a[k] - b[k]) > Math.max(STIRS[k], (Math.max(Math.abs(a[k]), Math.abs(b[k])) - 10 * STIRS[k]) / 8));
}

/** One feeling's faces: from each level up, which. */
export interface FaceLadder {
  feeling: string;
  steps: [number, string][];
}
/** The faces the stack's packs bring (`provides.other.faces`, `sse.faces/1`). */
export interface FacesHere {
  /** Each face's numbers (renderer face-look.ts `PoseData`) and its name in words (`label`). */
  expressions: Record<string, { label: string } & Record<string, Json>>;
  ladders: FaceLadder[];
  /** The designs that wear one without being asked, and how (renderer face-patch.ts `FaceWear`); `stock-lander` for the stock landers. */
  wears: Record<string, Record<string, Json>>;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** The faces in force, a later pack's winning; null when no pack brings any. */
export function facesHere(packs: readonly unknown[]): FacesHere | null {
  const out: FacesHere = { expressions: {}, ladders: [], wears: {} };
  let any = false;
  for (const p of packs) {
    const f = (p as { provides?: { other?: { faces?: unknown } } } | null)?.provides?.other?.faces;
    if (!isObj(f) || f.format !== "sse.faces/1") continue;
    any = true;
    if (isObj(f.expressions)) for (const [k, v] of Object.entries(f.expressions)) if (isObj(v)) out.expressions[k] = { ...v, label: typeof v.label === "string" ? v.label : k } as FacesHere["expressions"][string];
    if (Array.isArray(f.ladders)) for (const l of f.ladders as unknown[]) {
      if (!isObj(l) || typeof l.feeling !== "string" || !Array.isArray(l.steps)) continue;
      const steps = (l.steps as unknown[]).filter((s): s is [number, string] => Array.isArray(s) && typeof s[0] === "number" && typeof s[1] === "string").sort((a, b) => a[0] - b[0]);
      const at = out.ladders.findIndex((x) => x.feeling === l.feeling);
      if (at >= 0) out.ladders[at] = { feeling: l.feeling, steps };
      else out.ladders.push({ feeling: l.feeling, steps });
    }
    if (isObj(f.wears)) for (const [k, v] of Object.entries(f.wears)) if (isObj(v)) out.wears[k] = v as Record<string, Json>;
  }
  return any && Object.keys(out.expressions).length ? out : null;
}

/** The strongest feeling, how strong it is and its face; of two as strong, the one listed first. Null: nothing is felt enough to show. */
export function strongest(feelings: Readonly<Record<string, number>>, faces: Pick<FacesHere, "ladders" | "expressions">): { feeling: string; level: number; face: string } | null {
  let best: { feeling: string; level: number; face: string } | null = null;
  for (const l of faces.ladders) {
    const level = feelings[l.feeling] ?? 0;
    const step = l.steps.filter(([from, face]) => level >= from && faces.expressions[face]).at(-1);
    if (step && level > (best?.level ?? 0)) best = { feeling: l.feeling, level, face: step[1] };
  }
  return best;
}
export const faceFor = (feelings: Readonly<Record<string, number>>, faces: Pick<FacesHere, "ladders" | "expressions">): string | null => strongest(feelings, faces)?.face ?? null;

/** The kernel doors this needs (a ViewSession has them). */
export interface MoodReader {
  flows(): readonly string[];
  flowDoc(flow: string): { doc: FlowDoc } | undefined;
  derive(ref: { flow: string; inputs: Record<string, { value: number }>; start?: string; thing?: string }): Promise<{ ok: true; values: Record<string, { value: number }> } | { ok: false; message: string }>;
}

/** The flows in force that say how a craft feels: those that start when one is drawn and read nothing it cannot tell. */
export function moodFlows(k: Pick<MoodReader, "flows" | "flowDoc">): FlowDoc[] {
  return k.flows().flatMap((id) => {
    const d = k.flowDoc(id)?.doc;
    const starts = d?.starts?.some((s) => (typeof s === "string" ? s : s.at) === CRAFT_DRAWN);
    return d && starts && d.inputs?.every((i) => (READINGS as string[]).includes(i.kind)) ? [d] : [];
  });
}

/** How a craft with these readings feels: every feeling the flows give, by its kind. A flow that fails gives none. */
export async function feelingsOf(k: MoodReader, flows: readonly FlowDoc[], r: CraftReadings, thing?: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const all = await Promise.all(flows.map((f) => k.derive({ flow: f.id, inputs: Object.fromEntries((f.inputs ?? []).map((i) => [i.name, { value: r[i.kind as keyof CraftReadings] }])), start: CRAFT_DRAWN, ...(thing ? { thing } : {}) })));
  for (const d of all) if (d.ok) for (const [kind, v] of Object.entries(d.values)) if (Number.isFinite(v.value)) out[kind] = Math.max(out[kind] ?? 0, v.value);
  return out;
}

/** A face kept for a while: from when, seconds, and which. */
export interface FaceSpell {
  from_s: number;
  face: string | null;
}

/** Faces shorter than `hold_s` are passed over, so none flickers by; the last is always kept. */
export function heldSpells(faces: readonly FaceSpell[], hold_s: number): FaceSpell[] {
  const runs = faces.filter((f, i) => i === 0 || f.face !== faces[i - 1]!.face);
  const out: FaceSpell[] = [];
  runs.forEach((f, i) => {
    const next = runs[i + 1];
    if (i > 0 && next && next.from_s - f.from_s < hold_s) return;
    if (out.at(-1)?.face !== f.face) out.push(f);
  });
  return out;
}

/** What a lander's own instruments say at each moment of a descent, its load worked out from the thrust it has used. */
export function landingReadings(plan: Pick<DescentPlan, "lander" | "gravity_m_s2" | "descent">, telemetry: readonly DescentSample[]): { t_s: number; r: CraftReadings }[] {
  const full = Number((plan.lander["engine"] as { propellant_kg?: number } | undefined)?.propellant_kg ?? 0);
  const o = plan.descent.outcome;
  // The kernel says how much was burnt in all; it went as the thrust did.
  const burnt = telemetry.reduce<number[]>((a, s, i) => (a.push(i ? a[i - 1]! + ((s.thrust + telemetry[i - 1]!.thrust) / 2) * (s.t_s - telemetry[i - 1]!.t_s) : 0), a), []);
  const all = burnt.at(-1) ?? 0;
  const down = /^landed/.test(o.result) || o.result === "hard-landing" || o.result === "crash";
  const damage = { crash: 1, "burned-up": 1, "hard-landing": 0.5 }[o.result] ?? 0;
  const last = telemetry.length - 1;
  return telemetry.map((s, i) => ({
    t_s: s.t_s,
    r: {
      "craft.heating": s.heat_w_cm2 * 1e4,
      "craft.height": Math.max(0, s.altitude_m),
      "craft.falling_speed": -s.vertical_m_s,
      "craft.felt_g": s.decel_g,
      "craft.propellant_left": full > 0 && all > 0 ? Math.max(0, 1 - (o.propellant_used_kg * burnt[i]!) / all / full) : 1,
      "craft.arrived": i === last && down ? 1 : 0,
      "craft.damage": i === last ? damage : 0,
    },
  }));
}

/** How long a face is held at least on the way down, seconds of the flight. */
export const LANDING_HOLD_S = 1.5;

/** A descent's faces from its readings: the flow is asked only where they have stirred, all at once and once for the flight. */
export async function landingSpells(k: MoodReader, faces: FacesHere, readings: readonly { t_s: number; r: CraftReadings }[]): Promise<FaceSpell[]> {
  const flows = moodFlows(k);
  if (!flows.length || !readings.length) return [];
  const asked: { t_s: number; r: CraftReadings }[] = [];
  readings.forEach((x, i) => (i === 0 || i === readings.length - 1 || stirred(asked.at(-1)!.r, x.r)) && asked.push(x));
  const felt = await Promise.all(asked.map((x) => feelingsOf(k, flows, x.r)));
  return heldSpells(asked.map((x, i) => ({ from_s: x.t_s, face: faceFor(felt[i]!, faces) })), LANDING_HOLD_S);
}

/** The face at a second of the flight, and since when. */
export const spellOn = (spells: readonly FaceSpell[], t_s: number): FaceSpell | null => spells.filter((s) => s.from_s <= t_s).at(-1) ?? spells[0] ?? null;
export const spellAt = (spells: readonly FaceSpell[], t_s: number): string | null => spellOn(spells, t_s)?.face ?? null;

/** The flow behind a face, asked for one moment's readings, and the rule its strongest feeling comes from: what the
 * flow editor opens on when somebody presses the face. Null when no flow gives one. */
export function whyFace(k: Pick<MoodReader, "flows" | "flowDoc">, faces: FacesHere, face: string | null, r: CraftReadings): { flow: string; node?: string; ref: { flow: string; inputs: Record<string, { value: number; unit: string }>; start: string } } | null {
  const feeling = faces.ladders.find((l) => l.steps.some(([, f]) => f === face))?.feeling;
  const flows = moodFlows(k);
  const doc = flows.find((f) => f.publishes.some((p) => p.kind === feeling)) ?? flows[0];
  if (!doc) return null;
  const node = doc.publishes.find((p) => p.kind === feeling)?.from.split(".")[0];
  const inputs = Object.fromEntries(doc.inputs.map((i) => [i.name, { value: r[i.kind as keyof CraftReadings], unit: READ_IN[i.kind as keyof CraftReadings] }]));
  return { flow: doc.id, ...(node ? { node } : {}), ref: { flow: doc.id, inputs, start: CRAFT_DRAWN } };
}

/** What a craft in space tells: its height and how fast it nears its world, and whether something holds it. Nothing heats it there, and the campaign keeps no count of its propellant yet, so its tanks read full. */
export function spaceReadings(s: Pick<ShipNow, "near" | "held" | "kind">, radius_m: number): CraftReadings | null {
  if (!s.near) return null;
  const { r_m: r, v_m_s: v } = s.near;
  const d = Math.hypot(...r);
  if (!(d > 0)) return null;
  return {
    "craft.heating": 0,
    "craft.height": Math.max(0, d - radius_m),
    "craft.falling_speed": -(r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) / d,
    "craft.felt_g": 0,
    "craft.propellant_left": 1,
    "craft.arrived": s.held || s.kind === "docked" ? 1 : 0,
    "craft.damage": 0,
  };
}

/** The faces of the craft in view, each asked for again only when its readings have stirred. */
export class CraftMoods {
  #last = new Map<string, { r: CraftReadings; face: string | null }>();
  #under: unknown = null;
  /** `craft`: the ones with a face to wear, by id. A change of physics or faces (`under`) asks for all of them again. */
  async of(k: MoodReader, faces: FacesHere, craft: ReadonlyMap<string, CraftReadings>, under: unknown): Promise<Map<string, string | null>> {
    if (under !== this.#under) this.#last.clear(), (this.#under = under);
    for (const id of this.#last.keys()) if (!craft.has(id)) this.#last.delete(id);
    const asked = [...craft].filter(([id, r]) => !this.#last.has(id) || stirred(this.#last.get(id)!.r, r));
    if (asked.length) {
      const flows = moodFlows(k);
      const felt = await Promise.all(asked.map(([id, r]) => feelingsOf(k, flows, r, id)));
      asked.forEach(([id, r], i) => this.#last.set(id, { r, face: faceFor(felt[i]!, faces) }));
    }
    return new Map([...this.#last].map(([id, x]) => [id, x.face]));
  }
}
