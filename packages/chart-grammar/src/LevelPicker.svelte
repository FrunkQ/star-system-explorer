<!-- One level of the place line (free camera design 4.9, FC1): a ▾ that lists only what sits at one level (a world's
     siblings, a planet's moons, the postcards on the bar), the one in view marked. No tree and no folded counts: going
     deeper is the next crumb. Rows carry data-address, so the object menu opens on them as on anything else.
     Self-contained: it is told the rows and says which was picked. -->
<script lang="ts">
  import { opensFrom } from "./motion.ts";
  let {
    label,
    rows,
    current = null,
    text = "",
    foot = [],
    onpick,
  }: {
    /** What the list is, for the button and the list ("Worlds of Sol"). */
    label: string;
    rows: readonly { id: string; label: string; caption?: string; address?: string }[];
    current?: string | null;
    /** Words on the button before the ▾ (none: the ▾ alone). */
    text?: string;
    /** Actions at the list's foot ("Manage postcards"). */
    foot?: readonly { id: string; label: string }[];
    onpick: (id: string) => void;
  } = $props();

  let open = $state(false);
  let btn = $state<HTMLButtonElement | null>(null);
  let box = $state<HTMLDivElement | null>(null);
  let at = $state({ top: 0, left: 0 });
  function show() {
    if (open) return void (open = false);
    if (btn) {
      const r = btn.getBoundingClientRect();
      at = { top: r.bottom + 8, left: Math.max(16, Math.min(r.left, window.innerWidth - 316)) };
    }
    open = true;
  }
  function pick(id: string) {
    open = false;
    onpick(id);
  }
  $effect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!box?.contains(t) && !btn?.contains(t)) open = false;
    };
    document.addEventListener("pointerdown", away, true);
    queueMicrotask(() => box?.querySelector<HTMLButtonElement>("button[aria-current='true'], button")?.focus({ preventScroll: true }));
    return () => document.removeEventListener("pointerdown", away, true);
  });
  function keys(e: KeyboardEvent) {
    if (e.key === "Escape") return (e.preventDefault(), (open = false), btn?.focus());
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const bs = [...(box?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const i = bs.indexOf(document.activeElement as HTMLButtonElement);
    bs[(i + (e.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length]?.focus();
  }
</script>

<span class="level" data-level-picker>
  <button type="button" class="open" class:text={!!text} bind:this={btn} aria-expanded={open} aria-haspopup="listbox" aria-label={label} title={label} onclick={show} data-level-open>{#if text}<span class="t">{text}</span>{/if}<span class="caret" aria-hidden="true">▾</span></button>
  {#if open}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div class="pop" role="dialog" tabindex="-1" aria-label={label} style:top="{at.top}px" style:left="{at.left}px" bind:this={box} use:opensFrom={() => btn} onkeydown={keys} data-level-pop>
      <p class="head">{label}</p>
      {#if rows.length}
        <ul>
          {#each rows as r (r.id)}
            <li><button type="button" class="row" aria-current={r.id === current} data-level-row={r.id} data-address={r.address} onclick={() => pick(r.id)}><span class="name">{r.label}</span>{#if r.caption}<span class="cap">{r.caption}</span>{/if}</button></li>
          {/each}
        </ul>
      {:else}
        <p class="none">Nothing here yet.</p>
      {/if}
      {#if foot.length}
        <div class="foot">{#each foot as f (f.id)}<button type="button" class="row" data-level-foot={f.id} onclick={() => pick(f.id)}>{f.label}</button>{/each}</div>
      {/if}
    </div>
  {/if}
</span>

<style>
  .level {
    display: inline-flex;
    align-items: baseline;
  }
  .open {
    padding: 0 2px;
    border: 0;
    background: transparent;
    color: var(--sse-ink-muted);
    font: 12px var(--sse-font-body);
    cursor: pointer;
  }
  .open.text {
    border-bottom: 1px dotted var(--sse-rule);
  }
  .open:hover,
  .open[aria-expanded="true"] {
    color: var(--sse-ink);
  }
  .open:focus-visible,
  .row:focus-visible {
    outline: 2px solid var(--sse-accent);
    outline-offset: 1px;
  }
  .t {
    margin-right: 2px;
  }
  .pop {
    position: fixed;
    z-index: 40;
    box-sizing: border-box;
    width: min(300px, calc(100vw - 32px));
    max-height: min(70vh, 520px);
    overflow-y: auto;
    background: var(--sse-ground);
    border: var(--sse-line) solid var(--sse-ink);
    box-shadow: 4px 4px 0 var(--sse-ink);
    font: 14px var(--sse-font-body);
    color: var(--sse-ink);
  }
  .head {
    margin: 0;
    padding: 8px 10px 4px;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0 0 6px;
  }
  .row {
    display: flex;
    width: 100%;
    gap: 8px;
    align-items: baseline;
    padding: 5px 10px;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .row:hover {
    background: color-mix(in srgb, var(--sse-accent) 12%, transparent);
  }
  .row[aria-current="true"] .name {
    border-bottom: 1px solid var(--sse-accent);
  }
  .cap {
    margin-left: auto;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .none {
    margin: 0;
    padding: 4px 10px 10px;
    color: var(--sse-ink-muted);
  }
  .foot {
    border-top: 1px solid var(--sse-rule);
    padding: 4px 0;
  }
  @media (max-width: 600px) {
    .pop {
      left: 16px !important;
      right: 16px;
      width: auto;
    }
    .row {
      min-height: 40px;
    }
  }
</style>
