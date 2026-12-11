<!-- The standard view controls (interface style rule 12): View style (Chart, 3D, True, Wireframe), Seen from (Above,
     Tilted, Edge-on, Free), Scale (Readable, Real), HUD (Off, On: orbit lines, names and outlines) and Lens (LN1: Visible, Infrared,
     Ultraviolet, X-ray, Radio, Mag, Composite; press the lit one again for the next lens in that band), the same words in the same order on every diagram, for every seat. Options a view or this
     device cannot do stay in place, quiet, with the reason as their title. Free shows how it is worked.
     How often each is used decides where it sits (Alex, 23 Nov: "how often it is used, easy flow and newbie friendly"):
     View style, Seen from and Scale are a press away; HUD and Lens, changed far less, fold into one chip that always
     says what they are ("HUD on · Visible ▾") and opens the same two switches beside it. Sky (Alex, 4 Dec 2026: the
     background stars and galaxy glow on or off) sits beside the HUD in the same fold, where True draws the sky; it is
     the same control for the free camera and every other True view, never a copy, and a postcard keeps it.
     Composite (XO17, Alex 24 Nov: "everywhere"), the band switch's last entry, shows the last mix at once and opens a
     tick list under it: presets, the bands this view and seat can draw with their colours, at most two on a phone. -->
<script lang="ts">
  import Segmented from "./Segmented.svelte";
  import LensSwitch from "./LensSwitch.svelte";
  import CameraControls from "./CameraControls.svelte";
  import { opensFrom } from "./motion.ts";
  import { COMPOSITE, CAMERA_MODE_WORDS, COMPOSITE_WORD, FREE_HINT, VIEW_BAND_WORDS, compositeLegend, lensBand, pickScale, pickSeen, pickStyle, viewOptions, withField, withHudElement, hudElementTicked, type BandLimits, type BandPick, type ViewScale, type SeenFrom, type ViewChoice, type ViewControlsSpec, type ViewStyle, type CameraMetered, compWords, shutterWords } from "../../ui-contract/src/index.ts";

  // `only: "show"`: just the Show fold's switches, laid out open, for a place that keeps the style, the side it is seen
  // from and the scale fixed (a postcard, design 8.5: its lens, HUD and sky change, its camera never).
  // `metered`: what the view's camera meter last read (camera.ts), so the camera's dials show the values in use.
  let { spec, choice, onchange, compact = false, limits = {}, only, metered = null }: { spec: ViewControlsSpec; choice: ViewChoice; onchange: (c: ViewChoice) => void; compact?: boolean; limits?: BandLimits; only?: "show"; metered?: CameraMetered | null } = $props();
  const o = $derived(viewOptions(spec, choice, limits));
  const legend = $derived(o.composite ? compositeLegend({ layers: o.layers }, VIEW_BAND_WORDS) : null);
  // A band names its lens beside it where it has several ("Infrared: Thermal infrared"); Visible's first, the chart's
  // own colours or the eye, goes unsaid.
  const lensSaid = $derived.by(() => {
    if (o.composite) return `${COMPOSITE_WORD} (${o.layers.length})`;
    const word = VIEW_BAND_WORDS[o.shown.band];
    return o.lens.name === word || o.lens.id === "symbols" || o.lens.id === "eye" ? word : `${word}: ${o.lens.name}`;
  });
  // A single band closes the fold, as a menu does; Composite keeps it open on its tick list.
  const picked = (b: BandPick) => {
    if (b !== COMPOSITE) open = false;
  };
  const uid = $props.id();
  let open = $state(false);
  let chip = $state<HTMLButtonElement | null>(null);
  let fold = $state<HTMLDivElement | null>(null);
  // The chip says what the fold holds now: the HUD, the field when it is drawn, and in True the lens and the camera.
  const skyOffered = $derived(o.skies.some((x) => !x.unavailable));
  const summary = $derived([`HUD ${o.shown.hud ? "on" : "off"}`, skyOffered && !o.shown.sky ? "Sky off" : null, o.fieldOn ? "Field on" : null, o.lensOn && !o.fieldOn ? lensSaid : null, o.lensOn && o.shown.camera.mode === "manual" ? `Manual ${shutterWords(o.shown.camera.shutter_s)}` : o.lensOn && o.shown.camera.mode === "eye" ? CAMERA_MODE_WORDS.eye : o.lensOn && o.shown.camera.comp_ev !== 0 ? compWords(o.shown.camera.comp_ev) : null].filter(Boolean).join(" · "));
  // Auto's iris mark (Alex, 9 Dec 2026: "some sort of indication to show on the display that the iris is opening up
  // in auto mode"): how many stops brighter than a human eye Auto draws the scene, shown once it passes two (a night
  // side, a cave, deep in a cloud deck). Pressed, it shows the scene as the eye would see it.
  const overEye = $derived(o.lensOn && o.shown.camera.mode === "auto" && metered?.eye_scale && metered.eye_scale > 0 ? o.shown.camera.comp_ev + Math.log2(1 / metered.eye_scale) : null);
  const irisShown = $derived(overEye !== null && overEye > 2);
  const toEye = () => {
    const { camera: _c, shutter_s: _s, ...rest } = choice;
    onchange({ ...rest, camera: "eye" });
  };
  // A choice closes it, as a menu does; so does a press off it, or Escape, which gives the keyboard back to the chip.
  $effect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (fold && !fold.contains(e.target as Node)) open = false;
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      open = false;
      chip?.focus();
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc, true);
    };
  });
</script>

{#snippet showFields()}
    <div class="field">
      <span class="k" aria-hidden="true">HUD</span>
      <Segmented label="HUD" value={o.shown.hud ? "on" : "off"} options={o.huds} onchange={(v: "off" | "on") => ((open = false), onchange({ ...choice, hud: v === "on" }))} />
    </div>
    {#if spec.hudElements?.length}
      <!-- The HUD's elements (ship flight design 9.1): HUD on shows the ticked ones; the ticks are kept while it is off. -->
      <fieldset class="ticks" data-hud-elements class:dim={!o.shown.hud}>
        <legend class="k">HUD shows</legend>
        {#each spec.hudElements as e (e.id)}
          {@const can = e.can ?? true}
          <label class:quiet={can !== true} title={can === true ? e.says : can}>
            <input type="checkbox" data-hud-element={e.id} disabled={can !== true} checked={can === true && hudElementTicked(e, choice)} onchange={(ev) => onchange(withHudElement(choice, e.id, (ev.currentTarget as HTMLInputElement).checked, e.startsOff))} />
            {e.label}
          </label>
        {/each}
      </fieldset>
    {/if}
    {#if skyOffered}
      <div class="field" title="The background stars and the galaxy's glow behind the picture">
        <span class="k" aria-hidden="true">Sky</span>
        <Segmented label="Sky" value={o.shown.sky ? "on" : "off"} options={o.skies} onchange={(v: "off" | "on") => ((open = false), onchange({ ...choice, sky: v === "on" }))} />
      </div>
    {/if}
    {#if o.fields.some((f) => !f.unavailable && f.value === "on")}
      <div class="field">
        <span class="k" aria-hidden="true">Field</span>
        <Segmented label="Field" value={o.fieldOn ? "on" : "off"} options={o.fields} onchange={(v: "off" | "on") => ((open = false), onchange(withField(choice, v === "on")))} />
      </div>
    {/if}
    {#if o.lensOn}
      <LensSwitch {spec} {choice} {onchange} {limits} onpicked={picked} />
      {#if o.line}<p class="hint" data-lens-line data-step={o.step ?? ""}>{o.line}</p>{/if}
      <CameraControls {choice} set={o.shown.camera} {metered} {onchange} />
      {#if o.reliefOn}
        <div class="field">
          <span class="k" aria-hidden="true">Relief</span>
          <Segmented label="Relief" value={String(o.shown.relief)} options={o.reliefs} onchange={(v: string) => onchange({ ...choice, relief: Number(v) })} />
        </div>
      {/if}
    {/if}
{/snippet}

{#if only === "show"}
  <div class="vc show-only" data-view-controls data-show-only data-hud={o.shown.hud ? "on" : "off"} data-show-sky={o.shown.sky ? "on" : "off"} data-view-lens={o.lens.id} role="group" aria-label="Show: overview and light">
    {@render showFields()}
  </div>
{:else}
<div class="vc" class:compact data-view-controls data-style={o.shown.style} data-wire={o.shown.wire} data-seen={o.shown.seen} data-scale={o.shown.scale} data-hud={o.shown.hud ? "on" : "off"} data-show-sky={o.shown.sky ? "on" : "off"} data-band={o.composite ? COMPOSITE : o.shown.band} data-view-lens={o.lens.id} data-lens-band={lensBand(o.lens)} data-lens-step={o.step ?? ""} data-exposure={o.shown.exposure} data-ev={o.shown.ev} data-camera={o.shown.camera.mode} data-relief={o.shown.relief} data-layers={o.layers.map((l) => l.band).join(" ")}>
  <div class="field">
    <span class="k" aria-hidden="true">View style</span>
    <Segmented label="View style" value={o.shown.style} options={o.styles} onchange={(s: ViewStyle) => onchange(pickStyle(choice, s, o.shown.style, spec))} />
  </div>
  <div class="field">
    <span class="k" aria-hidden="true">Seen from</span>
    <Segmented label="Seen from" value={o.shown.seen} options={o.seen} onchange={(s: SeenFrom) => onchange(pickSeen(spec, choice, s))} />
  </div>
  <div class="field">
    <span class="k" aria-hidden="true">Scale</span>
    <Segmented label="Scale" value={o.shown.scale} options={o.scales} onchange={(s: ViewScale) => onchange(pickScale(spec, choice, s))} />
  </div>
  <div class="field fold" bind:this={fold}>
    <span class="k" aria-hidden="true">Show</span>
    <button type="button" class="chip" bind:this={chip} aria-expanded={open} aria-controls="{uid}-more" data-view-more title={o.lensOn ? "HUD and Lens: the overview drawn over the view, and how it is seen" : "HUD: the overview drawn over the view (the Lens is in True)"} onclick={() => (open = !open)}>{summary} <span aria-hidden="true">▾</span></button>
    {#if open}
      <div class="pop" id="{uid}-more" role="group" aria-label="Show: overview and light" use:opensFrom={() => chip}>
        {@render showFields()}
      </div>
    {/if}
  </div>
  {#if irisShown && overEye !== null}
    <button type="button" class="iris" data-iris-mark data-over-eye={Math.round(overEye)} title="Auto is opening the camera up to make this readable. Press to see it as a human eye would." onclick={toEye}>
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" stroke-width="1.5" /><circle cx="10" cy="10" r={Math.min(7.5, 2 + overEye / 3)} fill="currentColor" opacity="0.35" /></svg>
      Auto · {Math.round(overEye)} stops brighter than your eye
    </button>
  {/if}
  {#if legend}<p class="legend" data-composite-legend data-mapped={legend.mapped ? "yes" : "no"}>{legend.text}</p>{/if}
  {#if o.shown.seen === "free" && o.turnable}<p class="hint" data-free-hint>{FREE_HINT}</p>{/if}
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
  .field :global(.seg) {
    background: var(--sse-ground-raised);
  }
  .field :global(.seg button) {
    height: 30px;
    padding: 0 10px;
    font-size: 12.5px;
  }
  .fold {
    position: relative;
  }
  .chip {
    height: 30px;
    padding: 0 10px;
    font: inherit;
    font-size: 12.5px;
    white-space: nowrap;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    cursor: pointer;
  }
  .chip:hover {
    background: var(--sse-ground);
  }
  .chip[aria-expanded="true"] {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  .pop {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    z-index: 6;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    background: var(--sse-ground);
    border: var(--sse-line) solid var(--sse-ink);
    box-shadow: 4px 4px 0 var(--sse-ink);
    width: max-content;
    max-width: calc(100vw - 32px);
  }
  .pop .field {
    align-items: flex-start;
  }
  .legend {
    margin: 0;
    font-size: 12px;
    color: var(--sse-ink-muted);
    max-width: 44ch;
  }
  .legend {
    flex-basis: 100%;
  }
  .hint {
    flex-basis: 100%;
    margin: 0;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  /* A phone: the labels go, the rows stay, and the two switches scroll sideways rather than wrap mid-word. */
  .compact .k {
    display: none;
  }
  @media (max-width: 760px) {
    .k {
      display: none;
    }
    /* The chip sits beside View style, so the bar is two rows: View style and Show, then Seen from and Scale. */
    .fold {
      order: -1;
    }
    .vc > .field:first-child {
      order: -2;
    }
    .pop .k {
      display: block;
    }
    /* The fold opens under the whole bar, edge to edge, so nothing in it runs off the side of a phone. */
    .vc {
      position: relative;
    }
    .fold {
      position: static;
    }
    .pop {
      left: 0;
      right: 0;
      width: auto;
      max-width: none;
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
  .ticks {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--sse-space-1, 4px) var(--sse-space-3, 12px);
    align-items: center;
  }
  .ticks legend {
    float: left;
    margin-right: var(--sse-space-2, 8px);
  }
  .ticks label {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    cursor: pointer;
  }
  .ticks label.quiet {
    opacity: 0.5;
    cursor: default;
  }
  .ticks.dim label {
    opacity: 0.6;
  }
  .iris {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 10px;
    border: var(--sse-line) solid var(--sse-ink-muted);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font-size: 12px;
    cursor: pointer;
  }
</style>
