// The start sheet's opening line (top-level design 16). It changes by itself:
// the first three visits show the three expected lines in order, then a
// weighted pick that never repeats the last line and prefers lines about
// things this person has not opened yet. A line whose `needs` are not all
// built is held back, so every line is true of the build in front of the
// user. The lines are data (shell document start.lines.json); the choice is
// here so it can be tested without a browser.

/** What Show me does: a screen at system scale, a world screen, a desk, a dialog (`orac` writes a request into Orac, for "ask Orac to create it"), a door of the sheet, a control, or a link. */
export type StartOpens = { screen: string } | { world: string } | { desk: "explore" | "build" | "run" } | { dialog: string; orac?: string } | { door: string; then?: "ahead"; starter?: string } | { control: string } | { link: string } | { walk: string };

export interface StartLine {
  id: string;
  headline: string;
  sentence: string;
  opens: StartOpens;
  weight: "first" | "common" | "medium" | "seldom";
  /** Features the line names that must be built before it is shown. */
  needs?: string[];
  audience: string;
}

export interface StartLinesDoc {
  schema: "sse.start-lines/0";
  note?: string;
  lines: StartLine[];
}

/** A key for what a line opens, so "opened already" can be remembered per thing, not per line. */
export function opensKey(o: StartOpens): string {
  if ("door" in o && o.starter) return `starter:${o.starter}`;
  const [k, v] = Object.entries(o)[0]!;
  return `${k}:${v}`;
}

/** Lines whose needs are all built. */
export function shownLines(lines: readonly StartLine[], built: ReadonlySet<string>): StartLine[] {
  return lines.filter((l) => (l.needs ?? []).every((n) => built.has(n)));
}

const WEIGHT = { first: 3, common: 3, medium: 2, seldom: 1 } as const;

/**
 * The next line. `visits` counts earlier openings of the sheet; `last` is the
 * line shown just before (never repeated while another can be shown);
 * `opened` lists what this person has opened (keys from `opensKey`), whose
 * lines are picked half as often; `rand` is a number in [0, 1).
 */
export function pickLine(lines: readonly StartLine[], built: ReadonlySet<string>, s: { visits: number; last?: string | null; opened?: readonly string[] }, rand: number): StartLine | null {
  const shown = shownLines(lines, built);
  if (!shown.length) return null;
  const first = shown.filter((l) => l.weight === "first");
  if (s.visits < first.length) {
    const l = first[s.visits]!;
    if (l.id !== s.last) return l;
  }
  const pool = shown.length > 1 ? shown.filter((l) => l.id !== s.last) : shown;
  const opened = new Set(s.opened ?? []);
  const w = pool.map((l) => WEIGHT[l.weight] * (opened.has(opensKey(l.opens)) ? 1 : 2));
  const total = w.reduce((a, b) => a + b, 0);
  let x = Math.min(Math.max(rand, 0), 0.999999) * total;
  for (let i = 0; i < pool.length; i++) {
    x -= w[i]!;
    if (x < 0) return pool[i]!;
  }
  return pool[pool.length - 1]!;
}

/** Check a lines document: ids unique, every field present, weights known. Returns problems in words. */
export function checkStartLines(doc: StartLinesDoc): string[] {
  const out: string[] = [];
  if (doc.schema !== "sse.start-lines/0") out.push("schema must be sse.start-lines/0");
  const ids = new Set<string>();
  for (const l of doc.lines ?? []) {
    if (ids.has(l.id)) out.push(`${l.id}: id used twice`);
    ids.add(l.id);
    if (!l.headline || !l.sentence) out.push(`${l.id}: needs a headline and a sentence`);
    if (l.headline.split(/\s+/).length > 12) out.push(`${l.id}: headline longer than twelve words`);
    if (!(l.weight in WEIGHT)) out.push(`${l.id}: unknown weight ${l.weight}`);
    // One thing opened; a door may add what to do once it is open ("then": "ahead" opens Look ahead on it).
    const keys = l.opens ? Object.keys(l.opens).filter((k) => !("door" in l.opens && (k === "then" || k === "starter"))) : [];
    if (keys.length !== 1) out.push(`${l.id}: opens must name one thing`);
  }
  return out;
}

/** One step of what a start line does: a screen command (screen-commands.ts) and its arguments. */
export interface StartStep {
  command: string;
  args: Readonly<Record<string, unknown>>;
}

/**
 * What a start line (or a walk's opening) does, as screen commands run in order through the shell's one door (DR3a).
 * `onWorkshop` says whether a screen belongs to the Workshop's rail; `world` is the world a world screen opens on
 * (the selected one, else the first planet). "Carry on" and a walk are the shell's own (they wait for the campaign
 * and for the door), so they give no steps here; a line naming nothing this build does gives none either.
 */
export function startSteps(a: StartOpens, o: { onWorkshop: (screen: string) => boolean; world?: string }): StartStep[] {
  const step = (command: string, args: Record<string, unknown> = {}): StartStep => ({ command, args });
  if ("door" in a) {
    if (a.door === "sol") return [step("sol", a.then ? { then: a.then } : {})];
    if (a.door === "starter" && a.starter) return [step("starter", { id: a.starter })];
    if (a.door === "grow") return [step("make", { tab: "generate" })];
    if (a.door === "bring") return [step("campaign")];
    return [];
  }
  if ("desk" in a) return [step("desk", { desk: a.desk })];
  if ("screen" in a) return [step(o.onWorkshop(a.screen) ? "workshop" : "system"), step("screen", { screen: a.screen })];
  if ("world" in a) return [step("world", o.world ? { address: o.world } : {}), step("screen", { screen: a.world })];
  if ("dialog" in a) {
    if (a.dialog === "ask") return [step("agents", a.orac ? { orac: a.orac } : {})];
    if (a.dialog === "grow") return [step("make", { tab: "generate" })];
    if (a.dialog === "bring") return [step("campaign")];
    if (a.dialog === "share") return [step("share")];
    return [];
  }
  if ("control" in a) return [step(a.control === "light" ? "view_more" : "sound")];
  if ("link" in a) return [step("link", { url: a.link })];
  return [];
}
