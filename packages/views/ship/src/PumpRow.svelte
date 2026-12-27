<!--
  Propellant from one of two joined craft to the other (AT3; for the depot and the tankers that fill it): which way, how
  much, and what each one's tanks hold before and after. What moves is what there is and what there is room for, and the
  kernel takes it from one record and adds it to the other in a single write, so none is made or lost.
-->
<script lang="ts">
  import { tonnesWords, type ShipNow, type ViewSession } from "../../../ui-contract/src/index.ts";
  import { crosses, secondsNow, tanksOf, type Tanks } from "./join.ts";

  let { session, system, held, on }: { session: ViewSession; system: string; held: ShipNow; on: ShipNow } = $props();

  const name = (s: ShipNow) => s.name || s.construct.slice(s.construct.lastIndexOf(":") + 1);
  let open = $state(false);
  let tanks = $state.raw<{ held: Tanks | null; on: Tanks | null } | null>(null);
  /** Out of the one that came, until told otherwise: a tanker calls at a depot. */
  let back = $state(false);
  let asked = $state<number | null>(null);
  let busy = $state(false);
  let note = $state<string | null>(null);

  async function read() {
    const c = await session.campaignNow();
    if (!c.ok) return void (note = c.message);
    const [h, o] = await Promise.all([tanksOf(session, system, held.construct, c.at_s), tanksOf(session, system, on.construct, c.at_s)]);
    tanks = { held: h, on: o };
  }
  $effect(() => {
    void [held.construct, on.construct];
    if (open) void read();
  });
  const from = $derived(back ? on : held);
  const to = $derived(back ? held : on);
  const a = $derived(back ? tanks?.on : tanks?.held);
  const b = $derived(back ? tanks?.held : tanks?.on);
  const most = $derived(a && b ? crosses(Infinity, a, b) : 0);
  const t = $derived(a && b ? crosses(asked ?? most, a, b) : 0);
  const dry = $derived(tanks ? [!tanks.held && name(held), !tanks.on && name(on)].filter((x): x is string => !!x) : []);

  async function move() {
    if (!a || !b || !(t > 0)) return;
    busy = true;
    note = null;
    let said: string | null = null;
    // Read again at the second it is written, so that a level changed meanwhile is not written over.
    const c = await session.campaignNow();
    if (!c.ok) note = c.message;
    else {
      const [f, g] = await Promise.all([tanksOf(session, system, from.construct, c.at_s), tanksOf(session, system, to.construct, c.at_s)]);
      const now_t = f && g ? crosses(t, f, g) : 0;
      if (f && g && now_t > 0) {
        const r = await session.movePropellant({ from: from.construct, to: to.construct, t: now_t, ...(f.kept ? {} : { from_held_t: f.now_t }), ...(g.kept ? {} : { to_held_t: g.now_t }), at_s: secondsNow(c.at_s) });
        said = r.ok ? `${tonnesWords(now_t)} moved to ${name(to)}.` : r.message;
      }
      asked = null;
      await read();
      note = said;
    }
    busy = false;
  }
</script>

<details bind:open data-pump={held.construct}>
  <summary>Move propellant</summary>
  {#if dry.length}
    <p class="muted">{dry.join(" and ")} {dry.length > 1 ? "have" : "has"} no propellant tanks.</p>
  {:else if a && b}
    <p><label><span class="lbl">From</span>
        <select disabled={busy} value={back ? "on" : "held"} onchange={(e) => { back = e.currentTarget.value === "on"; asked = null; }} data-pump-from><option value="held">{name(held)}</option><option value="on">{name(on)}</option></select></label>
      <span class="lbl">to</span> <b>{name(to)}</b></p>
    <p><label><input type="number" min="0" max={most} step="any" value={Math.round((asked ?? most) * 1000) / 1000} oninput={(e) => (asked = Math.max(0, e.currentTarget.valueAsNumber || 0))} aria-label="Propellant to move, tonnes" data-pump-t /> tonnes</label>
      <button type="button" disabled={busy || !(t > 0)} onclick={move} data-pump-go>Move</button></p>
    <dl>
      {#each [{ s: from, g: a, after: a.now_t - t }, { s: to, g: b, after: b.now_t + t }] as x (x.s.construct)}
        <dt>{name(x.s)}</dt>
        <dd data-pump-holds={x.s.construct} data-now={x.g.now_t} data-after={x.after}>
          <span class="bar" aria-hidden="true"><i style:width={`${(100 * x.after) / x.g.full_t}%`}></i></span>
          {tonnesWords(x.g.now_t)}{#if t > 0}, then {tonnesWords(x.after)}{/if} <span class="muted">of {tonnesWords(x.g.full_t)}</span></dd>
      {/each}
    </dl>
    {#if !(most > 0)}<p class="muted">{a.now_t > 0 ? `${name(to)} is full.` : `${name(from)} is empty.`}</p>{/if}
    {#if a.fuel !== b.fuel}<p class="muted" data-pump-kinds>{name(from)} burns {a.fuel}; {name(to)} burns {b.fuel}.</p>{/if}
  {/if}
  {#if note}<p class="muted" aria-live="polite" data-pump-note>{note}</p>{/if}
</details>

<style>
  p { margin: 6px 0 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  label { display: inline-flex; align-items: center; gap: 6px; }
  .lbl { color: var(--sse-ink-muted); }
  .muted { color: var(--sse-ink-muted); font-size: 12px; }
  summary { color: var(--sse-ink-muted); font-size: 12px; cursor: pointer; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 10px; margin: 6px 0 0; font-size: 13px; }
  dd { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
  .bar { flex: 0 0 72px; height: 5px; border-radius: 999px; background: var(--sse-rule); overflow: hidden; }
  .bar i { display: block; height: 100%; background: var(--sse-accent); }
  input { width: 84px; }
  select, input { font: inherit; font-size: 13px; color: inherit; background: var(--sse-paper, transparent); border: 1px solid var(--sse-rule); border-radius: 6px; padding: 4px 6px; max-width: 100%; }
  button { font: inherit; font-size: 13px; color: inherit; background: none; border: 1px solid var(--sse-rule); border-radius: 999px; padding: 5px 12px; cursor: pointer; }
  button:hover:not(:disabled) { border-color: var(--sse-accent); }
  button:disabled { opacity: 0.5; }
</style>
