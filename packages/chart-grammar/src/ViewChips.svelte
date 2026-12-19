<!-- The frame's chips (track UF1; one render engine design 14.11 and 17.2): the view controls as value chips on the one
     line under the picture. Each chip says its value; pressing it opens its options in a tray over the bottom edge of the
     picture, and a pick closes it. Then the camera bar (CB1): the Lens and Camera in its quiet pill and the shutter,
     always there. The options and their sums are the one set of view controls' (ViewControls, view-controls.ts);
     nothing is drawn on the picture. -->
<script lang="ts">
  import ViewControls from "./ViewControls.svelte";
  import CameraBar from "./CameraBar.svelte";
  import { viewOptions, type CameraMetered, type ViewChoice, type ViewControlsSpec } from "../../ui-contract/src/index.ts";

  let {
    spec,
    choice,
    onchange,
    metered = null,
    zoom = null,
    onzoom,
    ontake,
    onblend,
  }: {
    spec: ViewControlsSpec;
    choice: ViewChoice;
    onchange: (c: ViewChoice) => void;
    metered?: CameraMetered | null;
    zoom?: { mm: number } | null;
    onzoom?: (mm: number) => void;
    ontake?: () => string | null | void;
    onblend?: (ask: { from: string; edit: boolean }) => void;
  } = $props();

  const o = $derived(viewOptions(spec, choice));
  type Part = "style" | "seen" | "scale";
  const PART_NAMES: Record<Part, string> = { style: "View style", seen: "Seen from", scale: "Scale" };
  const CHIP_WORDS: Record<Part, string> = { style: "Style", seen: "Seen from", scale: "Scale" };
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
      .map(([part, opts, value]) => ({ part: part as Part, value: opts.find((x) => x.value === value)?.label ?? String(value) })),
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

<div class="chips" bind:this={root} data-frame-chips data-style={o.shown.style} data-seen={o.shown.seen}>
  {#each chips as c (c.part)}
    <button type="button" class="chip" aria-expanded={open === c.part} data-frame-chip={PART_NAMES[c.part]} onclick={() => (open = open === c.part ? null : c.part)}><span class="k">{CHIP_WORDS[c.part]}</span> {c.value}</button>
  {/each}
  {#if open}
    <div class="tray" data-chip-tray={open}>
      <ViewControls {spec} {choice} onchange={pick} only={open} bar="none" />
    </div>
  {/if}
  <div class="camera"><CameraBar {spec} {choice} {onchange} {metered} {zoom} {onzoom} {ontake} {onblend} opens="up" /></div>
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
