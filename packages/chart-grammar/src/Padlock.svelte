<!-- The padlock on a block kept in Rust (Alex, 22 Dec 2026): it can be read and wired, never edited. A symbol with its
     meaning in words for a pointer and a screen reader; ordinary muted ink, so it reads in every chart style. -->
<script lang="ts">
  let { size = 14, label = "Locked: this block is Rust code and cannot be edited here" }: { size?: number; label?: string } = $props();
</script>

<span class="padlock" role="img" aria-label={label} title={label}>
  <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true">
    <path d="M4.2 6V4.2a2.8 2.8 0 0 1 5.6 0V6" />
    <rect class="fill" x="2.5" y="6" width="9" height="7" rx="1" />
  </svg>
</span>

<style>
  .padlock {
    display: inline-flex;
    flex: none;
    color: var(--sse-ink-muted);
  }
  svg {
    display: block;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
  }
  .fill {
    fill: currentColor;
    stroke: none;
  }
</style>
