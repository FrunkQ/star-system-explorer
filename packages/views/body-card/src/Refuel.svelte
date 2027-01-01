<!--
  Where a ship could fill its tanks in this system (RF2; Alex, 1 Jan 2027: "knowing where you can refuel as your fuel
  matches their resource"): the worlds under how each would do it, those nothing is known of, and one press to light them.
-->
<script lang="ts">
  import { navFor, REFUEL_SHORTLIST, refuelNearest, refuelWhyNot, refuelWords, type PlayerSubject, type ShipNow, type SystemScene, type ViewContext, type WorldResources } from "../../../ui-contract/src/index.ts";

  let { ctx, scene, ship, craft, name }: { ctx: ViewContext; scene: SystemScene; ship: ShipNow; craft: PlayerSubject; name: string } = $props();

  const system = $derived(scene.system);

  const ws = $derived(ctx.workspace);
  let open = $state(false);
  let worlds = $state.raw<WorldResources[] | null>(null);
  let why = $state<string | null>(null);
  /** All of them, or only the nearest few that have what it needs. */
  let all = $state(false);
  const places = $derived(worlds ? refuelNearest(scene, worlds, { with: ship.near?.with ?? ship.with, r_m: ship.r_m }) : []);
  const ways = $derived(refuelWords(all ? places : places.slice(0, REFUEL_SHORTLIST)));
  const dark = $derived(worlds?.filter((w) => w.refuel?.answer === "unknown") ?? []);
  const on = $derived(ws.litRefuel === craft.address);

  $effect(() => {
    void ws.revision;
    if (!open) return;
    const [s, c] = [system, craft];
    let live = true;
    void (async () => {
      const nav = await navFor(ctx.session, c);
      const r = nav ? await ctx.session.inventory?.(s, undefined, nav) : null;
      if (!live) return;
      worlds = r?.ok ? r.worlds : null;
      why = r ? (r.ok ? null : r.message) : "Nothing says what this ship burns.";
    })();
    return () => (live = false);
  });
</script>

{#if ctx.session.inventory && ctx.session.seat.authority === "gm"}
  <section aria-label="Where it can refuel" data-refuel={craft.address}>
    <button type="button" class="fold" aria-expanded={open} data-refuel-open onclick={() => (open = !open)}>{open ? "Hide refuelling" : "Where can it refuel? ›"}</button>
    {#if open}
      {#if why}<p class="quiet" role="alert">{why}</p>
      {:else if !worlds}<p class="quiet">Matching its fuel to what each world holds…</p>
      {:else}
        {#if ways.length}
          {#if !all && places.length > REFUEL_SHORTLIST}<p class="quiet">The nearest {REFUEL_SHORTLIST} with what it burns:</p>{/if}
          <dl>{#each ways as w (w.how)}<dt>{w.how[0]?.toUpperCase()}{w.how.slice(1)}</dt><dd data-refuel-way>{w.worlds.map((x) => x.label).join(", ")}</dd>{/each}</dl>
          {#if places.length > REFUEL_SHORTLIST}<button type="button" class="fold" data-refuel-all onclick={() => (all = !all)}>{all ? "Only the nearest" : `All ${places.length} places ›`}</button>{/if}
          {#if ctx.lightRefuel}<button type="button" class="fold" aria-pressed={on} data-refuel-light onclick={() => ctx.lightRefuel?.(on ? null : craft.address)}>{on ? "Turn off the lights" : "Light them all up on the map ›"}</button>{/if}
        {:else}<p data-refuel-none>{name} can't refuel from any world here: {refuelWhyNot(worlds) ?? "nothing is known of them"}.</p>{/if}
        {#if dark.length}<p class="quiet" data-refuel-dark>Not known: {dark.map((x) => x.label).join(", ")}.</p>{/if}
      {/if}
    {/if}
  </section>
{/if}

<style>
  section {
    margin: 8px 0;
    padding: 0 18px;
    font-size: 14px;
  }
  .fold {
    min-height: 32px;
    margin-right: 12px;
    padding: 0;
    font: inherit;
    color: var(--sse-accent-ink);
    background: none;
    border: 0;
    cursor: pointer;
  }
  dl {
    margin: 4px 0;
  }
  dt {
    margin-top: 6px;
    color: var(--sse-ink-muted);
  }
  dd,
  p {
    margin: 2px 0;
  }
  .quiet {
    color: var(--sse-ink-muted);
    font-size: 13px;
  }
  @media (pointer: coarse) {
    .fold {
      min-height: 44px;
    }
  }
</style>
