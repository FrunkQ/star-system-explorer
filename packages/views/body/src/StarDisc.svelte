<!--
  A star on the Body screen (R5a): its photosphere in its own colour, darkened
  to the limb, with spots where its activity cycle puts them, or its corona in
  X-rays. Facts from the kernel: temperature, radius and mass from the system,
  activity (spin, spots, cycle, X-rays, flares, surface convection) from read_activity.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { constant, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import { cycleActivity, drawCorona, narrateCorona, churningGranules, coronaScaleHeight, CORONA_K, cycleOf, drawStar, flaresAt, flareWhiteLight, limbLumps, narrateLumps, carriedStar, keepStar, keptStar, patchContrast, patchRadiusDeg, readLiveStar, STAR_SETTLE_MS, starGiven, starKey, GRANULE_DT, granulesShow, narrateGranules, narrateStar, SPOT_DELTA_K, spotsOf, regionShare, STAR_REFERENCES, beatPoints, pulseLine, type Convection, type LiveStar, type StarDraw, type StarReader } from "../../../renderer/src/index.ts";

  // `bare` draws the disc alone, in the `light` given (the body card's picture); the Body screen adds the facts and switch.
  let { ctx, scene, address, label, size, bare = false, light = "visible" }: { ctx: ViewContext; scene: SystemScene; address: string; label: string; size: number; bare?: boolean; light?: StarDraw["light"] } = $props();

  let got = $state<LiveStar | null>(null);
  let failed = $state<string | null>(null);
  // The light it is drawn in comes from the one Lens (the view controls), on the Body screen and the card alike.
  const band = $derived<StarDraw["light"]>(light);
  let turn = $state(0);
  /** The disc hidden, as a world in front or a coronagraph hides it, so the visible corona shows (VP-S3). */
  let hidden = $state(false);
  let canvas = $state<HTMLCanvasElement | undefined>();

  // The star as the kernel has it (live-star.ts, shared with the system view's True star).
  // Read again only when the star or its system changes, by value: the scene object is remade on every clock tick
  // and edit, and clearing the star on each one flashed the picture and the card under it between two sizes
  // (recording of 2 Dec 2026). A re-read of the same star keeps the last picture until the new one is in.
  // In a look ahead it is the star at the date shown, read once the slider rests.
  const sysKey = $derived(scene.system);
  const thenKey = $derived(scene.star_then?.address === address ? starKey(scene.system, address, starGiven(scene, address)) : "");
  let shownKey = "";
  $effect(() => {
    const a = address;
    const sys = sysKey;
    const k = thenKey || `${sys}|${a}`;
    const given = thenKey ? untrack(() => starGiven(scene, a)) : {};
    const have = thenKey ? keptStar(k) : undefined;
    if (have !== undefined) {
      shownKey = k;
      if (typeof have === "string") (failed = have), (got = null);
      else (got = have), (failed = null);
      return;
    }
    if (k !== shownKey) {
      // From one age of a look ahead to the next it keeps the surface of the age beside it until its own is read.
      const carried = thenKey ? carriedStar(untrack(() => got), a, given) : null;
      got = carried?.activity.convection || carried?.activity.regime ? carried : null;
      failed = null;
    }
    let live = true;
    const read = () =>
      void readLiveStar(ctx.session as unknown as StarReader, sys, a, given).then((r) => {
        if (thenKey) keepStar(k, r);
        if (!live) return;
        shownKey = k;
        if (typeof r === "string") (failed = r), (got = null);
        else (got = r), (failed = null);
      });
    const wait = thenKey ? setTimeout(read, STAR_SETTLE_MS) : void read();
    return () => {
      live = false;
      clearTimeout(wait);
    };
  });

  const cyc = $derived(got ? cycleOf(got) : null);
  const coverage = $derived(Number(got?.moment.spot_coverage ?? 0));
  // Its active regions' spots at its present (SG7), from the kernel.
  const spots = $derived(got ? spotsOf(got) : []);
  // The regions with spots now, and their mean distance from the equator.
  const live = $derived(got?.regions ? got.regions.regions.filter((g) => regionShare(g, got!.age_s) > 0) : []);
  const pairs = $derived(live.length);
  const belt = $derived(live.length ? Math.round(live.reduce((a, g) => a + Math.abs(g.lat_deg), 0) / live.length) : null);
  const H = $derived(got ? coronaScaleHeight(got.mass, got.radius) : 0.1);
  const now = $derived(got?.age_s ?? 0);
  const active = $derived(got ? flaresAt(got, spots, now) : []);
  const next = $derived((got?.flares ?? []).filter((f) => f.at_s > now).sort((x, y) => x.at_s - y.at_s).slice(0, 5));
  // Granules: the kernel's cells, drawn when each is at least a few pixels wide on this disc. A generation of cells
  // lives granule_lifetime_s, so the picture shows the generation alive at the star's present moment.
  const conv = $derived((got?.activity.convection ?? null) as unknown as Convection | null);
  const discPx = $derived(Math.round(size * Math.min(2, typeof devicePixelRatio === "number" ? devicePixelRatio : 1) * 0.92));
  // Cells as the True view draws them (star-churn.ts), held at the star's present: each at its own age in its life.
  const granules = $derived(conv && granulesShow(conv.granules_across, discPx) ? churningGranules(address, conv.granules_across, now, conv.granule_lifetime_s) : null);
  // The limb lifted by the cells by the kernel's scale height: lumpy on a red supergiant, round on the Sun.
  const lumps = $derived(got ? limbLumps(conv, got.radius) : 0);
  const spin_days = $derived(Number(got?.activity.rotation_period_s ?? 0) / constant("day"));

  $effect(() => {
    const c = canvas;
    const g = got;
    if (!c || !g) return;
    const n = Math.round(size * Math.min(2, typeof devicePixelRatio === "number" ? devicePixelRatio : 1));
    c.width = c.height = n;
    const x = c.getContext("2d")!;
    const img = x.createImageData(n, n);
    if (hidden && band === "visible") {
      drawCorona(img, g, 0.3);
      x.putImageData(img, 0, 0);
      return;
    }
    drawStar(img, { teff_k: g.teff, left: g.left, spots, lon_deg: turn, lat_deg: 7, light: band, corona_h: H, flares: active.map(({ lat_deg, lon_deg, strength, flare }) => {
        // The kernel's white-light patch (star-events.ts): its own area and temperature, at its strength now over its peak.
        const wl = flareWhiteLight(flare);
        const k = (strength * Math.max(1, Number(g.moment.xray_w))) / Math.max(1, flare.peak_w);
        return { lat_deg, lon_deg, strength, ...(wl ? { patch: { radius_deg: patchRadiusDeg(wl.area_m2, g.radius), contrast: patchContrast(wl.t_k, g.teff), k } } : {}) };
      }), granules, lumps, haze: lumps }, band === "visible" ? 0.92 : 0.6);
    x.putImageData(img, 0, 0);
  });

  const pow = (w: number) => `${(w / 1e20).toPrecision(2)} × 10²⁰ W`;
  const when = (s: number) => {
    const d = (s - now) / constant("day");
    return d < 1 ? `in ${Math.round(d * 24)} h` : `in ${Math.round(d)} days`;
  };
  function key(e: KeyboardEvent) {
    if (e.key === "ArrowLeft") turn = (turn + 350) % 360;
    else if (e.key === "ArrowRight") turn = (turn + 10) % 360;
    else return;
    e.preventDefault();
  }
</script>

<div class="star" data-star={bare ? undefined : ""} data-star-picture={bare ? "" : undefined}>
  {#if failed || !got}
    <!-- The picture's own size is kept while it is read, so the card below does not jump when it arrives. -->
    <p class="note" class:held={bare} style={bare ? `width:${size}px;height:${size}px` : undefined}>{failed ?? `Reading ${label}'s activity from the kernel…`}</p>
  {:else}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (a turnable star: arrow keys) -->
    <div class="disc" tabindex="0" role="img" aria-label={narrateStar(label, got.teff, spots.length, coverage, String(got.activity.regime), band)} onkeydown={key} data-band={band} data-spots={spots.length} data-granules={granules ? granules.n : 0}>
      <canvas bind:this={canvas} style={`width:${size}px;height:${size}px`}></canvas>
    </div>
    {#if !bare}<dl class="facts">
      <dt>View</dt>
      <dd>
        <span class="lens-words" data-star-lens={band}>{band === "visible" ? "Visible" : "X-ray"} (Lens, in the view controls)</span>
        {#if band === "visible"}<button class="hide" aria-pressed={hidden} onclick={() => (hidden = !hidden)} data-hide-disc>Hide the disc</button>{/if}
        <small data-corona-words={hidden && band === "visible" ? "yes" : "no"}>{band === "visible" ? (hidden ? narrateCorona(cycleActivity(got), !!cyc) : "Actual colour") : "Mapped colour: X-rays have no colour; brightness is the corona's emission measure on a log scale"}</small>
      </dd>
      <dt>Surface</dt>
      <dd>{Math.round(got.teff).toLocaleString("en-GB")} K, darker towards the limb (grey atmosphere)</dd>
      <dt>Granules</dt>
      <dd data-granule-words>{narrateGranules(conv, discPx)}{granules && narrateLumps(lumps, discPx) ? ` ${narrateLumps(lumps, discPx)}` : ""}</dd>
      {#if got.pulse?.modes.length}
        {@const beat = beatPoints(got.pulse.modes[0]!, 120, 36)}
        <dt>Pulsating</dt>
        <dd data-pulse>
          {pulseLine(got.pulse)}{got.pulse.label ? ` (${got.pulse.label})` : ""}
          <svg class="beat" viewBox="0 0 120 36" width="120" height="36" role="img" aria-label="One beat: its light (solid) and its size (dashed), out of step by a quarter beat"><polyline class="light" points={beat.light} /><polyline class="size" points={beat.radius} /></svg>
          <small>{got.pulse.why.join(" ")} Solid: light; dashed: size.</small>
        </dd>
      {/if}
      <dt>Activity</dt>
      <dd data-regime>{got.activity.regime}{spin_days ? `, turning every ${spin_days.toFixed(1)} days (${got.activity.rotation_from})` : ""}</dd>
      <dt>Spots</dt>
      <dd data-spot-words>{spots.length ? `${spots.length} covering ${(coverage * 100).toFixed(coverage < 0.01 ? 2 : 1)}%${belt === null ? "" : `, in ${pairs} active region${pairs === 1 ? "" : "s"} about ${belt}° from the equator`}${cyc ? `, ${Math.round(cyc.phase * 100)}% through the cycle` : " (no clean cycle)"}` : "None"}</dd>
      <dt>X-rays</dt>
      <dd>{pow(Number(got.moment.xray_w))}; corona scale height {(H * got.radius / 1e6).toFixed(0)} thousand km at {(CORONA_K / 1e6).toFixed(1)} MK</dd>
      <dt>Flares</dt>
      <dd data-flares>
        {#if active.length}<strong>Flaring now.</strong>{/if}
        {#if next.length}
          Next above 10²⁴ J: {next.map((f) => `${when(f.at_s)} (${(f.energy_j / 1e24).toPrecision(2)} × 10²⁴ J)`).join(", ")}.
        {:else}
          None above 10²⁴ J in the coming year.
        {/if}
      </dd>
      <dt>Why</dt>
      <dd class="why">Spots are the kernel's active regions, each a pair of opposite sign, placed by the cycle (Spörer's law) and tilted by Joy's law; spots are {SPOT_DELTA_K} K cooler; the corona is taken at {(CORONA_K / 1e6).toFixed(1)} MK; granule cells are placed from the star (the kernel gives their size and life) with a temperature spread of {(GRANULE_DT * 100).toFixed(1)}%, set from the Sun's measured contrast. Turn with the arrow keys. Sources: {STAR_REFERENCES.map((r) => r.text.split(".")[0]).join("; ")}.</dd>
    </dl>{/if}
  {/if}
</div>

<style>
  .star {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    align-items: flex-start;
  }
  canvas {
    max-width: 100%;
    display: block;
  }
  .disc {
    max-width: 100%;
    border-radius: 50%;
  }
  .disc:focus-visible {
    outline: 2px solid var(--sse-accent);
    outline-offset: 4px;
  }
  .beat {
    display: block;
    margin: 4px 0 2px;
  }
  .beat polyline {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 1.2;
  }
  .beat .size {
    stroke: var(--sse-ink-muted);
    stroke-dasharray: 3 2;
  }
  .facts {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 4px 12px;
    font-size: 13px;
    margin: 0;
    max-width: 380px;
  }
  dt {
    color: var(--sse-ink-muted);
  }
  dd {
    margin: 0;
  }
  .lens-words {
    font-size: 12px;
  }
  .hide {
    font: inherit;
    font-size: 12px;
    background: none;
    color: var(--sse-ink);
    border: 1px solid var(--sse-line);
    padding: 1px 8px;
    cursor: pointer;
  }
  .hide {
    margin-left: 6px;
  }
  .hide[aria-pressed="true"] {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  small,
  .why {
    color: var(--sse-ink-muted);
    font-size: 12px;
    display: block;
  }
  .note {
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  .note.held {
    max-width: 100%;
    margin: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
  }
</style>
