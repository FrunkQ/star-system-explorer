<!-- The frame's chips (track UF1; one render engine design 14.11 and 17.2): the view controls as value chips on the one
     line under the picture. Each chip says its value; pressing it opens its options in a tray over the bottom edge of the
     picture, and a pick closes it. Then the camera bar (CB1): the Lens and Camera in its quiet pill and the shutter,
     always there. The HUD has its own chip (one render engine design 19.2.3), the one place for it at every level and
     in every style; the camera bar in the frame carries no HUD box. On a phone (17.9) the chips fold into one button,
     View, which opens every chip's options at once in a sheet over the foot of the picture, so a choice is still two
     presses. Players' screens have no camera (`camera` off). The options and their sums are the one set of view
     controls' (ViewControls, view-controls.ts); nothing is drawn on the picture. -->
<script lang="ts">
  import ViewControls from "./ViewControls.svelte";
  import CameraBar from "./CameraBar.svelte";
  import HudFields from "./HudFields.svelte";
  import { onPhone } from "./phone.svelte.ts";
  import { COMPOSITE, lensBand, hudBoxOffered, hudChipWord, hudList, viewOptions, type CameraMetered, type Level, type ViewChoice, type ViewControlsSpec } from "../../ui-contract/src/index.ts";

  let {
    spec,
    choice,
    onchange,
    metered = null,
    zoom = null,
    onzoom,
    ontake,
    onblend,
    level = null,
    camera = true,
  }: {
    spec: ViewControlsSpec;
    choice: ViewChoice;
    onchange: (c: ViewChoice) => void;
    metered?: CameraMetered | null;
    zoom?: { mm: number } | null;
    onzoom?: (mm: number) => void;
    ontake?: () => string | null | void;
    onblend?: (ask: { from: string; edit: boolean }) => void;
    /** The level in view (levels.ts), whose elements the HUD chip lists. */
    level?: Level | null;
    /** Draw the camera bar after the chips. Off on a player's screen, which keeps no postcards. */
    camera?: boolean;
  } = $props();

  const o = $derived(viewOptions(spec, choice));
  type Part = "style" | "seen" | "scale" | "hud";
  const PART_NAMES: Record<Part, string> = { style: "View style", seen: "Seen from", scale: "Scale", hud: "HUD" };
  const CHIP_WORDS: Record<Part, string> = { style: "Style", seen: "Seen from", scale: "Scale", hud: "HUD" };
  // The HUD chip (one render engine design 19.2.3): the one place for the HUD at every level and in every style, its
  // value the quick choice (Off, Names, Names and lines) or how many elements show; its tray the pick-list, Field, Sky.
  const hudList_ = $derived(hudList(spec, level));
  const hudChip = $derived(hudBoxOffered(spec, o) ? { part: "hud" as Part, value: hudChipWord(choice, o.shown.hud, hudList_) } : null);
  // A chip shows where there is a choice to make here; a part with one option says nothing. The Style chip always shows: a
  // view that is not to be had at a level is greyed there with its reason, never hidden (Alex, 22 Dec 2026).
  const chips = $derived(
    (
      [
        ["style", o.styles, o.styleEntry],
        ["seen", o.seen, o.shown.seen],
        ["scale", o.scales, o.shown.scale],
      ] as const
    )
      .filter(([part, opts]) => opts.filter((x) => !x.unavailable).length > 1 || (part === "style" && opts.length > 1))
      .map(([part, opts, value]) => ({ part: part as Part, value: opts.find((x) => x.value === value)?.label ?? String(value) }))
      .concat(hudChip ? [hudChip] : []),
  );
  let open = $state<Part | null>(null);
  let root = $state<HTMLElement | null>(null);
  // The phone's one button: its chips are up until a press outside, Escape or the button itself.
  let folded = $state(true);
  const pick = (c: ViewChoice) => {
    // Wireframe's slider is moved until it looks right: the tray stays open under it.
    if (c.wireDetail !== choice.wireDetail) return onchange(c);
    open = null;
    folded = true;
    onchange(c);
  };
  $effect(() => {
    if (!open && folded) return;
    const shut = () => {
      open = null;
      folded = true;
    };
    const away = (e: PointerEvent) => root && !root.contains(e.target as Node) && shut();
    // Escape puts this away and no more: it is taken before the page reads it as a step up a level.
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), shut());
    addEventListener("pointerdown", away, true);
    addEventListener("keydown", esc, true);
    return () => {
      removeEventListener("pointerdown", away, true);
      removeEventListener("keydown", esc, true);
    };
  });
</script>

<div class="chips" class:with-camera={camera} bind:this={root} data-frame-chips data-style={o.shown.style} data-chart-face={o.chartFace ?? ""} data-wire={o.shown.wire} data-seen={o.shown.seen} data-scale={o.shown.scale} data-hud={o.shown.hud ? "on" : "off"} data-show-sky={o.shown.sky ? "on" : "off"} data-band={o.composite ? COMPOSITE : o.shown.band} data-view-lens={o.lens.id} data-lens-band={lensBand(o.lens)} data-lens-step={o.step ?? ""} data-exposure={o.shown.exposure} data-ev={o.shown.ev} data-camera={o.shown.camera.mode} data-relief={o.shown.relief} data-layers={o.layers.map((l) => l.band).join(" ")}>
  {#if onPhone()}
    {#if chips.length}<button type="button" class="chip" aria-expanded={!folded} data-chips-fold onclick={() => ((folded = !folded), (open = null))}><span class="k">View</span> {chips[0]!.value}</button>{/if}
    {#if !folded}
      <div class="tray sheet" data-chips-sheet>
        {#each chips as c (c.part)}<div class="part" data-chip-tray={c.part}>{#if c.part !== "hud"}<span class="k">{CHIP_WORDS[c.part]}</span>{/if}{@render options(c.part)}</div>{/each}
      </div>
    {/if}
  {:else}
    {@render each()}
    {#if open}<div class="tray" data-chip-tray={open}>{@render options(open)}</div>{/if}
  {/if}
  {#if camera}<div class="camera"><CameraBar {spec} {choice} {onchange} {metered} {zoom} {onzoom} {ontake} {onblend} {level} hud={false} opens="up" /></div>{/if}
</div>

{#snippet each()}
  {#each chips as c (c.part)}
    <button type="button" class="chip" aria-expanded={open === c.part} data-frame-chip={PART_NAMES[c.part]} onclick={() => (open = open === c.part ? null : c.part)}><span class="k">{CHIP_WORDS[c.part]}</span> {c.value}</button>
  {/each}
{/snippet}

{#snippet options(part: Part)}
  {#if part === "hud"}
    <!-- Ticks keep the tray open (several are often changed together); a quick choice closes it, as a pick does. -->
    <HudFields {spec} {choice} {onchange} {level} onpicked={() => ((open = null), (folded = true))} />
  {:else}
    <ViewControls {spec} {choice} onchange={pick} only={part} bar="none" />
  {/if}
{/snippet}

<style>
  .chips {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
  }
  .chip {
    min-height: 40px;
    padding: 0 10px;
    font: inherit;
    font-size: 14px;
    white-space: nowrap;
    color: var(--sse-ink);
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: var(--sse-radius);
    cursor: pointer;
  }
  .chip[aria-expanded="true"] {
    border-color: var(--sse-ink);
  }
  .k {
    color: var(--sse-ink-muted);
  }
  .tray {
    position: absolute;
    bottom: calc(100% + 8px);
    left: 0;
    z-index: 6;
    padding: 8px 10px;
    background: color-mix(in srgb, var(--sse-ground) 97%, transparent);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
  }
  .tray.sheet {
    width: calc(100vw - 24px);
    max-height: 50dvh;
    box-sizing: border-box;
    overflow: auto;
    background: var(--sse-ground);
  }
  .part {
    font-size: 13px;
  }
  .part + .part {
    margin-top: 8px;
    padding-top: 6px;
    border-top: var(--sse-line) solid var(--sse-rule);
  }
  /* The sheet stands on the whole line under the picture (the line is its frame), so it is as wide as the screen. */
  @media (max-width: 760px) {
    .chips {
      position: static;
    }
    .chips.with-camera {
      flex: 1 1 100%;
      flex-wrap: nowrap;
    }
    .tray.sheet {
      left: 12px;
    }
    .camera {
      flex: 1 1 0;
      min-width: 0;
    }
    .chip {
      min-height: 44px;
    }
  }
</style>
