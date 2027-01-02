// How a landing is filmed (TV23, "the director"): a way down's readings go into the flow that starts when a landing is cut
// into a film (`craft.filmed`, packs/base-film), and out comes how much each camera has to show at that moment. The rules
// are the flow's, so a person can open them, change them and add their own; the cutting is the renderer's
// (film-director.ts). Presentation only, like a craft's face (craft-mood.ts): never recorded, read by no sum.
import type { MoodReader } from "./craft-mood.ts";
import { CRAFT_FILMED } from "./flow-starts.ts";
import type { FlowDoc } from "./physics.ts";

/** What the picture can tell a rule of one moment of a way down, each with the unit it is given in, as the kernel names it. */
export const SHOT_READ_IN = {
  "craft.heating": "w_m2",
  "craft.height": "m",
  "craft.falling_speed": "m_s",
  "craft.felt_g": "one",
  /** Shares of this way down's own greatest. */
  "craft.of_hottest": "one",
  "craft.past_hottest": "one",
  "craft.of_hardest_push": "one",
  /** Heights over the cloud's top and bottom; `NO_CLOUD_M` with none. */
  "craft.over_cloud": "m",
  "craft.over_cloud_base": "m",
  "craft.of_glow": "one",
  "craft.thrust": "one",
  "craft.burning_for": "s",
  "craft.to_touchdown": "s",
  "craft.sizes_away": "one",
  "craft.reaching": "one",
  "craft.crewed": "one",
} as const;
export type ShotReading = keyof typeof SHOT_READ_IN;
export type ShotReadings = Record<ShotReading, number>;
/** What the heights over a cloud read with no cloud there: as far under one as makes no difference. */
export const NO_CLOUD_M = -1e6;

/** One camera the rules are about: the quantity that says how much it has to show, and how long it bears the screen, seconds of watching. */
export interface ShotCamera {
  shows: string;
  camera: string;
  /** Which film it is a camera of: a landing's (absent), or that of a stage that flies home to the arms it left. */
  film?: "home";
  screen?: boolean;
  /** Its places to stand that may be used; absent: its first. */
  angles?: number[];
  least_s: number;
  tires_s: number;
  most_s: number;
}
/** The cameras and the words for what is happening, as the packs in force give them (`provides.other.film`, `sse.film/1`). */
export interface ShotRules {
  cameras: ShotCamera[];
  moments: Record<string, string>;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const long = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0;

/** The rules' cameras in force, a later pack's winning by what each shows; null when no pack brings any. */
export function shotRulesHere(packs: readonly unknown[]): ShotRules | null {
  const cameras = new Map<string, ShotCamera>();
  const moments: Record<string, string> = {};
  for (const p of packs) {
    const f = (p as { provides?: { other?: { film?: unknown } } } | null)?.provides?.other?.film;
    if (!isObj(f) || f.format !== "sse.film/1") continue;
    if (Array.isArray(f.cameras)) for (const c of f.cameras as unknown[]) if (isObj(c) && typeof c.shows === "string" && typeof c.camera === "string" && long(c.least_s) && long(c.tires_s) && long(c.most_s) && (c.most_s as number) >= (c.least_s as number)) cameras.set(`${c.film ?? ""} ${c.shows}`, c as unknown as ShotCamera);
    if (isObj(f.moments)) for (const [k, v] of Object.entries(f.moments)) if (typeof v === "string") moments[k] = v;
  }
  return cameras.size ? { cameras: [...cameras.values()], moments } : null;
}

/** The flows in force that say what each camera has to show: those that start when a landing is filmed and read nothing it cannot tell. */
export function shotFlows(k: Pick<MoodReader, "flows" | "flowDoc">): FlowDoc[] {
  return k.flows().flatMap((id) => {
    const d = k.flowDoc(id)?.doc;
    return d?.starts?.some((s) => (typeof s === "string" ? s : s.at) === CRAFT_FILMED) && d.inputs?.every((i) => i.kind in SHOT_READ_IN) ? [d] : [];
  });
}

/** What the flows make of each moment: every quantity they give, by its kind, the greatest where two give one. Null where one fails: half the rules would cut another film. */
export async function shotsSay(k: MoodReader, flows: readonly FlowDoc[], moments: readonly ShotReadings[]): Promise<Record<string, number>[] | null> {
  const asked = await Promise.all(moments.map((r) => Promise.all(flows.map((f) => k.derive({ flow: f.id, inputs: Object.fromEntries(f.inputs.map((i) => [i.name, { value: r[i.kind as ShotReading] }])), start: CRAFT_FILMED })))));
  const out: Record<string, number>[] = [];
  for (const one of asked) {
    const says: Record<string, number> = {};
    for (const d of one) {
      if (!d.ok) return null;
      for (const [kind, v] of Object.entries(d.values)) if (Number.isFinite(v.value)) says[kind] = Math.max(says[kind] ?? 0, v.value);
    }
    out.push(says);
  }
  return out;
}

/** Of what is happening, what gives a camera most to show: the moment wired into that camera's rule that counts for most there. Null where none does. */
export function mostOf(flows: readonly FlowDoc[], shows: string, says: Readonly<Record<string, number>>): string | null {
  const doc = flows.find((f) => f.publishes.some((p) => p.kind === shows));
  const node = doc?.publishes.find((p) => p.kind === shows)?.from.split(".")[0];
  const params = doc?.nodes.find((n) => n.id === node)?.params as Record<string, unknown> | undefined;
  let best: { kind: string; counts: number } | null = null;
  for (const w of doc?.wires ?? []) {
    const [to, port] = w.to.split(".");
    const kind = to === node ? doc!.publishes.find((p) => p.from === w.from)?.kind : undefined;
    if (!kind) continue;
    const by = params?.[`${port}_counts`];
    const counts = (says[kind] ?? 0) * (typeof by === "number" ? by : 1);
    if (counts > (best?.counts ?? 0)) best = { kind, counts };
  }
  return best?.kind ?? null;
}

/** The rule behind a shot, with that moment's readings: what the flow editor opens on. The camera's own rule, or what is happening where the shot names it. */
export function whyShot(k: Pick<MoodReader, "flows" | "flowDoc">, shows: string, r: ShotReadings): { flow: string; node?: string; ref: { flow: string; inputs: Record<string, { value: number; unit: string }>; start: string } } | null {
  const flows = shotFlows(k);
  const doc = flows.find((f) => f.publishes.some((p) => p.kind === shows)) ?? flows[0];
  if (!doc) return null;
  const node = doc.publishes.find((p) => p.kind === shows)?.from.split(".")[0];
  return { flow: doc.id, ...(node ? { node } : {}), ref: { flow: doc.id, inputs: Object.fromEntries(doc.inputs.map((i) => [i.name, { value: r[i.kind as ShotReading], unit: SHOT_READ_IN[i.kind as ShotReading] }])), start: CRAFT_FILMED } };
}
