<!--
  What a belt or far cloud holds (R4), on its card: how much matter, its largest bodies, and for a far cloud the comets
  it is sending in and the stars that shook it. None of its bodies is on record until someone names it: then it is a
  body of its system like any other, and its mass is its own and no longer the cloud's. The kernel's `belt_members`
  and `comets_near`; nothing is worked out here.
-->
<script lang="ts">
  import { constant, oneBelt, passTyped, passWords, say, sayNumber, writePass, yearsWords, cometShort, cometWords, type Belt, type CometsNear, type NearComet, type StarPass, type SceneSubject, type ViewContext } from "../../../ui-contract/src/index.ts";
  import NameIt from "./NameIt.svelte";

  let { ctx, system, clouds, shell, labels }: { labels: readonly SceneSubject[]; ctx: ViewContext; system: string; /** Its address, or each reservoir of a far cloud drawn as one. */ clouds: readonly string[]; /** A sphere all round the system: where comets come from. */ shell: boolean } = $props();
  const ws = $derived(ctx.workspace);
  const PAGE = 6;
  const YEAR_S = constant("yr_julian");

  const key = $derived(clouds.join(" "));
  let count = $state(PAGE);
  let belt = $state.raw<Belt | null>(null);
  let near = $state.raw<CometsNear | null>(null);
  let failed = $state<string | null>(null);
  $effect(() => {
    void ws.revision;
    const ask = { key, count };
    void Promise.all(clouds.map((cloud) => ctx.session.beltMembers({ system, cloud, count }))).then((all) => {
      if (ask.key !== key || ask.count !== count) return;
      const bad = all.find((r) => !r.ok);
      if (bad && !bad.ok) failed = bad.message;
      else ((belt = oneBelt(all.flatMap((r) => (r.ok ? [r.belt] : [])), count)), (failed = null));
    });
  });
  // The comets are asked for again as the date moves a month on, not at every tick of it.
  const month = $derived(shell && ws.time ? BigInt(Math.floor(Number(ws.time.view_s) / (YEAR_S / 12))) * BigInt(Math.floor(YEAR_S / 12)) : null);
  $effect(() => {
    void ws.revision;
    const at = month;
    if (at === null) return void (near = null);
    void ctx.session.cometsNear({ system, at_s: ws.time!.view_s, ahead_s: 10 * YEAR_S, most: 3 }).then((r) => {
      if (month === at) near = r.ok ? r.near : null;
    });
  });
  // Those named, then the next to come or the last to have been; the rest a press away.
  const soon = (c: NearComet, at: number) => Math.min(Math.abs(at - c.last_s), Math.abs(c.next_s - at));
  const inOrder = $derived(near ? [...near.comets].sort((a, b) => Number(b.kept) - Number(a.kept) || Number(b.came === "new") - Number(a.came === "new") || soon(a, near!.at_s) - soon(b, near!.at_s)) : []);
  let allComets = $state(false);
  const comets = $derived(allComets ? inOrder : inOrder.slice(0, PAGE));
  const often = $derived(near?.supplies.filter((s) => s.came === "new").reduce((a, s) => a + s.a_century, 0) ?? 0);
  const sent = $derived(near?.supplies.some((s) => s.sent_by) ?? false);

  const called = (a: string) => labels.find((x) => x.address === a)?.label ?? "Named";
  const mass = (kg: number) => say(kg, "mass").text;
  const km = (d: number) => `${sayNumber(d, 2)} km`;
  const TYPES: Record<string, string> = { C: "carbon-rich", S: "stony", Q: "stony, fresh", V: "crust rock", M: "metal", D: "icy, reddened", P: "icy, dark crust", comet: "icy" };

  // A passing star, written by hand.
  let writing = $state.raw<{ old: StarPass | null } | null>(null);
  let form = $state({ years: 0, ly: 0, km_s: 0, suns: 0 });
  let said = $state<string | null>(null);
  function write(old: StarPass | null) {
    form = old && near ? passTyped(old, near.at_s) : { years: -1_000_000, ly: 0.1, km_s: 20, suns: 1 };
    writing = { old };
    said = null;
  }
  async function keep() {
    if (!near || !writing) return;
    said = await writePass(ctx.session, ws, system, { ...form }, near.at_s, writing.old);
    if (said === null) writing = null;
  }
</script>

<section class="small" aria-label="Bodies in it" data-belt-bodies={key}>
  <h3>Bodies in it</h3>
  {#if failed}<p class="note" role="alert">{failed}</p>{/if}
  {#if belt}
    <p class="lead" data-belt-left={belt.left_kg} data-belt-taken={belt.taken_kg}>
      {mass(belt.left_kg)} of matter, in about {sayNumber(belt.over_1km, 2)} bodies over a kilometre across{belt.taken_kg > 0 ? `; ${mass(belt.taken_kg)} more is in the ${belt.kept.length === 1 ? "one" : belt.kept.length} you have named` : ""}. Name one and it is real: a place to go, land on and mine.
    </p>
    <ol>
      {#each belt.members as b (b.address)}
        <li data-member={b.address} data-kept={b.kept || undefined}>
          <span class="what"><b>{km(b.diameter_km)}</b> <span class="type" title={b.type_why}>{TYPES[b.type_label] ?? b.type_label}</span> <span class="far">{say(b.orbit.a_au * constant("au"), "length", { class: "planet", what: "orbit" }).text}</span></span>
          {#if b.kept}<button type="button" class="go" onclick={() => ws.select(b.address)}>{called(b.address)} ›</button>{:else}<NameIt session={ctx.session} workspace={ws} address={b.address} />{/if}
        </li>
      {/each}
    </ol>
    {#if count < 60}<button type="button" class="more" onclick={() => (count += 12)} data-more-members>More of them ›</button>{/if}
  {/if}
  {#if shell && near}
    <h3>Comets it is sending in</h3>
    <p class="lead" data-comets-a-century={often}>About {sayNumber(often, 2)} new ones a century come near the star{sent ? ", many more than usual: a star passed close" : ""}.</p>
    <ol>
      {#each comets as c (c.address)}
        <li data-comet={c.address} data-kept={c.kept || undefined}>
          <span class="what"><b>{km(c.diameter_km)}</b> <span class="far" title={cometWords(c, near.at_s)}>{cometShort(c, near.at_s)}</span></span>
          {#if c.kept}<button type="button" class="go" onclick={() => ws.select(c.address)}>{called(c.address)} ›</button>{:else}<NameIt session={ctx.session} workspace={ws} address={c.address} />{/if}
        </li>
      {:else}<li class="none">None near the star, and none due within ten years.</li>{/each}
    </ol>
    {#if inOrder.length > PAGE && !allComets}<button type="button" class="more" onclick={() => (allComets = true)}>All {inOrder.length} ›</button>{/if}
    <h3>Stars that passed</h3>
    <ol>
      {#each near.passes as p (p.id)}
        <li data-pass={p.id}>
          <span class="what"><span class="far">{passWords(p, near.at_s)}{p.by_hand ? " · yours" : ""}{p.reaches_m === null ? " · too far off to shake this cloud" : ""}</span></span>
          <button type="button" class="go" onclick={() => write(p)}>Change</button>
        </li>
      {:else}<li class="none">None near enough to matter in the last {yearsWords(30e6 * YEAR_S)}.</li>{/each}
    </ol>
    {#if writing}
      <form data-pass-form onsubmit={(e) => (e.preventDefault(), void keep())}>
        <label>Years from now <input type="number" step="any" bind:value={form.years} data-pass-years /></label>
        <label>Light years away <input type="number" step="any" min="0" bind:value={form.ly} data-pass-ly /></label>
        <label>Speed, km/s <input type="number" step="any" min="0" bind:value={form.km_s} data-pass-speed /></label>
        <label>Mass, Suns <input type="number" step="any" min="0" bind:value={form.suns} data-pass-mass /></label>
        <p class="lead">Less than nothing is in the past. A star a tenth of a light year off a million years ago is sending comets now.</p>
        <button type="submit" class="do">Write it down</button> <button type="button" class="go" onclick={() => (writing = null)}>Cancel</button>
        {#if said}<p class="note" role="alert">{said}</p>{/if}
      </form>
    {:else}<button type="button" class="more" onclick={() => write(null)} data-add-pass>Add a passing star ›</button>{/if}
  {/if}
</section>

<style>
  .small { padding: 4px 18px 12px; }
  h3 { margin: 12px 0 4px; font-size: 13px; font-weight: 600; }
  .lead { margin: 0 0 6px; font-size: 13px; line-height: 1.45; color: var(--sse-ink-muted); }
  ol { margin: 0; padding: 0; list-style: none; }
  li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 10px; min-height: 36px; padding: 4px 0; border-bottom: var(--sse-line) solid var(--sse-rule); font-size: 13px; }
  .what { flex: 1 1 150px; }
  .type, .far, .none { color: var(--sse-ink-muted); }
  .go, .more { padding: 4px 0; border: none; background: none; color: var(--sse-accent-ink); font: inherit; font-size: 13px; text-decoration: underline; cursor: pointer; }
  .do { min-height: 32px; padding: 0 12px; border: var(--sse-line) solid var(--sse-accent-ink); background: none; color: var(--sse-accent-ink); font: inherit; cursor: pointer; }
  form { display: grid; gap: 6px; padding: 8px 0; }
  form .lead { margin: 0; }
  label { display: flex; justify-content: space-between; align-items: center; gap: 10px; font-size: 13px; }
  input { width: 120px; height: 30px; padding: 0 6px; border: var(--sse-line) solid var(--sse-rule); background: transparent; color: inherit; font: inherit; text-align: right; }
  .note { margin: 4px 0 0; font-size: 13px; color: var(--sse-accent-ink); }
</style>
