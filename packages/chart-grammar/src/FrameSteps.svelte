<!-- The framing steps (free camera design 4.4, FC1): the ladder of the selected object named on a small strip, the step
     in view marked, each a press away. Pressing the object itself still walks them; the strip is so nobody has to find
     that out by pressing. Self-contained: it is told the steps and says which was pressed. -->
<script lang="ts">
  let {
    steps,
    step = null,
    name = "",
    onstep,
  }: {
    steps: readonly { step: string; label: string }[];
    /** The step in view; null once the hand has moved the camera. */
    step?: string | null;
    /** What the steps frame, for the strip's label. */
    name?: string;
    onstep: (step: string) => void;
  } = $props();
</script>

{#if steps.length > 1}
  <span class="frame-steps" role="group" aria-label={name ? `Frame ${name}` : "Frame"} data-frame-steps>
    {#each steps as s, i (s.step)}
      {#if i > 0}<span class="dot" aria-hidden="true">·</span>{/if}
      <button type="button" class:on={s.step === step} aria-pressed={s.step === step} data-frame-step={s.step} onclick={() => onstep(s.step)} title="Frame {name || 'it'}: {s.label.toLowerCase()}">{s.label}</button>
    {/each}
  </span>
{/if}

<style>
  .frame-steps {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
    white-space: nowrap;
  }
  button {
    padding: 0 1px;
    border: 0;
    border-bottom: 1px solid transparent;
    background: transparent;
    color: var(--sse-ink-muted);
    font: 12px var(--sse-font-body);
    cursor: pointer;
  }
  button:hover {
    color: var(--sse-ink);
  }
  button.on {
    color: var(--sse-ink);
    border-bottom-color: var(--sse-accent);
  }
  button:focus-visible {
    outline: 2px solid var(--sse-accent);
    outline-offset: 1px;
  }
  .dot {
    color: var(--sse-ink-muted);
    opacity: 0.6;
  }
</style>
