<!--
  A dive into the air of the world a ship goes round (DV1; Alex, 1 Jan 2027: "allow diving deeper to get the hull
  creaking", "an option to do that should be in the controls somewhere for GM and pilot if enabled"): how deep, or which
  station afloat there, what the air does to it, and one press to go; in the air already, one press to climb back out.
  Every figure is the kernel's (`plan_dive`). Too deep is said and never refused: it creaks, and only a game master ends
  a ship. This asks and shows; what is flown is handed to `onfly`, so whoever holds the seat sends it their own way.
-->
<script lang="ts">
  import { buildOf, DESIGN_FIELD, designRefOf, diveDangers, diveLeg, downWords, factOf, hullWords, pumpWords, type AirWay, type AloftAir, type DivePlan, type Json, type PlayerSubject, type ShipNow, type ViewSession } from "../../../ui-contract/src/index.ts";
  import Afloat from "../../constructs/src/Afloat.svelte";
  import { secondsNow, tanksOf } from "./join.ts";

  let { session, system, world, construct, ship, ships, now_s, trueLimit = false, onfly, onwatch }: {
    session: ViewSession;
    system: string;
    /** The world whose air it is. */
    world: { address: string; label: string };
    construct: PlayerSubject;
    ship: ShipNow;
    /** Every craft this seat knows of here: those afloat in that air can be dived to. */
    ships: readonly ShipNow[];
    now_s: bigint;
    /** Say where its hull really gives way: for a game master alone (the kernel refuses anyone else). */
    trueLimit?: boolean;
    /** Fly it: the leg for `commit_flight`, and what was chosen. Answers with what went wrong, or null. */
    onfly: (leg: Json, chosen: { way: "down" | "up"; bar: number; station?: string }) => Promise<string | null>;
    /** Show it going, as planned, without flying it. */
    onwatch?: (way: AirWay) => void;
  } = $props();

  const up = $derived(!!ship.aloft || ship.kind === "docked");
  const stations = $derived(ships.filter((s) => s.construct !== ship.construct && s.aloft && !s.aloft.held && s.with === world.address));
  const made = $derived(factOf(construct, DESIGN_FIELD));
  const craft = $derived.by(() => {
    const [design, build] = [designRefOf(made), buildOf(made)];
    return design ? { design } : build ? { build } : null;
  });

  let open = $state(false);
  let to = $state("");
  let bar = $state(0);
  let lat = $state(0);
  let air = $state.raw<AloftAir | null>(null);
  let plan = $state.raw<DivePlan | null>(null);
  let why = $state<string | null>(null);
  let busy = $state(false);
  let flying = $state(false);
  const station = $derived(stations.find((s) => s.construct === to));

  // The air at the level, at once as the handle moves.
  let airGen = 0;
  $effect(() => {
    const [on, w, b, l] = [open && !up, world.address, bar, lat];
    if (!on) return;
    const n = ++airGen;
    void session.baseSums({ population: 1, world: w, aloft_bar: b, latitude_deg: l }).then((r) => {
      if (n !== airGen) return;
      air = r.ok ? (r.sums.aloft ?? null) : null;
      if (!r.ok) why = r.message;
    });
  });

  // The dive itself once the handle rests: a second or so of flying it through.
  const SETTLE_MS = 400;
  let gen = 0;
  let last = "";
  $effect(() => {
    const level = station ? undefined : air?.p_bar;
    const key = JSON.stringify([open, up, craft, station?.construct, up || station ? null : [level, lat], ship.kind, trueLimit]);
    if (key === last) return;
    last = key;
    const n = ++gen;
    plan = null;
    if (!open || !craft || (!up && !station && !level)) return void (busy = false);
    const [c, s] = [craft, station?.construct];
    busy = true;
    why = null;
    setTimeout(async () => {
      if (n !== gen) return;
      const r = await ask(c, s, level);
      if (n !== gen) return;
      busy = false;
      if (r.ok) plan = r.dive;
      else why = r.message;
    }, SETTLE_MS);
  });
  async function ask(c: { design: string } | { build: unknown }, s: string | undefined, level: number | undefined) {
    const tanks = await tanksOf(session, system, ship.construct, now_s);
    return session.planDive({
      world: world.address,
      craft: c,
      ship: ship.construct,
      at_s: secondsNow(now_s),
      ...(tanks ? { aboard_t: tanks.now_t } : {}),
      ...(up ? {} : s ? { station: s, takes_t: tanks?.full_t ?? 0 } : { bar: level!, lat }),
      ...(trueLimit ? { true_limit: true } : {}),
    });
  }

  async function fly() {
    if (!craft || flying) return;
    flying = true;
    why = null;
    // Asked again at this second: the clock and the wind have moved on since it was shown.
    const r = await ask(craft, station?.construct, air?.p_bar);
    const leg = r.ok ? diveLeg(r.dive, up ? "up" : "down") : null;
    if (!r.ok) why = r.message;
    else if (!leg) why = r.dive.words;
    else why = await onfly(leg, { way: up ? "up" : "down", bar: r.dive.level.p_bar, ...(station ? { station: station.construct } : {}) });
    flying = false;
    if (!why) open = false;
  }
  const goes = $derived(!!plan && (up ? plan.can : plan.gets_down));
  const watched = $derived.by((): AirWay | null => {
    const way = up ? plan?.up : plan?.down;
    return way ? { way: up ? "up" : "down", gone_s: 0, path: way.path, ...(station ? { to: station.construct } : up && ship.kind === "docked" && ship.with ? { to: ship.with } : {}) } : null;
  });
  const sentence = (t: string) => `${t[0]?.toUpperCase() ?? ""}${t.slice(1)}.`;
</script>

{#if craft}
  <section class="dive" aria-label={up ? `Climb out of the air of ${world.label}` : `Dive into the air of ${world.label}`} data-dive={up ? "up" : "down"}>
    <button type="button" class="fold" aria-expanded={open} onclick={() => (open = !open)} data-dive-open>{up ? `Climb back to orbit` : `Dive into the air of ${world.label}`} {open ? "" : "›"}</button>
    {#if open}
      {#if !up}
        {#if stations.length}
          <label>To
            <select bind:value={to} data-dive-to>
              <option value="">A depth you choose</option>
              {#each stations as s (s.construct)}<option value={s.construct}>{s.name || "A station"}</option>{/each}
            </select>
          </label>
        {/if}
        {#if !station}<Afloat {air} bind:bar bind:lat suits={false} />{/if}
      {/if}
      {#if busy}<p class="muted">Flying it through…</p>{/if}
      {#if plan}
        <p data-dive-words={plan.can ? "can" : plan.gets_down ? "down" : "no"}><b>{sentence(plan.words)}</b></p>
        {#if !up && plan.gets_down}<p>{downWords(plan)}</p>{/if}
        {#if !up && pumpWords(plan)}<p data-dive-fill>{pumpWords(plan)}</p>{/if}
        {#if hullWords(plan)}<p data-dive-hull class:warn={(plan.pressed.strain ?? 0) > 1}>{hullWords(plan)}</p>{/if}
        {#each diveDangers(plan).filter((h) => h.kind !== "pressure") as h, i (i)}<p class="warn" data-level={h.level}>{sentence(h.why)}</p>{/each}
        {#if goes}<p><button type="button" class="go" disabled={flying} onclick={fly} data-dive-go>{flying ? "Setting out…" : up ? "Climb now" : station ? "Dive to it now" : "Dive now"}</button>{#if onwatch && watched} <button type="button" class="go" onclick={() => onwatch(watched!)} data-dive-watch>Watch it first</button>{/if}</p>{/if}
      {/if}
      {#if why}<p class="warn" role="alert" data-dive-why>{why}</p>{/if}
    {/if}
  </section>
{/if}

<style>
  .dive { display: grid; gap: 6px; margin: 8px 0; font-size: 14px; }
  p { margin: 0; }
  label { display: inline-flex; align-items: center; gap: 6px; }
  .muted { color: var(--sse-ink-muted); font-size: 12px; }
  .warn { color: var(--sse-warn, var(--sse-accent)); }
  select { font: inherit; font-size: 13px; color: inherit; background: transparent; border: 1px solid var(--sse-rule); border-radius: 6px; padding: 4px 6px; max-width: 100%; }
  .fold { justify-self: start; min-height: 32px; padding: 0; font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }
  .fold:hover { color: var(--sse-accent); }
  .go { font: inherit; font-size: 13px; color: inherit; background: none; border: 1px solid var(--sse-rule); border-radius: 999px; padding: 5px 12px; cursor: pointer; }
  .go:hover:not(:disabled) { border-color: var(--sse-accent); }
  .go:disabled { opacity: 0.5; }
</style>
