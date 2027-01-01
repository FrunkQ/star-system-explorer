<!--
  A star or a galaxy pressed in the sky (Y5e, sky backdrop design section 4; the GM half of Y7): the one card for every
  view that draws the sky, the system's True and Land alike. It says what is known from the sky already drawn, the kept
  sky's own columns, which anyone can work out again from the place and the date: a name, its colour, how far, how long
  its light took (so it is seen as it was), how hot and bright a star is, a galaxy's shape; and whether the star is
  charted. Reading it keeps nothing: a star is uncharted until something is kept about it, by a GM's Catalogue here or,
  when sensors on Play screens come (the held crew-roles design), by a scan through the one collapse engine's keep. On the GM's seat a star can be catalogued (kernel `promote_star`: its numbers
  written to the record, so no later change to the fill rules moves it) and grown into a system to go to (kernel
  `adopt` from the star, as "Grow a system here" does on the home cell). Presentation only until a button is pressed.
-->
<script lang="ts">
  import { constant, say, starColour, starColourWord, systemShort, tempFromBV, SKY_BLUE, SKY_EYE, type KeptSky, type ViewSession } from "../../../ui-contract/src/index.ts";

  let {
    sky,
    hit,
    session,
    onclose,
    ongrown,
    body,
    onlook,
  }: {
    /** The sky as it was read; a world of this system needs none. */
    sky: KeptSky | null;
    hit: { kind: "star" | "galaxy" | "body"; i: number; x: number; y: number };
    /** A world or star of this system seen in the sky from the ground (renderer ground-worlds.ts), for kind "body". */
    body?: { id: string; name: string; star: boolean; distance_m: number; /** Half the angle it spans. */ radius_rad: number; /** The share of its face lit, 0 to 1. */ lit: number } | undefined;
    /** Make that body the selection (its own screens open from there). */
    onlook?: (id: string) => void;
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
  const an = (w: string) => (/^[aeiou]/.test(w) ? "An" : "A");
  const tenth = (x: number) => String(Math.round(x * 10) / 10).replace("-", "−");

  const star = $derived.by(() => {
    if (hit.kind !== "star") return null;
    const p = sky?.points;
    if (!p) return null;
    const i = hit.i;
    const V = p.mag[SKY_EYE]?.[i];
    const B = p.mag[SKY_BLUE]?.[i];
    const bv = V !== undefined && B !== undefined ? B - V : undefined;
    const t = p.teff_k[i]!;
    return {
      address: p.address[i]!,
      mag: V,
      bv,
      colour: starColourWord(t),
      // The swatch is the colour drawn, from its B − V as seen through its dust; the word is the star's own.
      swatch: starColour(bv !== undefined ? tempFromBV(bv) : t),
      far: say(p.light_time_yr[i]! * LY_M, "length", { class: "neighbourhood" }).text,
      ago: say(p.light_time_yr[i]! * YR_S, "time").text,
      teff: say(p.teff_k[i]!, "temperature", { class: "star" }).text,
      light: say(p.luminosity_lsun[i]! * L_SUN_W, "power", { class: "star", what: "light" }).text,
      double: !!p.double[i],
      pinned: !!p.pinned[i],
    };
  });
  const galaxy = $derived.by(() => {
    const g = sky?.galaxies;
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

  const world = $derived.by(() => {
    if (hit.kind !== "body" || !body) return null;
    return {
      far: say(body.distance_m, "length").text,
      size: say(2 * body.radius_rad, "angle").text,
      lit: Math.round(body.lit * 100),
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
    if (sky) sky.points.pinned[hit.i] = 1;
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

<aside class="sky-card" style="left: {hit.x}px; top: {hit.y}px" data-sky-card={hit.kind} data-sky-address={star?.address ?? galaxy?.address ?? body?.id ?? ""}>
  <button type="button" class="x" aria-label="Close" onclick={onclose}>×</button>
  {#if star}
    <b>{systemShort(star.address)}</b>
    <p data-sky-star-colour={star.colour.word}>
      <span class="swatch" style:background={star.swatch} aria-hidden="true"></span>
      {an(star.colour.word)} {star.colour.word} {star.colour.letter} star{star.double ? ", a double" : ""}, {star.far} away, so it is seen as it was {star.ago} ago. About {star.teff} and {star.light}.
      {#if star.mag !== undefined}Magnitude {tenth(star.mag)} from here{star.bv !== undefined ? `, colour index B − V ${tenth(star.bv)}` : ""}.{/if}
    </p>
    {#if star.pinned || catalogued}<p class="muted" data-sky-charted="catalogued">Catalogued: it keeps these numbers.</p>
    {:else}<p class="muted" data-sky-charted="uncharted">Uncharted: nothing about it is kept.</p>{/if}
    {#if gm}
      <div class="row">
        {#if !star.pinned && !catalogued}<button type="button" disabled={busy} onclick={() => catalogue(star.address)} data-sky-catalogue>Catalogue</button>{/if}
        <button type="button" disabled={busy} onclick={() => goThere(star.address)} data-sky-go>Go there</button>
      </div>
    {/if}
  {:else if world && body}
    <b>{body.name}</b>
    <p>
      {body.star ? "A star of this system" : "A world of this system"}, {world.far} away, {world.size} across from here{body.star ? "" : `, ${world.lit}% of its face lit`}.
    </p>
    {#if onlook}<div class="row"><button type="button" onclick={() => onlook?.(body.id)} data-sky-look>Select {body.name}</button></div>{/if}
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
  .swatch {
    display: inline-block;
    width: 0.8em;
    height: 0.8em;
    border-radius: 50%;
    vertical-align: -0.05em;
    margin-right: 0.3em;
    box-shadow: 0 0 0 1px var(--sse-frame-line);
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
