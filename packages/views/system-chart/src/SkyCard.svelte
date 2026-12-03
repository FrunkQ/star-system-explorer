<!--
  A star or a galaxy pressed in the sky behind True (Y5e, sky backdrop design section 4; the GM half of Y7). Its card
  says what it is from the kept sky's own columns: how far, how long its light took (so it is seen as it was), how hot
  and bright a star is, a galaxy's shape. On the GM's seat a star can be catalogued (kernel `promote_star`: its numbers
  written to the record, so no later change to the fill rules moves it) and grown into a system to go to (kernel
  `adopt` from the star, as "Grow a system here" does on the home cell). Presentation only until a button is pressed.
-->
<script lang="ts">
  import { constant, say, systemShort, SKY_BLUE, SKY_EYE, type KeptSky, type ViewSession } from "../../../ui-contract/src/index.ts";

  let {
    sky,
    hit,
    session,
    onclose,
    ongrown,
  }: {
    sky: KeptSky;
    hit: { kind: "star" | "galaxy"; i: number; x: number; y: number };
    session: ViewSession;
    onclose: () => void;
    /** A star grown into a system: the shell lists it and opens it. */
    ongrown?: (system: string, title: string, note: string, state_hash: string) => void;
  } = $props();

  // The sheet's own figures (ui-contract sheet.ts), read once.
  const LY_M = constant("ly");
  const MPC_M = constant("pc") * 1e6;
  const YR_S = constant("yr_julian");
  const L_SUN_W = constant("L_sun");
  const gm = $derived(session.seat.authority === "gm");
  const tenth = (x: number) => String(Math.round(x * 10) / 10).replace("-", "−");

  const star = $derived.by(() => {
    if (hit.kind !== "star") return null;
    const p = sky.points;
    const i = hit.i;
    const V = p.mag[SKY_EYE]?.[i];
    const B = p.mag[SKY_BLUE]?.[i];
    return {
      address: p.address[i]!,
      mag: V,
      bv: V !== undefined && B !== undefined ? B - V : undefined,
      far: say(p.light_time_yr[i]! * LY_M, "length", { class: "neighbourhood" }).text,
      ago: say(p.light_time_yr[i]! * YR_S, "time").text,
      teff: say(p.teff_k[i]!, "temperature", { class: "star" }).text,
      light: say(p.luminosity_lsun[i]! * L_SUN_W, "power", { class: "star", what: "light" }).text,
      double: !!p.double[i],
      pinned: !!p.pinned[i],
    };
  });
  const galaxy = $derived.by(() => {
    const g = sky.galaxies;
    if (hit.kind !== "galaxy" || !g) return null;
    const i = hit.i;
    return {
      address: g.address[i]!,
      mag: g.mag[SKY_EYE]?.[i],
      far: say(g.distance_mpc[i]! * MPC_M, "length", { class: "galaxy" }).text,
      ago: say(g.lookback_myr[i]! * 1e6 * YR_S, "time").text,
      size: say((2 * g.half_light_arcmin[i]! * Math.PI) / (180 * 60), "angle").text,
      shape: g.morphology[i]!.replace(/_/g, " ").toLowerCase(),
    };
  });

  let busy = $state(false);
  let said = $state<string | null>(null);
  let catalogued = $state(false);
  async function catalogue(address: string) {
    busy = true;
    const r = await session.promoteStar(address);
    busy = false;
    if (!r.ok) return void (said = r.message);
    // The kept sky is the session's copy: mark the star here too, so its card says so without a new read.
    sky.points.pinned[hit.i] = 1;
    catalogued = true;
    said = "Catalogued: its numbers are in the record now, and stay as they are.";
  }
  async function goThere(address: string) {
    busy = true;
    said = null;
    // The seed is the star's own address, so growing the same star in another campaign gives the same system.
    const r = await session.adopt({ formation: { seed: address, from_star: address } });
    busy = false;
    if (!r.ok) return void (said = r.code === "already_adopted" ? "This star is already a system in the campaign: open it from Your systems." : r.message);
    const sys = r.result.systems[0] ?? address;
    ongrown?.(sys, systemShort(address), `${systemShort(address)} is now a system in the campaign, grown from its own birth: ${r.result.facts} facts.`, r.result.state_hash);
  }
</script>

<aside class="sky-card" style="left: {hit.x}px; top: {hit.y}px" data-sky-card={hit.kind} data-sky-address={star?.address ?? galaxy?.address ?? ""}>
  <button type="button" class="x" aria-label="Close" onclick={onclose}>×</button>
  {#if star}
    <b>{systemShort(star.address)}</b>
    <p>
      A star {star.far} away, so it is seen as it was {star.ago} ago. About {star.teff} and {star.light}{star.double ? ", a double" : ""}.
      {#if star.mag !== undefined}Magnitude {tenth(star.mag)} from here{star.bv !== undefined ? `, colour index B − V ${tenth(star.bv)}` : ""}.{/if}
    </p>
    {#if star.pinned || catalogued}<p class="muted">Catalogued: it keeps these numbers.</p>{/if}
    {#if gm}
      <div class="row">
        {#if !star.pinned && !catalogued}<button type="button" disabled={busy} onclick={() => catalogue(star.address)} data-sky-catalogue>Catalogue</button>{/if}
        <button type="button" disabled={busy} onclick={() => goThere(star.address)} data-sky-go>Go there</button>
      </div>
    {/if}
  {:else if galaxy}
    <b>A galaxy</b>
    <p>
      {galaxy.shape ? `A ${galaxy.shape} galaxy` : "A galaxy"} {galaxy.far} away: its light left it {galaxy.ago} ago. About {galaxy.size} across where half its light lies{galaxy.mag !== undefined ? `; magnitude ${tenth(galaxy.mag)} from here` : ""}.
    </p>
    <p class="muted">A galaxy is a place to look at from here; there is no going there yet.</p>
  {/if}
  {#if said}<p class="note" data-sky-said>{said}</p>{/if}
</aside>

<style>
  .sky-card {
    position: absolute;
    z-index: 4;
    transform: translate(12px, 12px);
    max-width: 22rem;
    padding: 0.6rem 0.75rem;
    background: var(--sse-panel-ground);
    color: var(--sse-panel-ink);
    border: var(--sse-frame-width) solid var(--sse-frame-line);
    box-shadow: 3px 3px 0 var(--sse-frame-line);
    font-size: 0.9em;
  }
  .sky-card p {
    margin: 0.35rem 0 0;
  }
  .muted,
  .note {
    color: var(--sse-ink-muted);
  }
  .row {
    display: flex;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }
  .x {
    float: right;
    background: none;
    border: 0;
    cursor: pointer;
    font-size: 1.1em;
    line-height: 1;
    color: inherit;
  }
</style>
