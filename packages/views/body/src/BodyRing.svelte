<!--
  A ringed world's ring, edge to edge (RB3b, first step; ring and belt editing design sections 4.2 and 7): the
  editing grammar's Profile part, fed the kernel's whole ring (`ring_structure`, the same ask True draws from), its
  moons as the sculptors. Read-only for now: a kept shape needs the ring's zones as authored fields the kernel reads
  (RB1), so nothing here can write yet and the part says what it shows rather than offering edits it could not keep.

  Desks: Explore and Build read it; Run shows it on the GM's seat only (players never see the ring's workings).
-->
<script lang="ts">
  import { untrack } from "svelte";
  import type { Depth, RingStructure, SystemScene, ViewSession } from "../../../ui-contract/src/index.ts";
  import { fromSystemScene } from "../../system-3d/src/bodies.ts";
  import { ringAskFor, sculptorsOf } from "../../system-3d/src/ring-read.ts";
  import Profile from "../../editing/src/Profile.svelte";

  let { session, scene, address, label, depth = "science" }: { session: ViewSession; scene: SystemScene; address: string; label: string; depth?: Depth } = $props();

  /** Enough samples for the profile strip under the axis (True asks for more, to draw wave crests). */
  const SAMPLES = 2048;
  const gm = untrack(() => session.seat.authority === "gm");
  const bodies = $derived(fromSystemScene(scene, () => null as never));
  const ask = $derived(ringAskFor(bodies, address, SAMPLES));
  let ring = $state.raw<RingStructure | null>(null);
  let failed = $state<string | null>(null);
  $effect(() => {
    const a = ask;
    ring = null;
    failed = null;
    if (!a || !gm) return;
    let live = true;
    void session.ringStructure(a as never).then((r) => {
      if (!live) return;
      if (r.ok) ring = r.ring as unknown as RingStructure;
      else failed = r.message;
    });
    return () => {
      live = false;
    };
  });
</script>

{#if gm && ask}
  <section class="ring" data-ring-profile={address} aria-label="{label}'s ring">
    <h3>{label}'s ring</h3>
    {#if ring}
      <Profile {ring} sculptors={sculptorsOf(bodies, address)} parent={label} {depth} editable={false} />
    {:else if failed}
      <p class="note">The ring could not be worked out: {failed}</p>
    {:else}
      <p class="note">Working out the ring…</p>
    {/if}
  </section>
{/if}

<style>
  .ring {
    margin-top: 0.75rem;
  }
  h3 {
    font-size: 0.95rem;
    margin: 0 0 0.4rem;
  }
  .note {
    opacity: 0.75;
    font-size: 0.85rem;
  }
</style>
