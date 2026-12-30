// Interim scene assembly (until K9 builds scenes in the kernel): apply the
// session's authored values to a scene, then ask the kernel to derive what
// a derivation document names. Which flow serves which object, and which
// facts feed which inputs, is data; swapping the toy flow for the real
// physics pack is an edit to that document, not to code. Nothing here
// computes physics: values come from the kernel, and only unit scaling for
// display happens here.
import type { Json } from "./json.ts";
import type { SceneFact, SceneSubject, SystemScene } from "./scene.ts";
import type { DeriveRef, InputValue, ViewSession } from "./session.ts";
import { PAGE_BUILT } from "./flow-starts.ts";
import type { OwnThing } from "../../contracts/src/generated/OwnThing.ts";
import { numberOf, type SheetRef } from "./sheet.ts";

export interface InputBinding {
  input: string;
  /** "fact": a fact of the subject (or of the system's star, derived ones included); "const": a fixed value; "now": the ruler's time in years, divided by `scale`. */
  from: "fact" | "const" | "now";
  scale?: number | SheetRef;
  subject?: "self" | "star";
  field?: string;
  value?: number;
  /** Kernel unit id the value is in (au, m_sun, m_earth, ...). */
  unit?: string;
}

export interface OutputBinding {
  field: string;
  label: string;
  /** Quantity kind the flow publishes. */
  kind: string;
  /** Shown value = SI value / scale, in `unit` (a number, or a sheet reference such as `{"sheet": "constants/au"}`). */
  scale: number | SheetRef;
  unit: string;
  digits: number;
}

/** CT1: a fact the flow's own condition may read, from what the scene shows of the subject. */
export interface FactBinding {
  /** The kernel's fact name (`body.mass`). */
  fact: string;
  /** The scene's field that shows it; or the document's own `value`, or the scene's date in years over `scale`. */
  field?: string;
  from?: "const" | "now";
  value?: number;
  /** With `value`: a field in powers of ten over it (a star's [Fe/H] over the Sun's metal share). */
  dex?: string;
  /** Kernel unit id the shown value is in, or the SI size of one shown unit. */
  unit?: string;
  scale?: number | SheetRef;
}

export interface DerivationRule {
  applies_to: string;
  flow: string;
  inputs: InputBinding[];
  /** What the scene knows of the subject beside the inputs, for the flow's own condition. One it lacks is left out. */
  facts?: FactBinding[];
  outputs: OutputBinding[];
}

export interface DerivationDoc {
  schema: "sse.derivations/0";
  id: string;
  note?: string;
  /** CT2: the kernel's facts the scene shows of each kind of thing, beside what the rules work out, for the campaign's own chains. */
  facts?: Record<string, FactBinding[]>;
  rules: DerivationRule[];
}

export type Applied = Record<string, { value: Json; display: string; event_id: string }>;

/** Scene with the session's authored values in place (source "authored"). */
export function applyEdits(scene: SystemScene, applied: Applied): SystemScene {
  const subjects = scene.subjects.map((s) => {
    const facts = s.facts.map((f) => {
      const a = applied[`${s.address}#${f.field}`];
      return a && !(f.field === "name" && a.value === null) ? { ...f, value: a.value, display: a.display, source: "authored" as const } : f;
    });
    const name = applied[`${s.address}#name`];
    const a_au = applied[`${s.address}#a_au`];
    return {
      ...s,
      // A name taken away again (Undo of a first naming) leaves what the thing went by.
      label: name && name.value !== null ? String(name.value) : s.label,
      orbit: s.orbit && a_au && typeof a_au.value === "number" ? { ...s.orbit, a_au: a_au.value } : s.orbit,
      facts,
      stamps: Object.keys(applied).some((k) => k.startsWith(`${s.address}#`)) && !s.stamps.includes("authored") ? [...s.stamps, "authored"] : s.stamps,
    };
  });
  return { ...scene, subjects };
}

/** Significant-figure text without exponent for everyday magnitudes. */
export function sig(v: number, digits: number): string {
  if (v === 0 || !Number.isFinite(v)) return String(v);
  const mag = Math.floor(Math.log10(Math.abs(v)));
  const dp = Math.max(0, digits - 1 - mag);
  return dp > 0 ? v.toFixed(dp) : String(Math.round(v / 10 ** (mag - digits + 1)) * 10 ** (mag - digits + 1));
}

/** A binding's own value, times ten to the power of the subject's `dex` field where the scene holds one. */
const constFor = (b: { value?: number; dex?: string }, s: SceneSubject | undefined): number => {
  const d = b.dex ? s?.facts.find((x) => x.field === b.dex)?.value : undefined;
  return typeof d === "number" ? b.value! * 10 ** d : b.value!;
};
/** The scene's date as a binding asks for it: over its `scale`. */
const dateFor = (b: { scale?: number | SheetRef }, scene: SystemScene): number => scene.now_yr / numberOf(b.scale ?? 1);

function bindInputs(rule: DerivationRule, s: SceneSubject, star: SceneSubject | undefined, scene: SystemScene): Record<string, InputValue> | string {
  const out: Record<string, InputValue> = {};
  for (const b of rule.inputs) {
    if (b.from === "now") {
      out[b.input] = { value: dateFor(b, scene), ...(b.unit ? { unit: b.unit } : {}), source: "authored" };
      continue;
    }
    if (b.from === "const") {
      out[b.input] = { value: constFor(b, b.subject === "star" ? star : s), ...(b.unit ? { unit: b.unit } : {}), source: "authored" };
      continue;
    }
    const subj = b.subject === "star" ? star : s;
    const f = subj?.facts.find((x) => x.field === b.field);
    if (!f || typeof f.value !== "number") return `${s.label} has no number for ${b.field}`;
    out[b.input] = { value: f.value, ...(b.unit ? { unit: b.unit } : {}), source: f.source === "authored" ? "authored" : f.source === "derived" ? "derived" : "resolved" };
  }
  return out;
}

/**
 * CT2: a scene's stars and worlds with what it knows of them as the kernel's facts, SI: how the campaign's own chains
 * read a system the kernel holds no record of (the sample system).
 */
export function thingsOf(scene: SystemScene, doc: DerivationDoc): OwnThing[] {
  const star = scene.subjects.find((s) => s.kind === "star" && !s.orbit);
  return scene.subjects.flatMap((s) => {
    const known = doc.facts?.[s.kind];
    if (!known) return [];
    const worked = doc.rules.filter((r) => r.applies_to === s.kind).flatMap((r) => r.outputs.map((o) => ({ fact: o.kind, field: o.field, scale: o.scale })));
    const parent = s.parent ?? (s === star ? undefined : star?.address);
    return [{ thing: s.address, kind: s.kind, ...(parent ? { parent } : {}), facts: bindFacts([...known, ...worked], s, scene) }];
  });
}

/** The facts the scene has a number for. */
function bindFacts(of: readonly FactBinding[], s: SceneSubject, scene: SystemScene): NonNullable<DeriveRef["facts"]> {
  const out: NonNullable<DeriveRef["facts"]> = {};
  for (const b of of) {
    const v = b.from === "const" ? constFor(b, s) : b.from === "now" ? dateFor(b, scene) : s.facts.find((x) => x.field === b.field)?.value;
    if (typeof v === "number") out[b.fact] = { value: b.from ? v : v * numberOf(b.scale ?? 1), ...(b.unit ? { unit: b.unit } : {}) };
  }
  return out;
}

/** Ask the kernel for every derived fact the document names; returns a new scene. */
export async function deriveScene(session: Pick<ViewSession, "derive" | "stack">, scene: SystemScene, doc: DerivationDoc): Promise<SystemScene> {
  // The star is derived first so its derived facts (luminosity now) can feed its planets.
  const basePacks = new Set(session.stack().base.map((p) => p.id));
  const order = [...scene.subjects].sort((a, b) => Number(b.kind === "star" && !b.orbit) - Number(a.kind === "star" && !a.orbit));
  let star: SceneSubject | undefined;
  const done = new Map<string, SceneSubject>();
  for (const s of order) {
    let cur = s;
    for (const rule of doc.rules.filter((r) => r.applies_to === s.kind)) {
      const inputs = bindInputs(rule, cur, star, scene);
      if (typeof inputs === "string") continue;
      const r = await session.derive({ flow: rule.flow, inputs, start: PAGE_BUILT, thing: cur.address, facts: bindFacts(rule.facts ?? [], cur, scene) });
      if (!r.ok) continue;
      const facts = [...cur.facts];
      for (const o of rule.outputs) {
        const d = r.values[o.kind];
        if (!d) continue;
        const v = d.value / numberOf(o.scale);
        const text = sig(v, o.digits);
        const fact: SceneFact = {
          field: o.field,
          label: o.label,
          value: Number(text),
          unit: o.unit,
          display: o.unit ? `${text} ${o.unit}` : text,
          editable: false,
          source: "derived",
          why: { flow: rule.flow, inputs, kind: o.kind },
          validity: d.validity,
          fictional: d.fictional,
          publisher: d.publisher,
          changed: !basePacks.has(d.publisher.split("/")[0]!),
          scale: numberOf(o.scale),
          digits: o.digits,
        };
        const i = facts.findIndex((f) => f.field === o.field);
        if (i >= 0) facts[i] = fact;
        else facts.push(fact);
      }
      cur = { ...cur, facts };
    }
    if (cur.facts.some((f) => f.changed) && !cur.stamps.includes("changed-physics")) cur = { ...cur, stamps: [...cur.stamps, "changed-physics"] };
    if (cur.facts.some((f) => f.fictional) && !cur.stamps.includes("fictional")) cur = { ...cur, stamps: [...cur.stamps, "fictional"] };
    done.set(cur.address, cur);
    if (cur.kind === "star" && !cur.orbit) star = cur;
  }
  return { ...scene, subjects: scene.subjects.map((s) => done.get(s.address)!) };
}
