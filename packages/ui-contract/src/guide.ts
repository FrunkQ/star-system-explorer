// Guided walks (top-level design 3.2 and 10; GW1): a walk is an ordered list of steps on the real app. Each step has a
// caption of one or two sentences beside the control it is about, an inked pointer that shows the gesture once, then
// "Your turn", and a condition that says the person has done it. Walks are data documents (`sse.guide/1`), so packs
// can ship them, Orac can write one and Tars can offer one. A step may also carry a place mark (a bookmark), which is
// what makes a walk a tour of saved places. Plain data, never read by physics.
//
// Honest by construction: a walk or a step that `needs` a feature not built is held back or left out (as start lines
// are), so a walk never promises what the app does not do.
import type { ViewRecord } from "./bookmark.ts";
import type { StartOpens } from "./start.ts";

export const GUIDE_SCHEMA = "sse.guide/1";

/** How a step finds its control on the page: by role and accessible name (preferred, readable), or by a CSS selector. */
export interface GuideTarget {
  /** button (the default), tab, link, radio, option, menuitem, select, input, region, or any. */
  role?: string;
  /** The control's words (its aria-label, else its text), matched without case: the same words, or the first words
   * of them ("Route" matches "Route · courses"). A name starting with "/" is a regular expression. */
  name?: string;
  /** A CSS selector, used instead of the role. */
  css?: string;
  /** Look only inside the first element matching this CSS selector (the Desk switch, the rail, a dialog). */
  within?: string;
}

/** When a step counts as done. Every condition given must hold. */
export interface GuideDone {
  /** The step's own target was pressed. */
  pressed?: true;
  /** The instrument in front (a screen document id: "route", "body", "explore", ...). */
  screen?: string;
  /** The desk: explore, build or run. */
  desk?: string;
  /** The place line's scale: system, world, galaxy, ... */
  scale?: string;
  /** Something is selected (true) or nothing is (false). */
  selected?: boolean;
  /** A what-if branch is open (true) or none is (false). */
  branch?: boolean;
  /** An element matching this CSS selector is on the page (a dialog that opened, a panel that filled). */
  shows?: string;
  /** The campaign's now, or the ruler's date, moved since the step began. */
  moved?: true;
}

export type GuideGesture = "press" | "menu" | "drag" | "none";

export interface GuideStep {
  id: string;
  /** One or two sentences, in Tars's plain voice, beside the thing it is about. */
  caption: string;
  /** The control the caption points at. Absent: the caption sits at the foot of the stage. */
  target?: GuideTarget;
  /** What the inked pointer shows once: a press, a menu press (right-click, or press and hold on a touch screen), a
   * drag (by `drag`, in CSS pixels), or nothing. Default press with a target, none without. */
  gesture?: GuideGesture;
  drag?: [number, number];
  /** What the person is asked to do after the demonstration ("Your turn: drag the scrubber to the right"). */
  turn?: string;
  /** When the step is done. Absent: the person presses Next. */
  done?: GuideDone;
  /** A place the step opens first (a tour of place marks): a record of where and how, as `go` takes it. */
  place?: ViewRecord;
  /** Features the step needs; the step is left out until they are built. */
  needs?: string[];
  /** Only on a phone-sized screen, or only on a wider one (GW6): a control the phone keeps in More gets its own
   * step there, and a step for a control a phone does not have is left out on one. Absent: every size. */
  size?: "phone" | "wide";
}

export interface GuideDoc {
  schema: typeof GUIDE_SCHEMA;
  id: string;
  title: string;
  /** One line for lists ("Walk me through it"). */
  summary?: string;
  /** Where the walk begins, as a start sheet action. Absent: wherever the person is. */
  opens?: StartOpens;
  /** Features the walk needs; it is held back until they are built. */
  needs?: string[];
  steps: GuideStep[];
  /** The last line, said when every step is done: what to try next, or a dare. */
  end?: string;
}

const ROLES = new Set(["button", "tab", "link", "radio", "option", "menuitem", "select", "input", "region", "any"]);
const GESTURES = new Set(["press", "menu", "drag", "none"]);
const DONE_KEYS = new Set(["pressed", "screen", "desk", "scale", "selected", "branch", "shows", "moved"]);
const DESKS = new Set(["explore", "build", "run"]);

/** What is wrong with a walk document, in words; empty when it is well formed. */
export function checkGuide(doc: unknown): string[] {
  const out: string[] = [];
  const d = doc as Partial<GuideDoc> | null;
  if (!d || typeof d !== "object") return ["not a walk document"];
  if (d.schema !== GUIDE_SCHEMA) out.push(`schema must be ${GUIDE_SCHEMA}`);
  if (typeof d.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(d.id)) out.push("id must be lower case words joined by hyphens");
  if (typeof d.title !== "string" || !d.title.trim()) out.push("a walk needs a title");
  if (!Array.isArray(d.steps) || !d.steps.length) return [...out, "a walk needs at least one step"];
  const ids = new Set<string>();
  d.steps.forEach((s, i) => {
    const at = `step ${i + 1}${s && typeof s.id === "string" ? ` (${s.id})` : ""}`;
    if (!s || typeof s !== "object") return void out.push(`${at}: not a step`);
    if (typeof s.id !== "string" || !s.id) out.push(`${at}: needs an id`);
    else if (ids.has(s.id)) out.push(`${at}: id used twice`);
    else ids.add(s.id);
    if (typeof s.caption !== "string" || !s.caption.trim()) out.push(`${at}: needs a caption`);
    else if (sentences(s.caption) > 2) out.push(`${at}: a caption is one or two sentences`);
    if (s.target) {
      const t = s.target;
      if (!t.css && !t.name) out.push(`${at}: a target needs a name or a css selector`);
      if (t.role && !ROLES.has(t.role)) out.push(`${at}: unknown role ${t.role}`);
      if (t.name?.startsWith("/")) {
        try {
          new RegExp(t.name.slice(1).replace(/\/[a-z]*$/, ""));
        } catch {
          out.push(`${at}: the name's regular expression does not read`);
        }
      }
    }
    if (s.size !== undefined && s.size !== "phone" && s.size !== "wide") out.push(`${at}: size is phone or wide`);
    if (s.gesture && !GESTURES.has(s.gesture)) out.push(`${at}: unknown gesture ${s.gesture}`);
    if (s.gesture && s.gesture !== "none" && !s.target) out.push(`${at}: a gesture needs a target to show it on`);
    if (s.gesture === "drag" && !(Array.isArray(s.drag) && s.drag.length === 2 && s.drag.every(Number.isFinite))) out.push(`${at}: a drag needs [dx, dy]`);
    if (s.done) {
      for (const k of Object.keys(s.done)) if (!DONE_KEYS.has(k)) out.push(`${at}: unknown done condition ${k}`);
      if (s.done.pressed && !s.target) out.push(`${at}: "pressed" needs a target`);
      if (s.done.desk && !DESKS.has(s.done.desk)) out.push(`${at}: unknown desk ${s.done.desk}`);
    }
  });
  return out;
}

const sentences = (s: string) => s.split(/(?<=[.!?])\s+(?=[A-Z"“(])/).filter((x) => x.trim()).length;

/** Is the walk shown at all: every feature it needs is built, and at least one step is left. */
export function guideShown(doc: GuideDoc, built: ReadonlySet<string>): boolean {
  return (doc.needs ?? []).every((n) => built.has(n)) && guideSteps(doc, built).length > 0;
}

/** The steps that are left in: those whose needs are all built, and that are for this size of screen (`phone`
 * true on a phone-sized one; left out, every size counts). */
export function guideSteps(doc: GuideDoc, built: ReadonlySet<string>, phone?: boolean): GuideStep[] {
  return doc.steps.filter((s) => (s.needs ?? []).every((n) => built.has(n)) && (phone === undefined || !s.size || (s.size === "phone") === phone));
}

/** Where a phone-sized screen begins, in CSS pixels: narrower than this is a phone (the walk's sheet, `size` steps). */
export const GUIDE_PHONE_W = 640;

/** What the app looks like to a walk, read by the shell on every change. */
export interface GuideSeen {
  screen: string;
  desk: string;
  scale: string;
  selected: string | null;
  branch: boolean;
  /** The campaign's now and the ruler's date, as a mark that changes when either moves (the shell passes both in
   * whole seconds), so `moved` can tell a change. */
  time: string;
}

/** Has the step been done: every condition holds. `pressed` says the target was pressed since the step began;
 * `shows` answers a CSS selector; `start` is what was seen when the step began. A step with no conditions is never
 * done by itself (Next moves on). */
export function stepDone(step: GuideStep, seen: GuideSeen, start: GuideSeen, pressed: boolean, shows: (css: string) => boolean): boolean {
  const d = step.done;
  if (!d || !Object.keys(d).length) return false;
  if (d.pressed && !pressed) return false;
  if (d.screen !== undefined && seen.screen !== d.screen) return false;
  if (d.desk !== undefined && seen.desk !== d.desk) return false;
  if (d.scale !== undefined && seen.scale !== d.scale) return false;
  if (d.selected !== undefined && (seen.selected !== null) !== d.selected) return false;
  if (d.branch !== undefined && seen.branch !== d.branch) return false;
  if (d.moved && seen.time === start.time) return false;
  if (d.shows !== undefined && !shows(d.shows)) return false;
  return true;
}

/** Does the control's name match what the step asked for: the same words or the first words of them, without case;
 * a name starting with "/" is a regular expression ("/^Route\\b/i"). */
export function nameMatches(want: string, have: string): boolean {
  const h = have.replace(/\s+/g, " ").trim();
  if (want.startsWith("/")) {
    const m = /^\/(.*)\/([a-z]*)$/.exec(want);
    try {
      return m ? new RegExp(m[1]!, m[2] || "i").test(h) : new RegExp(want.slice(1), "i").test(h);
    } catch {
      return false;
    }
  }
  const w = want.replace(/\s+/g, " ").trim().toLowerCase();
  const l = h.toLowerCase();
  return l === w || (l.startsWith(w) && !/[\p{L}\p{N}]/u.test(l.charAt(w.length)));
}

/** The walks this device has finished or left, kept as a list of ids in the device's preferences. */
export const WALKED_PREF = "guide.walked";

export function walkedList(raw: string | null): string[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export function withWalked(raw: string | null, id: string): string {
  const l = walkedList(raw);
  return JSON.stringify(l.includes(id) ? l : [...l, id]);
}
