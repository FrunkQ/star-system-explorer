// MG1: a megastructure put, changed and spoken of. It is a construct whose design is `{form: {type, settings}}`, made
// under what it stands by; it has no flight log, because where it hangs is worked out from what it is.
import { constant, editedAt, ofFilm, readFigure, say, sayNumber, yearsToSeconds, PLACED_IS_KNOWN, PRESENCE, type BuiltForm, type BuiltGround, type FigureKind, type FormAsk, type FormDock, type FormHere, type FormKind, type Json, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";
import { plainJson } from "./put-base.ts";

type Put = { ok: true; address: string } | { ok: false; message: string };
type Ws = Pick<Workspace, "noteApplied" | "branch"> & Parameters<typeof editedAt>[0];

/** Put one there, the game master's alone until shown, like anything placed; one Undo takes it back. */
export async function putForm(session: ViewSession, ws: Ws, at: string, name: string, form: FormAsk): Promise<Put> {
  if (ws.branch) return { ok: false, message: "a what-if takes value edits only: keep it or throw it away first" };
  if (!session.createFrom) return { ok: false, message: "megastructures are made on the game master's machine" };
  const c = await session.createFrom({ design: { id: "form", kind: "construct", label: name, made: plainJson({ form }) as Json }, under: at, name, ...(PLACED_IS_KNOWN ? {} : { known: "gm_only" }), at_s: yearsToSeconds(editedAt(ws)) });
  if (!c.ok) return c;
  ws.noteApplied({ address: c.result.address, field: PRESENCE, before: { value: null, display: "not here" }, after: { value: [c.result.address] as unknown as Json, display: name }, event_id: c.result.event_id } as Parameters<Ws["noteApplied"]>[0]);
  return { ok: true, address: c.result.address };
}

/** Change one that stands: whatever else its record holds (how it is dressed) stays. */
export async function changeForm(session: ViewSession, ws: Ws, f: Pick<FormHere, "address" | "label">, form: FormAsk): Promise<Put> {
  const system = f.address.split("/").slice(0, 2).join("/");
  const r = await session.resolvedSystem(system);
  const design = r.ok ? ((r.result.facts as Record<string, Record<string, Json>>)[f.address]?.["construct.design"] as { form?: Record<string, Json> } | undefined) : undefined;
  if (!design?.form) return { ok: false, message: r.ok ? `${f.label} has no form to change` : r.message };
  const before = plainJson(design) as Json;
  const { runs: _, dress: __, ...kept } = design.form;
  const value = plainJson({ ...design, form: { ...kept, ...form } }) as Json;
  const w = await session.send({ kind: "set_value", address: f.address, field: "construct.design", value, at_yr: editedAt(ws) });
  if (w.status !== "applied") return { ok: false, message: w.status === "refused" ? w.reason : w.status === "error" ? w.message : "it waits for the game master's screen" };
  ws.noteApplied({ address: f.address, field: "construct.design", before: { value: before, display: "as it was" }, after: { value, display: "changed" }, event_id: w.event_id } as Parameters<Ws["noteApplied"]>[0]);
  return { ok: true, address: f.address };
}

type Setting = FormKind["settings"][number];

/** Settings in units the figures already say. */
const KIND: Record<string, FigureKind> = { m: "length", kg: "mass", "m/s": "speed" };
/** How a setting in these is shown: what one of ours is in theirs, and theirs. */
const SHOWN: Record<string, { one: number; words: string }> = { "kg/s": { one: 1e-3, words: "tonnes a second" }, "kg/m2": { one: 1e-3, words: "tonnes a square metre" }, "W/m2": { one: 1, words: "W/m²" } };

/** A setting as every screen says a figure. */
export function saySetting(s: Setting, v: number): string {
  const unit = s.unit ?? "1";
  if (KIND[unit]) return say(v, KIND[unit]).text;
  if (SHOWN[unit]) return `${sayNumber(v * SHOWN[unit].one, 3)} ${SHOWN[unit].words}`;
  if (unit === "deg") return `${sayNumber(v, 3)}°`;
  if (unit === "g") return `${sayNumber(v, 3)} g`;
  return s.whole ? sayNumber(v, 3) : s.max <= 1 ? `${sayNumber(v * 100, 3)}%` : `${sayNumber(v, 3)} times`;
}
/** One typed back: anything the figures read, past the slider's ends too. */
export function readSetting(s: Setting, text: string): number | null {
  const unit = s.unit ?? "1";
  if (KIND[unit]) {
    const r = readFigure(text, KIND[unit], { unit: unit === "m" ? "km" : unit });
    return r.ok ? r.si : null;
  }
  const n = readNumber(text);
  if (n === null) return null;
  if (SHOWN[unit]) return n / SHOWN[unit].one;
  return s.max <= 1 && text.includes("%") ? n / 100 : s.whole ? Math.round(n) : n;
}
/** A number as this app writes one ("5.97 × 10²⁴", "1,000", "−3") or as it is typed ("6e24"). */
function readNumber(text: string): number | null {
  const m = /^\s*(-?[\d.]+(?:e[+-]?\d+)?)(?: ?[×x*] ?10\^?(-?\d+))?/i.exec(text.normalize("NFKC").replaceAll("−", "-").replace(/[,\u2009\u202f ](?=\d{3}(?!\d))/g, ""));
  const n = m ? Number(m[1]) * 10 ** Number(m[2] ?? 0) : NaN;
  return Number.isFinite(n) ? n : null;
}
/** Where a figure sits on its slider, 0 to 1, and back. */
export const onSlider = (s: Setting, v: number): number => Math.min(1, Math.max(0, s.log ? Math.log(v / s.min) / Math.log(s.max / s.min) : (v - s.min) / (s.max - s.min)));
export const offSlider = (s: Setting, x: number): number => {
  const v = s.log ? s.min * (s.max / s.min) ** x : s.min + (s.max - s.min) * x;
  return s.whole ? Math.round(v) : v;
};

/** What it is and does, in a line each: the figures a GM asks about first. What it does to each world is `sayReach`. */
export function sayForm(b: BuiltForm): { name: string; words: string }[] {
  const f = b.figures;
  const out: { name: string; words: string }[] = [];
  const put = (name: string, k: string, words: (v: number) => string) => typeof f[k] === "number" && Number.isFinite(f[k]) && out.push({ name, words: words(f[k]!) });
  const sheets = ofFilm(b.parts);
  put("Hangs still at", "balance_height_m", (v) => `${say(v, "length").text} up`);
  put("Length", "length_m", (v) => say(v, "length").text);
  put("Let go above", "throws_clear_m", (v) => `${say(v, "length").text} up, a load leaves for good`);
  put("Turns once in", "turn_s", (v) => say(v, "time").text);
  put("Its rim goes at", "rim_speed_m_s", (v) => say(v, "speed").text);
  put("Day and night", "day_s", (v) => say(v, "time").text);
  put("Light on its floor", "mean_w_m2", (v) => `${sayNumber(v, 3)} W/m² over the day, ${sayNumber(f["noon_w_m2"] ?? v, 3)} at noon`);
  put("Power", "power_w", (v) => say(v, "power").text);
  put("Runs at", "runs_at_k", (v) => say(v, "temperature").text);
  put("Weight on it", "gravity_m_s2", (v) => say(v, "gravity").text);
  put("To leave it takes", "escape_m_s", (v) => say(v, "speed").text);
  put("Room to live", "floor_m2", (v) => `${sayNumber(v / (4 * Math.PI * constant("R_earth_mean") ** 2), 3)} times the Earth's whole surface`);
  if (b.takes > 0) out.push({ name: "Keeps off", words: `${sayNumber(b.takes * 100, 3)}% of the star's light` });
  if (b.adds > 0) out.push({ name: "Sends", words: `${sayNumber(b.adds * 100, 3)}% more light than the star gives` });
  put(sheets ? "Film weighs" : "Weighs", "mass_kg", (v) => say(v, "mass").text);
  if (b.strength) {
    const n = b.strength.needs;
    out.push({ name: "Material", words: n ? `needs ${n.what}` : "stronger than anything made or foreseen: fiction holds it up" });
  }
  return out;
}

/** What it does to each world it reaches: how warm with it, and by how much that is a change. */
export function sayReach(b: BuiltForm): { address: string; name: string; words: string }[] {
  const t = (k: number) => say(k, "temperature").text;
  return (b.worlds ?? []).map((w) => {
    const by = [w.takes > 0 ? `loses ${sayNumber(w.takes * 100, 3)}% of its light` : "", w.adds > 0 ? `gains ${sayNumber(w.adds * 100, 3)}% more light` : "", w.glows > 0 ? `is warmed by its heat, ${sayNumber(w.glows * 100, 3)}% of the star's light` : ""].filter(Boolean).join(" and ");
    return { address: w.address, name: w.label, words: Math.abs(w.with_k - w.without_k) < 0.05 ? `stays at ${t(w.with_k)}: it ${by}` : `${t(w.without_k)} to ${t(w.with_k)}: it ${by}` };
  });
}

/** How big a port's door is, which is what fits in it. */
export const sayDoor = (door_m: readonly [number, number] | undefined): string => (door_m ? `takes a ship up to ${sayNumber(door_m[0], 2)} m wide and ${sayNumber(door_m[1], 2)} m high` : "");

const THEN: Record<FormDock["then"], (d: FormDock, up: (r: number) => string) => string> = {
  ground: () => "on the ground",
  falls: () => "let go, a ship falls to the ground",
  lower: (d, up) => `let go, a ship swings down to ${up(d.low_m)}`,
  stays: () => "let go, a ship stays beside it",
  higher: (d, up) => `let go, a ship swings out to ${up(d.high_m ?? d.at_m)}`,
  leaves: () => "let go, a ship leaves for good",
};
/** A dock in words: how high, how fast, what one weighs there, and what letting go does. */
export function sayDock(d: FormDock, ground_m: number): { name: string; words: string } {
  const up = (r: number) => `${say(Math.max(0, r - ground_m), "length").text} up`;
  const g = Math.abs(d.felt_m_s2) / constant("g0");
  const weight = g < 0.0005 ? "weightless" : `${sayNumber(g, 2)} g${d.felt_m_s2 < 0 ? " outward" : ""}`;
  return { name: d.name, words: [d.then === "ground" ? "" : up(d.at_m), d.along_m_s > 0 ? say(d.along_m_s, "speed").text : "", weight, sayDoor(d.door_m), THEN[d.then](d, up)].filter(Boolean).join(", ") };
}

const pct = (x: number) => (x > 0 && x < 0.005 ? "under 1%" : `${sayNumber(x * 100, 2)}%`);
/** So many people, in words: past a million million the noughts say nothing. */
export function sayPeople(n: number): string {
  for (const [one, words] of [[1e18, "billion billion"], [1e15, "million billion"], [1e12, "thousand billion"], [1e9, "billion"], [1e6, "million"]] as const) if (n >= one) return `${sayNumber(n / one, 2)} ${words}`;
  return sayNumber(n, 2);
}
/** The ground on one in a line each (MG16). */
export function sayGround(g: BuiltGround): { name: string; words: string }[] {
  const t = (k: number) => say(k, "temperature").text;
  const [mid, edge] = [g.belts[0]!, g.belts[g.belts.length - 1]!];
  const warm = t(mid.t_k) === t(edge.t_k) ? t(mid.t_k) : `${t(mid.t_k)} along its middle, ${t(edge.t_k)} at its ${g.lie === "ball" ? "poles" : "edges"}`;
  return [
    ...(g.lie === "strip" ? [{ name: "Ground to live on", words: `a strip ${say(g.wide_m, "length").text} wide, up each side to where the air is half as thick` }] : []),
    { name: "How warm", words: warm },
    ...(g.people >= 1 ? [{ name: "Feeds", words: `${sayPeople(g.people)} people from its farms` }] : []),
    { name: "Its air and seas", words: `${say(g.air_kg, "mass").text} of air, ${say(g.sea_kg, "mass").text} of water` },
    ...(g.plants && g.people >= 1 ? [{ name: "Plants", words: g.plants.word }] : []),
    ...(g.outside > 0 ? [{ name: "Outside", words: `industry on its far face, as big as ${pct(g.outside)} of its ground` }] : []),
  ];
}
/** What is on it, most first. */
export const sayKinds = (g: BuiltGround): string => `${g.kinds.map((k) => `${k.label} ${pct(k.share)}`).join(", ")}.`.replace(/^./, (c) => c.toUpperCase());
