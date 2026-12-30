<!--
  A base already standing, its blocks moved about on its card (BM1): the same floor plan the maker uses, over the base's
  own build or a copy of the design it was built to. Kept when asked, as one change that Undo takes back.
-->
<script lang="ts">
  import { buildOfPlan, planOfBuild, restyled, type BasePlan, type BuildRecipe } from "../../../renderer/src/index.ts";
  import type { PartsPalette } from "../../../ui-contract/src/index.ts";
  import FloorPlan from "./FloorPlan.svelte";
  import type { StandsApart } from "./put-base.ts";

  let { build, palette, said = null, mine = [], onkeep }: { build: BuildRecipe; palette: PartsPalette; said?: string | null; /** Its pit and its tip. */ mine?: StandsApart[]; onkeep: (b: BuildRecipe) => Promise<boolean> } = $props();
  const first = $derived(planOfBuild(build, palette));
  let changed = $state.raw<BasePlan | null>(null);
  let busy = $state(false);
  const plan = $derived(changed ?? first);
  const styles = $derived(palette.room_styles ?? []);
  const style = $derived(styles.find((s) => s.id === plan?.rooms[0]?.style) ?? null);
  async function keep() {
    if (!changed) return;
    busy = true;
    if (await onkeep({ ...build, ...buildOfPlan(changed, palette) })) changed = null;
    busy = false;
  }
</script>

{#if plan}
  <section data-base-blocks>
    <div class="row">
      <label>Look
        <select value={style?.id ?? ""} onchange={(e) => { const to = styles.find((s) => s.id === e.currentTarget.value); if (to) changed = restyled(plan, style, to); }} data-blocks-style>
          {#if !style}<option value="">As it was built</option>{/if}
          {#each styles as s (s.id)}<option value={s.id} title={s.about}>{s.name}</option>{/each}
        </select>
      </label>
      <button type="button" disabled={!changed || busy} onclick={keep} data-blocks-keep>{busy ? "Keeping…" : "Keep these changes"}</button>
      {#if changed}<button type="button" class="quiet" onclick={() => (changed = null)}>Put it back</button>{/if}
    </div>
    {#if said && !changed}<p aria-live="polite" data-blocks-said>{said}</p>{/if}
    <FloorPlan {plan} {palette} {style} beyond={mine} onchange={(p) => (changed = p)} />
  </section>
{/if}

<style>
  p {
    margin: 0;
  }
  section {
    display: grid;
    gap: 8px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }
  button {
    background: transparent;
    border: 1px solid var(--sse-line);
    border-radius: 4px;
    color: var(--sse-ink);
    padding: 3px 9px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .quiet {
    border-color: transparent;
    color: var(--sse-ink-muted);
  }
</style>
