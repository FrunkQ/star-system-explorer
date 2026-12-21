<!-- The frame's chips (track UF1; one render engine design 14.11 and 17.2): the view controls as value chips on the one
     line under the picture. Each chip says its value; pressing it opens its options in a tray over the bottom edge of the
     picture, and a pick closes it. Then the camera bar (CB1): the Lens and Camera in its quiet pill and the shutter,
     always there. The HUD has its own chip (one render engine design 19.2.3), the one place for it at every level and
     in every style; the camera bar in the frame carries no HUD box. The options and their sums are the one set of view controls' (ViewControls, view-controls.ts);
     nothing is drawn on the picture. -->
<script lang="ts">
  import ViewControls from "./ViewControls.svelte";
  import CameraBar from "./CameraBar.svelte";
  import HudFields from "./HudFields.svelte";
  import { hudBoxOffered, hudChipWord, hudList, viewOptions, type CameraMetered, type Level, type ViewChoice, type ViewControlsSpec } from "../../ui-contract/src/index.ts";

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
  } = $props();

  const o = $derived(viewOptions(spec, choice));
  type Part = "style" | "seen" | "scale" | "hud";
  const PART_NAMES: Record<Part, string> = { style: "View style", seen: "Seen from", scale: "Scale", hud: "HUD" };
  const CHIP_WORDS: Record<Part, string> = { style: "Style", seen: "Seen from", scale: "Scale", hud: "HUD" };
  // The HUD chip (one render engine design 19.2.3): the one place for the HUD at every level and in every style, its
  // value the quick choice (Off, Names, Names and lines) or how many elements show; its tray the pick-list, Field, Sky.
  const hudList_ = $derived(hudList(spec, level));
  const hudChip = $derived(hudBoxOffered(spec, o) ? { part: "hud" as Part, value: hudChipWord(choice, o.shown.hud, hudList_) } : null);
  // A chip shows where there is a choice to make here; a part with one option says nothing.
  const chips = $derived(
    (
      [
        ["style", o.styles, o.shown.style],
        ["seen", o.seen, o.shown.seen],
        ["scale", o.scales, o.shown.scale],
      ] as const
    )
      .filter(([, opts]) => opts.filter((x) => !x.unavailable).length > 1)
      .map(([part, opts, value]) => ({ part: part as Part, value: opts.find((x) => x.value === value)?.label ?? String(value) }))
      .concat(hudChip ? [hudChip] : []),
  );
  let open = $state<Part | null>(null);
  let root = $state<HTMLElement | null>(null);
  const pick = (c: ViewChoice) => {
    open = null;
    onchange(c);
  };
  $effect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => root && !root.contains(e.target as Node) && (open = null);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (open = null);
    addEventListener("pointerdown", away, true);
    addEventListener("keydown", esc);
    return () => {
      removeEventListener("pointerdown", away, true);
      removeEventListener("keydown", esc);
    };
  });
</script>

<div class="chips" bind:this={root} data-frame-chips data-style={o.shown.style} data-seen={o.shown.seen} data-band={o.composite ? "composite" : o.shown.band}>
  {#each chips as c (c.part)}
    <button type="button" class="chip" aria-expanded={open === c.part} data-frame-chip={PART_NAMES[c.part]} onclick={() => (open = open === c.part ? null : c.part)}><span class="k">{CHIP_WORDS[c.part]}</span> {c.value}</button>
  {/each}
  {#if open}
    <div class="tray" data-chip-tray={open}>
      {#if open === "hud"}
        <!-- Ticks keep the tray open (several are often changed together); a quick choice closes it, as a pick does. -->
        <HudFields {spec} {choice} {onchange} {level} onpicked={() => (open = null)} />
      {:else}
        <ViewControls {spec} {choice} onchange={pick} only={open} bar="none" />
      {/if}
    </div>
  {/if}
  <div class="camera"><CameraBar {spec} {choice} {onchange} {metered} {zoom} {onzoom} {ontake} {onblend} {level} hud={false} opens="up" /></div>
</div>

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
</style>
