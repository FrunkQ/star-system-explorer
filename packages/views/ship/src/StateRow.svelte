<!--
  A craft's state on its card (YD19; render engine design section 25, accepted by Alex 20 Dec 2026): the state it is in
  and a button for each change its design offers, the same row on every card that shows a craft. On Explore a press is a
  look and writes nothing; on Edit it sets how the craft stands; on Play it begins the change on the campaign's clock,
  a dated deed; a player asks the game master for their own ship. It says when a change is one way; it never refuses.
-->
<script lang="ts">
  import { DESIGN_FIELD, STATE_FIELD, changeProgress, craftStateOf, designById, designRefOf, factOf, letsGo, sincePresent, secondsToYears, spanWords, stateName, type CraftState, type Intent, type IntentResult, type Json, type PlayerSubject, type ShipState, type StateWay, type ViewSession } from "../../../ui-contract/src/index.ts";
  import type { BuildRecipe } from "../../../renderer/src/index.ts";

  let {
    session,
    construct,
    way,
    now_s,
    tick = "",
    onask,
    standing = $bindable(null),
    design = $bindable(null),
    onlook,
  }: {
    session: ViewSession;
    construct: PlayerSubject;
    /** What a press does: look (Explore), set (Edit), begin (Play), ask (a player's own ship). */
    way: StateWay;
    /** The campaign's now, where the screen has it; read from the session otherwise. */
    now_s?: bigint | undefined;
    /** Changes when the campaign does: the design and the clock are read again. */
    tick?: string | number;
    /** A player's request to the game master. */
    onask?: (i: Intent) => Promise<{ ok: boolean; reason?: string }>;
    /** How the picture should stand: the craft's own state, or the one being looked at. */
    standing?: { state: string; from?: string; k?: number } | null;
    /** The design the craft is built to, for the picture. */
    design?: { build: BuildRecipe; states: ShipState[] } | null;
    /** Pressed: open the picture. */
    onlook?: () => void;
  } = $props();

  const ref = $derived(designRefOf(factOf(construct, DESIGN_FIELD)));
  let states = $state.raw<ShipState[]>([]);
  let gen = 0;
  $effect(() => {
    void tick;
    const id = ref;
    const g = ++gen;
    // Another craft's picture is never shown while this one's design is read.
    if (g === 1) design = null;
    if (!id) return void ((states = []), (design = null));
    void designById(session, id).then((d) => {
      if (g !== gen) return;
      const made = d?.design.made;
      states = d?.design.states ?? [];
      const build = made && "build" in made ? (made.build as BuildRecipe) : null;
      // The same design again (a tick of the campaign) keeps the picture it has.
      if (!build) design = null;
      else if (JSON.stringify([design?.build, design?.states]) !== JSON.stringify([build, states])) design = { build, states };
    });
  });
  let read_s = $state<bigint | null>(null);
  $effect(() => {
    void tick;
    if (now_s === undefined) void session.campaignNow().then((r) => r.ok && (read_s = r.at_s));
  });
  const at_s = $derived(now_s ?? read_s);

  const kept = $derived.by<CraftState | null>(() => {
    const c = craftStateOf(factOf(construct, STATE_FIELD));
    // A state the design no longer names counts for nothing, as the kernel's flights read it.
    return c && states.some((s) => s.id === c.state) ? c : null;
  });
  const of = (id: string | undefined) => states.find((s) => s.id === id);
  const now = $derived(of(kept?.state) ?? states[0] ?? null);
  const k = $derived(at_s === null ? 1 : changeProgress(kept, sincePresent(at_s)));
  const left = $derived((1 - k) * (kept?.s ?? 0));

  // Explore: a look at another state, dropped when the craft or its real state changes.
  let looked = $state<string | null>(null);
  // Told by value: the facts are read afresh as the campaign goes on, and the same state read again is no change.
  const standsAt = $derived(`${construct.address} ${kept?.state ?? ""} ${way}`);
  $effect(() => {
    void standsAt;
    looked = null;
  });
  const seen = $derived(of(looked ?? undefined) ?? now);
  $effect(() => {
    standing = !now ? null : looked ? { state: looked } : k < 1 && kept?.from ? { state: now.id, from: kept.from, k } : { state: now.id };
  });

  let note = $state<string | null>(null);
  let busy = $state(false);
  const offers = $derived.by(() => {
    const from = seen;
    if (!from) return [];
    const by = new Map((from.to ?? []).map((t) => [t.state, t.s]));
    // Setting how it stands is the game master's word, so every state is offered; a change is one its design has.
    return states.filter((s) => s.id !== from.id && (way === "set" || by.has(s.id))).map((s) => ({ s, takes: by.get(s.id) ?? 0, gone: letsGo(from, s) }));
  });
  async function press(to: ShipState, takes: number) {
    onlook?.();
    if (way === "look") return void (looked = to.id === now?.id ? null : to.id);
    if (!now) return;
    busy = true;
    note = null;
    const c = await session.campaignNow();
    if (!c.ok) return void ((busy = false), (note = c.message));
    const timed = way !== "set" && takes > 0;
    const value: CraftState = { state: to.id, from: now.id, ...(timed ? { since_s: sincePresent(c.at_s), s: takes } : {}) };
    const intent: Intent = { kind: "set_value", address: construct.address, field: STATE_FIELD, value: value as unknown as Json, at_yr: secondsToYears(c.at_s) };
    if (way === "ask") {
      const r = await onask?.(intent);
      note = r?.ok ? "Asked: the game master decides." : (r?.reason ?? "This screen cannot ask the game master.");
    } else {
      const r: IntentResult = await session.send(intent);
      note = r.status === "applied" ? null : r.status === "refused" ? r.reason : r.status === "pending" ? "Sent to the game master." : r.message;
    }
    busy = false;
  }
  const VERB = { look: "See it", set: "Set it", begin: "Change it", ask: "Ask for it" } as const;
</script>

{#if now && states.length > 1}
  <section class="state" aria-label="Its state" data-craft-state={now.id} data-craft-way={way}>
    <p class="is"><span class="lbl">State</span> <b>{stateName(seen!)}</b>{#if looked} <span class="muted">looking only: it is {stateName(now).toLowerCase()}</span>{:else if k < 1} <span class="muted" data-changing={k}>changing, {spanWords(left)} to go</span>{/if}</p>
    {#if k < 1 && !looked}<span class="track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(k * 100)} aria-label="The change"><i style:width="{k * 100}%"></i></span>{/if}
    <div class="to" role="group" aria-label={VERB[way]}>
      {#if looked}<button type="button" onclick={() => (looked = null)} data-state-back>Back to {stateName(now).toLowerCase()}</button>{/if}
      {#each offers.filter((o) => !looked || o.s.id !== now.id) as o (o.s.id)}
        <button type="button" disabled={busy} onclick={() => press(o.s, o.takes)} title="{VERB[way]}: {stateName(o.s)}" data-to-state={o.s.id}>{stateName(o.s)}{#if way !== "set" && o.takes > 0}<span class="muted"> {spanWords(o.takes)}</span>{/if}{#if o.gone.length && way !== "set"}<span class="warn"> one way</span>{/if}</button>
      {/each}
    </div>
    {#if note}<p class="muted" aria-live="polite" data-state-note>{note}</p>{/if}
  </section>
{/if}

<style>
  .state { display: grid; gap: 6px; margin: 8px 0; }
  p { margin: 0; }
  .lbl { color: var(--sse-ink-muted); margin-right: 4px; }
  .muted { color: var(--sse-ink-muted); font-size: 12px; }
  .is .muted, .to .muted, .to .warn { margin-left: 5px; }
  .warn { color: var(--sse-alert, var(--sse-accent-ink)); font-size: 12px; }
  .to { display: flex; flex-wrap: wrap; gap: 6px; }
  .to button { font: inherit; font-size: 13px; color: inherit; background: none; border: 1px solid var(--sse-rule); border-radius: 999px; padding: 5px 12px; cursor: pointer; }
  .to button:hover:not(:disabled) { border-color: var(--sse-accent); }
  .to button:disabled { opacity: 0.5; }
  .track { display: block; height: 4px; background: var(--sse-rule); border-radius: 2px; overflow: hidden; }
  .track i { display: block; height: 100%; background: var(--sse-accent); }
</style>
