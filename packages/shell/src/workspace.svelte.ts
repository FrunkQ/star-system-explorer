// The workspace state shared by the views of one screen. Reactive, so a
// selection made on the chart reaches the card and the ruler.
import { withChoice, type AppliedEdit, type ChangeRequest, type DeriveRef, type Workspace } from "../../ui-contract/src/index.ts";
import { untrack } from "svelte";
import { pictureNow, ageYears, atAge, clockRate, clockStarting, emptyPlaybook, emptyConsoles, followTime, fromYears, lookAt, makeNowAt, PRESENT_S, stepBy, stoppedAt, withRate, YEAR_SECONDS, type SessionClock } from "../../ui-contract/src/index.ts";

// The picture time (CLK4), so a held, stepped picture and the campaign clock stay one.
const wallNow = () => pictureNow();

/**
 * The screens' shared state. The clock starts at the universe's present (one axis, TP2): `age_yr` is the age of the
 * scene's star there, which places its birth until the kernel reports the real birth second (`birth_s`).
 */
export function createWorkspace(age_yr: number): Workspace {
  // The picture clock's seconds since the campaign's epoch, from the session clock (TP3): whole seconds subtracted
  // exactly. A time handed over in years (the ruler's) carries a year double's grain at that age.
  const start_yr = age_yr;
  const sinceEpoch = (grain_s: number) => ({ s: Number(ws.time!.view_s - ws.time!.epoch_s), grain_s });
  const yearGrain = (yr: number) => Math.abs(yr) * Number.EPSILON * 4 * YEAR_SECONDS;
  let grain_s = yearGrain(start_yr);
  const follow = () => {
    const t = sinceEpoch(grain_s);
    return followTime(untrack(() => ws.clock) ?? stoppedAt(t.s), t.s, t.grain_s, wallNow());
  };
  // Field by field, so a view reading only the campaign's now is not woken by a look elsewhere or a change of rate.
  const put = (c: SessionClock) => {
    const t = ws.time!;
    (t.now_s = c.now_s), (t.view_s = c.view_s), (t.epoch_s = c.epoch_s), (t.rate = c.rate), (t.pace = c.pace);
  };
  // Read whole each time and never changed in place, so it need not be watched field by field (TG10).
  let tags = $state.raw<Workspace["tags"]>(null);
  const ws: Workspace = $state({
    get tags() {
      return tags;
    },
    set tags(t: Workspace["tags"]) {
      tags = t;
    },
    litTags: null,
    litResource: null,
    litRefuel: null,
    selection: null,
    // The session clock, sse.clock/2 (clock.ts): every time the screens keep, in whole seconds. The years below are
    // read from it, never kept beside it, so nothing can drift.
    time: clockStarting(PRESENT_S),
    // The viewed star's birth second: the years below are its age at the clock's dates.
    birth_s: PRESENT_S - fromYears(age_yr),
    get now_yr() {
      return ageYears(this.time!.view_s, this.birth_s ?? PRESENT_S);
    },
    get campaign_now_yr() {
      return ageYears(this.time!.now_s, this.birth_s ?? PRESENT_S);
    },
    get campaign_epoch_yr() {
      return ageYears(this.time!.epoch_s, this.birth_s ?? PRESENT_S);
    },
    clock: stoppedAt(0),
    mode: "edit",
    applied: {},
    revision: 0,
    undo: [],
    redo: [],
    screen: "system",
    bench: null,
    flowRun: null,
    metered: null,
    zoom: null,
    zoomAsk: null,
    airAsk: null,
    airSeat: null,
    blendAsk: null,
    yardAsk: null,
    requests: [],
    changes: { adopted: [], draft: null },
    branch: null,
    adding: null,
    select(address: string | null) {
      ws.selection = address;
    },
    openFlow(flow: string, from: { node?: string; ref?: DeriveRef; label?: string; thing?: string; block?: string } = {}) {
      ws.bench = { flow, ...from };
      ws.screen = "physics";
    },
    fileRequest(r: ChangeRequest) {
      const i = ws.requests.findIndex((x) => x.id === r.id);
      if (i >= 0) ws.requests[i] = r;
      else ws.requests.push(r);
    },
    notePhysics() {
      ws.revision += 1;
    },
    setTime(yr: number) {
      grain_s = yearGrain(yr);
      put(lookAt(untrack(() => ws.time!), atAge(untrack(() => ws.birth_s) ?? PRESENT_S, yr)));
      ws.clock = follow();
    },
    setClock(c) {
      grain_s = 0;
      put(c);
      ws.clock = follow();
    },
    stepCampaign(span_s: bigint) {
      grain_s = 0;
      put(stepBy(untrack(() => ws.time!), span_s));
      ws.clock = follow();
    },
    followClock() {
      const c = follow();
      untrack(() => (ws.clock = c));
    },
    // Only the rate is written, and only when it changes: a ruler going away stops the clock from its teardown, where
    // Svelte still reads the date from before the change that sent it away, and writing the whole clock put that back.
    setRate(rate: number) {
      const to = clockRate(untrack(() => ws.time!), rate).rate;
      if (to === untrack(() => ws.time!.rate) && to === 0) return;
      ws.clock = withRate(untrack(follow), rate, wallNow());
      ws.time!.rate = to;
    },
    setCampaignNow(yr: number) {
      put(makeNowAt(untrack(() => ws.time!), untrack(() => ws.birth_s) ?? PRESENT_S, yr));
    },
    party: null,
    setParty(p) {
      ws.party = p;
    },
    bookmarks: [],
    playbook: emptyPlaybook(),
    consoles: emptyConsoles(),
    unit_choices: {},
    could_quiet: [],
    drafts: [],
    making: null,
    setUnitChoice(kind, about, reading) {
      ws.unit_choices = withChoice(ws.unit_choices, kind, about, reading);
    },
    overlay_anchors: {},
    setOverlayAnchor(id, a) {
      const next = { ...(ws.overlay_anchors ?? {}) };
      if (a) next[id] = a;
      else delete next[id];
      ws.overlay_anchors = next;
    },
    noteApplied(e: AppliedEdit, as: "edit" | "undo" | "redo" = "edit") {
      ws.applied[`${e.address}#${e.field}`] = { value: e.after.value, display: e.after.display, event_id: e.event_id };
      if (as === "edit") {
        ws.undo.push(e);
        ws.redo = [];
      } else if (as === "undo") ws.redo.push(e);
      else ws.undo.push(e);
      // No revision bump: the edit's own write moved the session's system
      // stamp, and App's watch already refreshes the screens (KR2c). One it
      // is holding back for a run of writes goes now: a figure typed within a
      // quarter second of the last was read from before it, and showed the
      // old value again (ED16).
      ws.reviseNow?.();
    },
  });
  return ws;
}
