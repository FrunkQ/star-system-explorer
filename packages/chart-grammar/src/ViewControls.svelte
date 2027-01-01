<!-- The standard view controls (interface style rule 12): View style (Chart 2D or 3D, True, Wireframe), Seen from (Above,
     Tilted, Edge-on, Free) and Scale (Readable, Real), the same words in the same order on every diagram, for every
     seat. Options a view or this device cannot do stay in place, quiet, with the reason as their title. Free shows how
     it is worked.
     How the picture is taken (the camera, the sensor, the lens, the HUD list and the shutter) is the camera bar
     (CameraBar.svelte, CB1; Alex 11 Dec 2026: "camera controls should be everywhere"), one bar at every level and in
     every style. The stage draws it at the foot of the view; anywhere else (a ship's plans, the formation replay) it
     sits under these controls (`bar`), and a postcard's own controls are the bar with no shutter (`only: "show"`).
     The Show fold that once held HUD, Lens and the camera is gone: they are all on the bar. -->
<script lang="ts">
  import Segmented from "./Segmented.svelte";
  import CameraBar from "./CameraBar.svelte";
  import { COMPOSITE, FREE_HINT, VIEW_BAND_WORDS, compositeLegend, lensBand, pickScale, pickSeen, pickStyle, viewOptions, WIRE_DETAILS, type BandLimits, type CameraMetered, type CameraPart, type ViewScale, type SeenFrom, type ViewChoice, type ViewControlsSpec, type ViewStyle } from "../../ui-contract/src/index.ts";

  // `only: "show"`: just how the picture is seen, for a place that keeps the style, the side it is seen from and the
  // scale fixed (a postcard, design 8.5: its lens, HUD and sky change).
  // `metered`: what the view's camera meter last read (camera.ts), so the camera's dials show the values in use.
  // `bar`: "inline" draws the camera bar under these controls; "none" leaves it to the page (the stage draws its own).
  let {
    spec,
    choice,
    onchange,
    compact = false,
    limits = {},
    only,
    metered = null,
    bar = "inline",
    seat = null,
    zoom = null,
    onzoom,
    ontake,
  }: {
    spec: ViewControlsSpec;
    choice: ViewChoice;
    onchange: (c: ViewChoice) => void;
    compact?: boolean;
    limits?: BandLimits;
    /** "show": the camera bar alone (a postcard). "style", "seen", "scale": that one field, for the frame's chip tray. */
    only?: "show" | "style" | "seen" | "scale";
    metered?: CameraMetered | null;
    bar?: "inline" | "none";
    seat?: { parts?: readonly CameraPart[]; sensors?: number } | null;
    zoom?: { mm: number } | null;
    onzoom?: (mm: number) => void;
    ontake?: () => string | null | void;
  } = $props();
  const o = $derived(viewOptions(spec, choice, limits));
  const legend = $derived(o.composite ? compositeLegend({ layers: o.layers }, VIEW_BAND_WORDS) : null);
</script>

{#if only === "show"}
  <div class="vc show-only" data-view-controls data-show-only data-hud={o.shown.hud ? "on" : "off"} data-show-sky={o.shown.sky ? "on" : "off"} data-view-lens={o.lens.id} role="group" aria-label="Show: overview and light">
    <CameraBar {spec} {choice} {onchange} {metered} {limits} {seat} opens="down" />
  </div>
{:else}
<div class="vc" class:compact data-view-controls data-style={o.shown.style} data-chart-face={o.chartFace ?? ""} data-wire={o.shown.wire} data-seen={o.shown.seen} data-scale={o.shown.scale} data-hud={o.shown.hud ? "on" : "off"} data-show-sky={o.shown.sky ? "on" : "off"} data-band={o.composite ? COMPOSITE : o.shown.band} data-view-lens={o.lens.id} data-lens-band={lensBand(o.lens)} data-lens-step={o.step ?? ""} data-exposure={o.shown.exposure} data-ev={o.shown.ev} data-camera={o.shown.camera.mode} data-relief={o.shown.relief} data-layers={o.layers.map((l) => l.band).join(" ")}>
  {#if !only || only === "style"}<div class="field">
    <span class="k" aria-hidden="true">View style</span>
    <Segmented label="View style" value={o.styleEntry} options={o.styles} onchange={(s: ViewStyle) => onchange(pickStyle(choice, s, o.shown.style, spec))} />
    {#if o.shown.wireDetail !== undefined && o.shown.style === "wireframe"}
      <label class="detail"><span>Detail</span>
        <input type="range" min="0" max={WIRE_DETAILS.length - 1} step="1" value={o.shown.wireDetail} aria-valuetext={WIRE_DETAILS[o.shown.wireDetail]!.says} data-wire-detail oninput={(e) => onchange({ ...choice, wireDetail: Number(e.currentTarget.value) })} />
        <span class="says">{WIRE_DETAILS[o.shown.wireDetail]!.says}</span></label>
    {/if}
  </div>{/if}
  {#if !only || only === "seen"}<div class="field">
    <span class="k" aria-hidden="true">Seen from</span>
    <Segmented label="Seen from" value={o.shown.seen} options={o.seen} onchange={(s: SeenFrom) => onchange(pickSeen(spec, choice, s))} />
  </div>{/if}
  {#if !only || only === "scale"}<div class="field">
    <span class="k" aria-hidden="true">Scale</span>
    <Segmented label="Scale" value={o.shown.scale} options={o.scales} onchange={(s: ViewScale) => onchange(pickScale(spec, choice, s))} />
  </div>{/if}
  {#if !only}
  {#if o.line}<p class="hint" data-lens-line data-step={o.step ?? ""}>{o.line}</p>{/if}
  {#if legend}<p class="legend" data-composite-legend data-mapped={legend.mapped ? "yes" : "no"}>{legend.text}</p>{/if}
  {#if o.shown.seen === "free" && o.turnable}<p class="hint" data-free-hint>{FREE_HINT}</p>{/if}
  {#if bar === "inline"}<div class="inline-bar"><CameraBar {spec} {choice} {onchange} {metered} {limits} {seat} {zoom} {onzoom} {ontake} opens="down" /></div>{/if}
  {/if}
</div>
{/if}

<style>
  .vc {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 6px 14px;
    max-width: 100%;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }
  .k {
    font-family: var(--sse-font-body);
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .detail {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 30px;
    font-size: 12.5px;
    color: var(--sse-ink-muted);
  }
  .detail input {
    flex: 1 1 8rem;
    min-width: 0;
    accent-color: var(--sse-accent);
  }
  .detail .says {
    min-width: 5em;
    color: var(--sse-ink);
  }
  .field :global(.seg) {
    background: var(--sse-ground-raised);
  }
  .field :global(.seg button) {
    height: 30px;
    padding: 0 10px;
    font-size: 12.5px;
  }
  .legend,
  .hint {
    flex-basis: 100%;
    margin: 0;
    font-size: 12px;
    color: var(--sse-ink-muted);
    max-width: 60ch;
  }
  .inline-bar {
    flex-basis: 100%;
    display: flex;
  }
  .show-only {
    display: flex;
  }
  /* A phone: the labels go, the rows stay, and the switches scroll sideways rather than wrap mid-word. */
  .compact .k {
    display: none;
  }
  @media (max-width: 760px) {
    .k {
      display: none;
    }
    .field :global(.seg) {
      overflow-x: auto;
      max-width: 100%;
    }
    .field :global(.seg button) {
      padding: 0 8px;
      flex: none;
    }
  }
</style>
