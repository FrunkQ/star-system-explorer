<!--
  Look ahead (U4 part 2, T2): age the system the chart shows, on a branch of
  its own. The chart and card follow a scrubber through the snapshots; the
  look-ahead's events go on the ruler as future events. Nothing moves the
  main line until the GM keeps it (as history, or moving "now" too).
  Ages past the predictability horizon are one plausible future and say so.
  On Explore a look-ahead can be looked at and thrown away; keeping it is a Build act (three desks design 7.1), so
  Explore's button reads "Keep on Edit…": it switches desk with the look-ahead still open, and Edit offers the keeps.
-->
<script lang="ts">
  import { StarEngines } from "../../views/star-engines/src/index.ts";
  import ReportThis from "./report/ReportThis.svelte";
  import { constant, happensTo, KIND_WORDS, fmtAge, lightDisagrees, pictureFrame, pictureNow, snapshotAge, specFromScene, starWords, subjectNames, systemShort, type LookedAhead, type SystemScene, type SystemSpec, type ViewSession, type Workspace } from "../../ui-contract/src/index.ts";

  let {
    session,
    workspace,
    scene,
    ahead = $bindable(null),
    at = $bindable(0),
    running = $bindable(false),
    onkept,
    given = null,
    writeBack = false,
    canKeep = true,
    onbuild,
    open = $bindable(false),
    target = $bindable(0),
    seen_s,
  }: {
    session: ViewSession;
    /** Where an engine built on the star is written. */
    workspace: Workspace;
    scene: SystemScene;
    ahead?: LookedAhead | null;
    at?: number;
    /** Whether the ages are being shown one after another (Run). */
    running?: boolean;
    onkept: (note: string, now_myr: number | null, state_hash: string) => void;
    given?: SystemSpec | null;
    writeBack?: boolean;
    /** False on a desk that only looks (Explore): the keeps give way to "Keep on Edit…". */
    canKeep?: boolean;
    /** Switch to the Edit desk, leaving this look-ahead open there. */
    onbuild?: () => void;
    /** Whether the panel is open: the shell opens it for "Age the Sun" and from the ruler's note. */
    open?: boolean;
    /** The age to look ahead to, Gyr; 0 means five billion years on from now. */
    target?: number;
    /** The date the chart shows, a universe second: a spec made from the chart dates its star's birth from it. */
    seen_s?: bigint;
  } = $props();

  let busy = $state(false);
  let engines = $state(false);
  let problem = $state<string | null>(null);
  // A system the universe holds brings the kernel's own spec (resolved_system); the fixture chart builds one from its facts.
  const prepared = $derived(given ? { spec: given, assumed: ["the system as the universe holds it"] } : specFromScene(scene, seen_s));
  // The system's own present: the kernel's spec when the universe holds it (the chart's time follows the ruler, which
  // can be anywhere), else the chart's.
  const nowGyr = $derived(given ? given.age_myr / 1000 : scene.now_yr / 1e9);
  $effect(() => {
    if (!target) target = Math.round((nowGyr + 5) * 100) / 100;
  });
  let why = $state<number | null>(null);
  const id = $props.id();

  // Each run and each throw-away takes the next turn: an answer that comes back after a later one was asked for (a
  // run still ageing when Throw away is pressed, or pressed twice) is thrown away itself, never shown over it (3 Dec
  // 2026, a phone: the branch still showed after Throw away).
  let turn = 0;
  /** Run the look-ahead to `target`; `showEnd` puts the scrubber on the target age rather than on now. */
  export async function run(showEnd = false, also_s: readonly number[] = []) {
    if ("error" in prepared) return void (problem = prepared.error);
    const mine = ++turn;
    busy = true;
    problem = null;
    const old = ahead;
    if (old) await session.discardBranch(old.branch);
    const r = await session.lookAhead(prepared.spec, target * 1000, also_s);
    if (mine !== turn) return void (r.ok && (await session.discardBranch(r.result.branch)));
    busy = false;
    if (!r.ok) return void ((problem = r.code === "bad_target" ? `Pick an age after now (star age ${fmtAge(nowGyr * 1000)}).` : r.message), (ahead = null));
    ahead = r.result;
    at = showEnd ? Math.max(0, r.result.snapshots.length - 1) : 0;
  }
  /** For a film (scripts/trailer/ground-ages.mjs, the event `sse-film-between`): the same run with so many more dates between each two of these steps; `ease` over 1 crowds them to the span's start. */
  function between(e: Event) {
    const steps = ahead?.snapshots ?? [];
    const spans = (e as CustomEvent<readonly (readonly [number, number, number, number?])[]>).detail;
    const age = (i: number) => steps[i]!.age_myr * 1e6 * constant("yr_julian");
    void run(false, spans.flatMap(([from, to, more, ease = 1]) => Array.from({ length: Math.max(0, Math.min(to, steps.length - 1) - from) }, (_, k) => from + k).flatMap((i) => Array.from({ length: more }, (_, n) => age(i) + (age(i + 1) - age(i)) * ((n + 1) / (more + 1)) ** ease))));
  }
  let panel = $state<HTMLElement | null>(null);
  $effect(() => {
    const on = panel;
    on?.addEventListener("sse-film-between", between);
    return () => on?.removeEventListener("sse-film-between", between);
  });
  // Thrown away at once: the chart goes back to the main line on the press, and the kernel drops the branch when its
  // turn comes (behind a system's surfaces, it can take seconds).
  async function drop() {
    ++turn;
    const old = ahead;
    ahead = null;
    at = 0;
    busy = false;
    if (old) await session.discardBranch(old.branch);
  }
  async function keep(moveNow: boolean) {
    if (!ahead) return;
    const snap = ahead.snapshots[at];
    const r = await session.commitLookAhead(ahead.branch, moveNow && snap ? snap.age_myr : undefined, writeBack && moveNow);
    if (!r.ok) return void (problem = r.message);
    const n = ahead.events.length;
    const aged = r.aged_event ? ` The star and orbits as of star age ${fmtAge(r.aged_at_myr ?? snap?.age_myr ?? 0)} are written back.` : "";
    onkept((moveNow && snap ? `Kept: ${n} future ${n === 1 ? "event" : "events"} on the chronicle, and now is star age ${fmtAge(snap.age_myr)}.` : `Kept: ${n} future ${n === 1 ? "event" : "events"} on the chronicle.`) + aged, moveNow && snap ? snap.age_myr : null, r.state_hash);
    ahead = null;
    at = 0;
    open = false;
  }
  const snap = $derived(ahead?.snapshots[at]);
  const snapAge = $derived(ahead ? snapshotAge(ahead, at) : "");
  const disagrees = $derived(ahead ? lightDisagrees(scene, ahead) : null);
  const last = $derived(ahead ? ahead.snapshots.length - 1 : 0);

  // Run: the ages shown one after another at a pace the person picks, on the picture's clock (so a film can step it).
  // The model's own steps are the beat: long ones while nothing changes, short ones where the star turns quickly.
  const PACES = [3, 8, 20];
  let pace = $state(8);
  function play() {
    if (running) return void (running = false);
    if (at >= last) at = 0;
    running = true;
  }
  $effect(() => {
    if (!running) return;
    const of = ahead;
    if (!of) return void (running = false);
    const beat = 1000 / pace;
    let due = pictureNow() + beat;
    let cancel = () => {};
    const tick = (now: number) => {
      if (now >= due) {
        const steps = 1 + Math.floor((now - due) / beat);
        due += steps * beat;
        at = Math.min(of.snapshots.length - 1, at + steps);
        if (at >= of.snapshots.length - 1) return void (running = false);
      }
      cancel = pictureFrame(tick);
    };
    cancel = pictureFrame(tick);
    return () => cancel();
  });
  const beyond = $derived(!!ahead && !!snap && snap.age_myr > ahead.now_myr + ahead.horizon_myr);
  function jump(age: number) {
    if (!ahead) return;
    let best = 0;
    ahead.snapshots.forEach((s, i) => Math.abs(s.age_myr - age) < Math.abs(ahead!.snapshots[best]!.age_myr - age) && (best = i));
    at = best;
  }
</script>

<svelte:window onkeydown={(e) => open && e.key === "Escape" && !ahead && (open = false)} />

<span class="ahead" data-ahead={ahead ? "open" : undefined} data-ahead-at={snap?.age_myr}>
  <button type="button" class="linkbtn quiet" aria-expanded={open} aria-controls="{id}-panel" onclick={() => (open = !open)} title="Age this system forward on a branch; nothing changes until you keep it">Look ahead…</button>
  {#if open}
    <div class="panel" id="{id}-panel" role="group" aria-label="Look ahead" bind:this={panel}>
      <div class="row">
        <label>Age the star to (Gyr)<input type="number" step="0.5" min={Math.ceil(nowGyr * 10) / 10} bind:value={target} aria-label="Target age in Gyr" /></label>
        <span class="presets">
          {#each [1, 5, 20] as d (d)}<button type="button" class="chip" onclick={() => (target = Math.round((nowGyr + d) * 100) / 100)}>+{d} Gyr</button>{/each}
        </span>
        <button type="button" class="go" onclick={() => run()} disabled={busy || "error" in prepared}>{busy ? "Ageing…" : ahead ? "Run again" : "Look ahead"}</button>
      </div>
      <p class="note">
        Now star age {fmtAge(nowGyr * 1000)}. One run of the ageing model (medium cost, about a second). {#if !("error" in prepared)}Assumed: {prepared.assumed.join("; ")}.{/if}
      </p>
      {#if given && session.starEngines && session.seat.authority === "gm"}
        <button type="button" class="linkbtn" aria-expanded={engines} onclick={() => (engines = !engines)} data-ahead-engines>Engines that move the star {engines ? "‹" : "›"}</button>
        {#if engines}<StarEngines {session} {workspace} system={scene.system} canEdit={canKeep} name={(a) => scene.subjects.find((s) => s.address === a)?.label ?? systemShort(a)} />{/if}
      {/if}
      {#if problem}<p class="problem" role="alert">{problem}<ReportThis error={problem} /></p>{/if}
      {#if ahead && snap}
        <label class="scrub">
          <span>Showing <b>{snapAge}</b>: {starWords(snap.star)}{#if beyond}<span class="pf">one plausible future</span>{/if}</span>
          <input type="range" min="0" max={ahead.snapshots.length - 1} step="1" bind:value={at} oninput={() => (running = false)} aria-label="Age shown" aria-valuetext={snapAge} />
        </label>
        <div class="row pace">
          <button type="button" class="go" onclick={play} title="Show the ages one after another">{running ? "Pause" : "Run"}</button>
          <label class="inline">Ages a second
            <select bind:value={pace} aria-label="Ages a second">{#each PACES as p (p)}<option value={p}>{p}</option>{/each}</select>
          </label>
          <span class="note">The steps are long while the star is steady and short where it changes quickly.</span>
        </div>
        {#if disagrees}<p class="note" data-light-disagrees>{disagrees}</p>{/if}
        <p class="note">Beyond star age {fmtAge(ahead.now_myr + ahead.horizon_myr)} the details are one plausible future, not a prediction: small differences now grow too large to follow.</p>
        <ol class="events" aria-label="What happens">
          {#each ahead.events as e, i (i)}
            <li data-kind={e.kind}>
              <button type="button" class="linkbtn" onclick={() => jump(e.age_myr)}>{fmtAge(e.age_myr)}</button>
              {KIND_WORDS[e.kind] ?? e.kind}{#if happensTo(e.kind)}: {subjectNames(scene, e).join(", ")}{/if}
              {#if e.plausible_future}<span class="pf">plausible</span>{/if}
              <button type="button" class="linkbtn" aria-label="Why: {KIND_WORDS[e.kind] ?? e.kind} at {fmtAge(e.age_myr)}" onclick={() => (why = why === i ? null : i)}>why?</button>
              {#if why === i}<p class="why">{e.why}</p>{/if}
            </li>
          {/each}
        </ol>
        <div class="row actions">
          <button type="button" class="linkbtn" onclick={drop}>Throw away</button>
          {#if canKeep}
            <button type="button" class="linkbtn" onclick={() => keep(false)} title="The future events join the chronicle; now stays where it is">Keep as history</button>
            <button type="button" class="linkbtn" onclick={() => keep(true)} title="Keep it and move the campaign's date on to the age shown: everything in the campaign grows older with it">Keep and move now to {snapAge}</button>
          {:else}
            <button type="button" class="linkbtn" data-keep-on-build onclick={() => onbuild?.()} title="Keeping changes the campaign, which is done on the Edit desk: this switches to Edit with the look-ahead still open">Keep on Edit…</button>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</span>

<style>
  .ahead {
    position: relative;
    display: inline-flex;
  }
  .linkbtn {
    font: inherit;
    color: var(--sse-accent);
    background: none;
    border: 0;
    padding: 0;
    text-decoration: underline;
    cursor: pointer;
  }
  .quiet {
    color: var(--sse-ink-muted);
  }
  .panel {
    position: fixed;
    bottom: 44px;
    left: 16px;
    z-index: 10;
    width: min(460px, calc(100vw - 32px));
    max-height: 70vh;
    overflow: auto;
    display: grid;
    gap: 8px;
    padding: 12px 14px;
    background: var(--sse-ground-raised, var(--sse-ground, Canvas));
    color: var(--sse-ink, CanvasText);
    border: var(--sse-line, 1px) solid var(--sse-ink, CanvasText);
    box-shadow: 4px 4px 0 var(--sse-ink, CanvasText);
    font-family: var(--sse-font-body, inherit);
    font-size: 13px;
    text-align: left;
    white-space: normal;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: end;
  }
  label {
    display: grid;
    gap: 2px;
  }
  input[type="number"] {
    font: inherit;
    width: 7em;
    padding: 3px 6px;
    background: transparent;
    color: inherit;
    border: 1px solid var(--sse-rule, currentColor);
  }
  .pace {
    align-items: center;
  }
  .inline {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  select {
    font: inherit;
    padding: 2px 4px;
    background: transparent;
    color: inherit;
    border: 1px solid var(--sse-rule, currentColor);
  }
  .presets {
    display: flex;
    gap: 4px;
  }
  .chip {
    font: inherit;
    font-size: 12px;
    padding: 2px 6px;
    background: transparent;
    color: inherit;
    border: 1px solid var(--sse-rule, currentColor);
    cursor: pointer;
  }
  .go {
    font: inherit;
    padding: 4px 12px;
    background: var(--sse-ink);
    color: var(--sse-on-ink);
    border: 0;
    cursor: pointer;
  }
  .note {
    margin: 0;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .problem {
    margin: 0;
    color: var(--sse-accent-ink, var(--sse-accent));
  }
  .scrub input {
    width: 100%;
    accent-color: var(--sse-accent);
  }
  .pf {
    margin-left: 6px;
    font-size: 10px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    border: 1px dashed currentColor;
    padding: 0 4px;
  }
  .events {
    margin: 0;
    padding-left: 18px;
    display: grid;
    gap: 3px;
  }
  .why {
    margin: 2px 0 6px;
    font-size: 12px;
    line-height: 1.45;
  }
  .actions {
    justify-content: space-between;
  }
</style>
