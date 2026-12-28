<!-- Time ruler view: scene events plus the kernel's history of this system, and the campaign's clock (U11). -->
<script lang="ts">
  import { clockYears, readStarSpan, type StarSpan, happensTo, KIND_WORDS, YEAR_SECONDS, type HistoryEvent, type Json, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import { TimeRuler, defaultCalendar, defaultCalendarAt, fromPackCalendar, starsOf, type RulerEvent } from "../../../chart-grammar/src/index.ts";

  let { ctx, scene, params }: { ctx: ViewContext; scene: SystemScene; params: Record<string, Json> } = $props();
  let history = $state<HistoryEvent[]>([]);

  $effect(() => {
    void ctx.workspace.revision;
    ctx.session.history(scene.system).then((h) => (history = h));
  });

  const events = $derived<RulerEvent[]>([
    ...(params.scene_events ? scene.events : []),
    ...(params.edits === false ? [] : history).flatMap((e): RulerEvent[] => {
      // A kept look-ahead's named transitions read as themselves; its epoch steps, worlds' accounts and bookkeeping stay off the ruler.
      if (e.kind === "evolve.transition" || e.kind === "books.page" || e.kind === "commit.branch") return [];
      if (e.kind === "time.request") return [{ id: e.id, at_yr: e.at_yr, label: "Look-ahead kept", tone: "authored" }];
      if (e.kind.startsWith("time.")) {
        const k = e.kind.slice(5);
        const who = e.subject.map(name).filter((n) => n !== scene.title);
        return [{ id: e.id, at_yr: e.at_yr, label: `${KIND_WORDS[k] ?? k}${who.length && happensTo(k) ? `: ${who.join(", ")}` : ""}`, tone: e.at_yr > ctx.workspace.now_yr ? "future" : "past" }];
      }
      return [{ id: e.id, at_yr: e.at_yr, label: `Authored edit (${e.subject.map(name).join(", ")})`, tone: "authored" }];
    }),
  ]);
  // The star's span on the universe's line, read once the ruler is zoomed out to it (a formation run is worked out again
  // to read its settling), and again only for another system or a changed one.
  let span = $state<StarSpan | null>(null);
  let asked = "";
  function readSpan() {
    const key = `${scene.system}|${ctx.workspace.revision}`;
    if (key === asked) return;
    asked = key;
    void readStarSpan(ctx.session, scene).then(
      (s) => key === asked && (span = s),
      (e) => key === asked && (span = { system: scene.system, settled_yr: null, settled_why: `Its history could not be read: ${e instanceof Error ? e.message : String(e)}`, deaths: [] }),
    );
  }
  function name(address: string): string {
    return scene.subjects.find((s) => s.address === address)?.label ?? address;
  }
</script>

<TimeRuler from={scene.span_yr[0]} to={scene.span_yr[1]} now={ctx.workspace.now_yr} campaignNow={params.campaign_clock === false ? undefined : ctx.workspace.campaign_now_yr} nowS={ctx.workspace.time?.view_s} campaignNowS={params.campaign_clock === false ? undefined : ctx.workspace.time?.now_s} calendar={ctx.workspace.pack_calendar ? fromPackCalendar(ctx.workspace.pack_calendar, ctx.workspace.birth_s ?? null) : ctx.workspace.time ? defaultCalendarAt(ctx.workspace.time.epoch_s, ctx.workspace.birth_s ?? null) : defaultCalendar(ctx.workspace.campaign_epoch_yr ?? ctx.workspace.campaign_now_yr ?? ctx.workspace.now_yr)} {events} label="System time" of={starsOf(scene)} span_of={span?.system === scene.system ? span : null} onuniverse={readSpan} bigBang={ctx.workspace.birth_s != null ? -clockYears(ctx.workspace.birth_s) : undefined} onchange={(yr) => ctx.workspace.setTime(yr)} onmakenow={(yr) => ctx.workspace.setCampaignNow?.(yr)} opens={ctx.workspace.ruler_opens} onspan={(s) => ctx.workspace.setRulerSpan?.(s)} ondate={ctx.workspace.lookAtDate} onrate={(r) => ctx.workspace.setRate?.(r * YEAR_SECONDS)} />
