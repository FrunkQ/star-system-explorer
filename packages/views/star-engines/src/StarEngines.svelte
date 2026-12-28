<!--
  The engines on a system's star: mirrors and jets that push the star, so its worlds go with it. Each has its figures,
  its aim, the dates or the condition that run it, and a switch. A change is worked out and drawn before it is kept.
  What it does is said against the same star left alone: where it goes, its light and life, the stars it ends up beside,
  and how little of it anyone would live to see. Used on the star map and in Look ahead.
  Every figure is the kernel's (`star_engines`); the drawing holds the old path still, so it shows only the engine's work.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { ConditionRows } from "../../flow-editor/src/index.ts";
  import { apartDrawing, commitFields, constant, engineKind, engineOf, neighboursChange, newEngine, say, sayNumber, STAR_ENGINES, withEngine, type Beside, type Json, type StarAt, type StarEngine, type StarEngineForm, type StarEnginesRead, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

  let {
    session,
    workspace,
    system,
    canEdit = false,
    name = (a: string) => a.split("/").pop()!.replace(/^.*:@?/, ""),
    onread,
  }: {
    session: ViewSession;
    workspace: Workspace;
    system: string;
    canEdit?: boolean;
    /** What a world is called. */
    name?: (address: string) => string;
    /** Each answer as it arrives (the star map draws its paths); null when there is none. */
    onread?: (r: StarEnginesRead | null) => void;
  } = $props();

  const YR = constant("yr_julian");
  const PC = constant("pc");
  const SPANS = [1, 10, 100, 1000];
  let span = $state(10);
  let read = $state.raw<StarEnginesRead | null>(null);
  let problem = $state<string | null>(null);
  let busy = $state(false);
  let saved = $state<string | null>(null);

  /** The engine being changed: null address is a new one. Dates are typed as years from the campaign's now. */
  let draft = $state<{ address: string | null; design: Record<string, unknown>; form: StarEngineForm; from_yr: number; to_yr: number | null } | null>(null);
  let whenWhy = $state<string | null>(null);
  const kind = $derived(draft ? engineKind(draft.form.type) : undefined);

  const second = (yr: number) => Math.round((read?.now_s ?? 0) + yr * YR);
  const years = (s: number) => Math.round((s - (read?.now_s ?? 0)) / YR);
  /** The draft's form with its typed dates; a date nobody changed keeps its own second. */
  function formNow(): StarEngineForm | null {
    if (!draft) return null;
    const { from_s, to_s, ...runs } = draft.form.runs;
    const date = (was: number | undefined, yr: number | null) => (yr === null || !Number.isFinite(yr) ? undefined : was !== undefined && years(was) === yr ? was : second(yr));
    return { ...draft.form, runs: { ...runs, from_s: date(from_s, draft.from_yr), to_s: date(to_s, draft.to_yr) } };
  }

  let turn = 0;
  async function ask(form: StarEngineForm | null, address: string | null) {
    const mine = ++turn;
    if (!session.starEngines) return;
    busy = true;
    const r = await session.starEngines({ system, span_s: Math.round(span * 1e6 * YR), ...(form ? { try_form: { ...(address ? { address } : {}), form: form.type, settings: form.settings, runs: form.runs } as unknown as Json } : {}) });
    if (mine !== turn) return;
    busy = false;
    problem = r.ok ? null : r.message;
    if (r.ok) read = r.read;
    onread?.(r.ok && r.read.engines.length ? r.read : null);
  }
  // Read again when the record, the system, the span or the draft moves; typing waits for a pause.
  $effect(() => {
    void workspace.revision;
    void [system, span];
    const text = draft ? JSON.stringify($state.snapshot(draft)) : "";
    const wait = setTimeout(() => untrack(() => void ask(text ? ($state.snapshot(formNow()) as StarEngineForm) : null, draft?.address ?? null)), text ? 250 : 0);
    return () => clearTimeout(wait);
  });
  $effect(() => () => (turn++, onread?.(null)));

  function add(type: string) {
    saved = null;
    whenWhy = null;
    draft = { address: null, design: {}, form: newEngine(type, read?.now_s ?? 0), from_yr: 0, to_yr: null };
  }
  function change(e: StarEngine) {
    const of = engineOf(e.design);
    if (!of) return;
    saved = null;
    whenWhy = null;
    const settings = { ...(engineKind(e.form)?.start ?? {}), ...of.form.settings };
    draft = { address: e.address, design: of.design, form: { ...of.form, settings }, from_yr: of.form.runs.from_s === undefined ? 0 : years(of.form.runs.from_s), to_yr: of.form.runs.to_s === undefined ? null : years(of.form.runs.to_s) };
  }
  async function write(address: string | null, design: Record<string, unknown>, form: StarEngineForm, words: string) {
    const taken = new Set(read?.engines.map((e) => e.address));
    let to = address;
    for (let i = 1; !to; i++) {
      const a = `${system}/construct:@star-engine${i > 1 ? `-${i}` : ""}`;
      if (!taken.has(a)) to = a;
    }
    const star = read?.star_address ?? null;
    const edits = [
      { field: "construct.design", value: withEngine(design, form) as unknown as Json, before: (address ? design : null) as unknown as Json },
      ...(!address && star ? [{ field: "orbit.host", value: star as Json, before: null as Json }] : []),
    ];
    const r = await commitFields(session, workspace, { address: to, edits, display: words, before_display: address ? "as it was" : "no engine" });
    if (r.status !== "applied") return void (problem = r.status === "refused" ? r.reason : r.status === "error" ? r.message : "Sent to the game master.");
    draft = null;
    saved = `${words}. Undo takes it back.`;
  }
  function keep() {
    const form = $state.snapshot(formNow()) as StarEngineForm | null;
    if (draft && form && !whenWhy) void write(draft.address, $state.snapshot(draft.design) as Record<string, unknown>, form, `${kind?.name ?? "Engine"} ${draft.address ? "changed" : "built"}`);
  }
  function toggle(e: StarEngine) {
    const of = engineOf(e.design);
    if (of) void write(e.address, of.design, { ...of.form, runs: { ...of.form.runs, off: !e.off } }, `${e.name} switched ${e.off ? "on" : "off"}`);
  }

  const time = (yr: number) => say(Math.abs(yr) * YR, "time").text;
  const myr = (n: number) => time(n * 1e6);
  const ahead = (s: number) => time(s / YR);
  function doing(e: StarEngine): string {
    if (e.off) return "switched off";
    const now = read?.now_s ?? 0;
    const on = e.runs.find((r) => r.from_s <= now && r.to_s > now);
    if (e.running && on) return `running, until ${time((on.to_s - now) / YR)} from now`;
    const next = e.runs.find((r) => r.from_s > now);
    if (next) return `starts ${time((next.from_s - now) / YR)} from now`;
    return e.runs.length ? "finished" : "never starts: its dates or its condition are not met";
  }
  /** A steady push said as what it does to the star's speed. */
  const gain = (e: StarEngine) => (e.push_m_s2 ? `${say(e.push_m_s2 * 1e6 * YR, "speed").text} faster after a million years` : "no push");
  const far = (pc: number) => say(pc * PC, "length", { class: "neighbourhood" }).text;
  const end = $derived(read?.path.at(-1) ?? null);
  const drawn = $derived(read ? apartDrawing(read.path) : null);
  const near = $derived(read?.beside ? neighboursChange(read.beside) : null);
  const both = $derived.by(() => {
    const b = read?.beside;
    if (!b) return [];
    const at = (l: Beside[], a: string) => l.find((x) => x.address === a)?.distance_pc ?? null;
    return [...new Set([...b.free, ...b.pushed].map((x) => x.address))].map((a) => ({ a, free: at(b.free, a), pushed: at(b.pushed, a) }));
  });
  const starSays = (s: StarAt) => `${sayNumber(s.mass_msun, 3)} times the Sun's mass, ${sayNumber(s.luminosity_lsun, 3)} times its light`;
  const lives = (s: StarAt) => time((s.dies_s - (read?.now_s ?? 0)) / YR);
  const changed = $derived(!!read?.star_then && Math.abs(read.star_then.with.mass_msun / read.star_then.without.mass_msun - 1) > 1e-6);
</script>

<section class="engines" data-star-engines={read ? read.engines.length : "reading"} aria-label="Engines on the star" aria-busy={busy}>
  {#if read && !read.engines.length && !draft}
    <p>Nothing pushes this star. An engine built round it would move the star, and its worlds with it.</p>
  {/if}
  {#if read?.engines.length && !draft}
    <ul>
      {#each read.engines as e (e.address)}
        <li data-star-engine={e.address}>
          <b>{e.name}</b>: {doing(e)}{#if !e.off && e.runs.length}; {gain(e)}{/if}.
          {#if canEdit && e.design}
            <button type="button" class="door" onclick={() => change(e)} data-engine-change>Change</button>
            <button type="button" class="door" onclick={() => toggle(e)} data-engine-switch>{e.off ? "Switch on" : "Switch off"}</button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if read && !draft}
    <p class="row">
      {#each STAR_ENGINES as k (k.type)}<button type="button" class="door" onclick={() => add(k.type)} title={k.about} data-engine-add={k.type}>Try a {k.name} ›</button>{/each}
    </p>
  {/if}

  {#if draft && kind}
    <form data-engine-form onsubmit={(e) => (e.preventDefault(), keep())}>
      <b>{kind.name}</b>
      <p class="hint">{kind.about}</p>
      <div class="dials">
        {#each kind.dials as d (d.id)}
          <label title={d.about}>{d.words} ({d.unit})
            <input type="number" min={d.min} max={d.max} step="any" value={Number(((draft.form.settings[d.id] ?? 0) / d.each).toPrecision(9))} oninput={(e) => { const v = e.currentTarget.valueAsNumber; if (draft && Number.isFinite(v)) draft.form.settings[d.id] = Math.min(d.max, Math.max(d.min, v)) * d.each; }} data-engine-dial={d.id} />
          </label>
        {/each}
        <label>Starts (years from now)<input type="number" step="any" bind:value={draft.from_yr} data-engine-from /></label>
        <label>Stops (years from now)<input type="number" step="any" placeholder="never" bind:value={draft.to_yr} data-engine-to /></label>
      </div>
      <p class="hint">
        {kind.dials.find((d) => d.id === "aim_deg")?.about}.
        {#if draft.form.type === "shkadov-thruster"}Turning the mirror to aim it takes nothing from its push, but it can only push away from itself, never sideways, and never harder than the star's light allows.{/if}
      </p>
      {#key draft.address}<ConditionRows when={draft.form.runs.when} seen={[]} id="star-engine" onwhen={(when, w) => { if (draft) draft.form.runs.when = when; whenWhy = w; }} />{/key}
      {#if whenWhy}<p class="problem">{whenWhy}</p>{/if}
      <p class="row">
        {#if canEdit}<button type="submit" class="go" disabled={!!whenWhy || !!problem} data-engine-keep>{draft.address ? "Keep the change" : "Build it"}</button>{:else}<span class="hint">Only being tried: it is built on the Edit desk.</span>{/if}
        <button type="button" class="door" onclick={() => (draft = null)} data-engine-cancel>Put it away</button>
      </p>
    </form>
  {/if}
  {#if saved}<p class="hint" role="status" data-engine-saved>{saved}</p>{/if}
  {#if problem}<p class="problem" role="alert" data-engine-problem>{problem}</p>{/if}
  {#each read?.faults ?? [] as f (f)}<p class="problem">{f}</p>{/each}

  {#if read?.engines.length}
    <label class="row">Look ahead by
      <select bind:value={span} data-engine-span>{#each SPANS as s (s)}<option value={s}>{myr(s)}</option>{/each}</select>
    </label>
    {#if read.lifetime}
      <p data-engine-lifetime>In a human life of {read.lifetime.years} years the star moves {say(read.lifetime.moved_km * 1000, "length").text} from where it would have been, and gains {say(read.lifetime.speed_m_s, "speed").text}.</p>
    {/if}
    {#if read.why}<p class="hint">{read.why}</p>{/if}
    {#if drawn && end}
      <figure data-engine-paths={end.apart_pc}>
        <svg viewBox="-60 -60 120 120" role="img" aria-label="The star's new path, seen from the galaxy's north, against its old one held at the middle">
          <line x1="-54" x2="54" y1="0" y2="0" class="axis" /><line y1="-54" y2="54" x1="0" x2="0" class="axis" />
          <polyline class="new" points={drawn.points.map((p) => `${p.across * 46},${-p.up * 46}`).join(" ")} />
          <circle r="2.6" class="old" />
          {#if drawn.points.length}{@const p = drawn.points.at(-1)!}<circle r="2.6" cx={p.across * 46} cy={-p.up * 46} class="star" />{/if}
          <text x="54" y="-2" text-anchor="end">forward</text><text x="2" y="-51">to the centre</text>
        </svg>
        <figcaption>
          After {ahead(read.span_s)} the star is <b>{far(end.apart_pc)}</b> from where it would have been (the open ring), moving {say(end.faster_kms * 1000, "speed").text} differently. Seen from the galaxy's north, the old path held still.
        </figcaption>
      </figure>
    {/if}
    {#if read.star_then && changed}
      <table data-engine-star>
        <thead><tr><th>The star then</th><th>Left alone</th><th>With the engine</th></tr></thead>
        <tbody>
          <tr><th>Is</th><td>{starSays(read.star_then.without)}</td><td>{starSays(read.star_then.with)}</td></tr>
          <tr><th>Has left, from now</th><td>{lives(read.star_then.without)}</td><td>{lives(read.star_then.with)}</td></tr>
        </tbody>
      </table>
    {/if}
    {#if near && both.length}
      <table data-engine-neighbours={near.met.length}>
        <caption>{near.met.length ? `Its five nearest stars after ${ahead(read.span_s)}: ${near.met.length} would not have been there` : `Its five nearest stars after ${ahead(read.span_s)} are the same ones`}</caption>
        <thead><tr><th>Star</th><th>Left alone</th><th>With the engine</th></tr></thead>
        <tbody>{#each both as b (b.a)}<tr><th>{name(b.a)}</th><td>{b.free === null ? "farther" : far(b.free)}</td><td>{b.pushed === null ? "farther" : far(b.pushed)}</td></tr>{/each}</tbody>
      </table>
    {/if}
    {#if read.follow?.outside.length}
      <p class="problem" data-engine-outruns>{read.follow.at_s > read.now_s + YR ? `In ${time((read.follow.at_s - read.now_s) / YR)} this push is` : "This push is"} too strong for its outermost worlds to follow. The star holds what is within {say(read.follow.holds_au * constant("au"), "length", { class: "planet", what: "orbit" }).text}; {read.follow.outside.map(name).join(", ")} would be left behind or shaken. They are drawn as if they had followed.</p>
    {:else if read.follow}
      <p class="hint">Its worlds go with it: {read.follow.at_s > read.now_s + YR ? `at its hardest, ${time((read.follow.at_s - read.now_s) / YR)} from now,` : "at this push"} the star still holds everything within {say(read.follow.holds_au * constant("au"), "length", { class: "planet", what: "orbit" }).text}.</p>
    {/if}
    {#if read.stirred.length}
      <p class="problem" data-engine-stirs>A push this long and steady can stretch orbits into long ovals unless it runs along their axis: {read.stirred.map((s) => `${name(s.address)} within ${ahead(s.within_s)}`).join(", ")}. That is not worked out here.</p>
    {/if}
  {/if}
</section>

<style>
  .engines,
  form {
    display: grid;
    gap: 8px;
    font-size: 13px;
    max-width: 520px;
  }
  form {
    border-left: 2px solid var(--sse-accent);
    padding: 6px 10px;
  }
  p,
  ul,
  figure {
    margin: 0;
  }
  ul {
    padding-left: 16px;
  }
  .row,
  .dials {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    align-items: center;
  }
  .dials label {
    display: grid;
    gap: 2px;
    font-size: 12px;
  }
  input,
  select {
    font: inherit;
    padding: 2px 6px;
    background: var(--sse-ground, Canvas);
    color: inherit;
    border: 1px solid var(--sse-rule, currentColor);
  }
  input {
    width: 11em;
  }
  .door,
  .go {
    font: inherit;
    cursor: pointer;
    border: 0;
    background: none;
    color: var(--sse-accent);
    padding: 2px 4px;
  }
  .go {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
    padding: 4px 12px;
  }
  .hint,
  figcaption,
  caption {
    font-size: 12px;
    color: var(--sse-ink-muted);
    text-align: left;
  }
  .problem {
    color: var(--sse-accent-ink, var(--sse-accent));
  }
  figure {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
  }
  figcaption {
    flex: 1 1 180px;
  }
  svg {
    width: 200px;
    height: 200px;
  }
  svg text {
    font-size: 6px;
    fill: var(--sse-ink-muted);
  }
  .axis {
    stroke: var(--sse-rule, currentColor);
    stroke-width: 0.4;
  }
  .new {
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 1.4;
  }
  .old {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 1;
  }
  .star {
    fill: var(--sse-accent);
  }
  table {
    border-collapse: collapse;
    font-size: 12px;
  }
  th,
  td {
    text-align: left;
    font-weight: inherit;
    padding: 3px 8px 3px 0;
    border-bottom: 1px solid var(--sse-rule);
  }
</style>
