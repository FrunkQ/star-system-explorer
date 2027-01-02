<!-- A click-stop dial (camera bar, CB1): a camera's tape of stops seen through a window, the one in use under the mark,
     two either side. Press a stop to take it; the arrow keys and the wheel turn it one stop. Stops a phone's camera
     cannot give are amber (camera-bar.ts `beyond`). A dial whose value is the meter's (Auto) is drawn lighter until a
     hand takes it. -->
<script lang="ts" generics="T">
  import { dialWindow, type DialStop } from "../../ui-contract/src/index.ts";

  let { label, note = "", onnote, stops, at, onpick, quiet = false, disabled = false, hook, span = 2 }: { label: string; note?: string; /** pressing the note puts the dial back */ onnote?: () => void; stops: readonly DialStop<T>[]; at: number; onpick: (i: number) => void; quiet?: boolean; disabled?: boolean; hook?: string; /** stops shown either side of the mark */ span?: number } = $props();
  const cells = $derived(dialWindow(stops, at, span));
  const turn = (d: number) => {
    const i = Math.max(0, Math.min(stops.length - 1, at + d));
    if (i !== at && !disabled) onpick(i);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") (e.preventDefault(), turn(-1));
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") (e.preventDefault(), turn(1));
  };
  let wheelAt = 0;
  const wheel = (e: WheelEvent) => {
    if (disabled) return;
    e.preventDefault();
    // One stop per notch, however fine the wheel.
    const now = e.timeStamp;
    if (now - wheelAt < 90) return;
    wheelAt = now;
    turn(e.deltaY > 0 || e.deltaX > 0 ? 1 : -1);
  };
</script>

<div class="dial" class:quiet class:disabled data-dial={hook} data-dial-at={at}>
  <div class="head"><span class="k">{label}</span>{#if note && onnote}<button type="button" class="note" onclick={onnote} data-dial-note>{note}</button>{:else if note}<span class="note">{note}</span>{/if}</div>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="tape" role="slider" tabindex={disabled ? -1 : 0} aria-label={label} aria-valuemin={0} aria-valuemax={stops.length - 1} aria-valuenow={at} aria-valuetext={stops[at]?.label ?? ""} aria-disabled={disabled} onkeydown={key} onwheel={wheel}>
    {#each cells as c, k (k)}
      {#if c}
        <button type="button" tabindex="-1" class="cell" class:on={c.i === at} class:beyond={c.stop.beyond} disabled={disabled} title={c.stop.beyond ? `${c.stop.label}: a phone's camera cannot give this` : c.stop.label} onclick={() => onpick(c.i)} data-dial-stop={c.i}><span>{c.stop.label}</span>{#if c.stop.sub !== undefined}<small>{c.stop.sub}</small>{/if}</button>
      {:else}
        <span class="cell off" aria-hidden="true"></span>
      {/if}
    {/each}
  </div>
</div>

<style>
  .dial {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .head {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  .k {
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--cb-muted);
  }
  .note {
    font-size: 10px;
    color: var(--cb-accent);
    white-space: nowrap;
  }
  button.note {
    min-height: 0;
    padding: 0;
    line-height: inherit;
    border: 0;
    background: none;
    font-family: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
  .tape {
    position: relative;
    display: flex;
    background: var(--cb-well);
    border: 1px solid var(--cb-rule);
    border-radius: 4px;
    outline-offset: 2px;
  }
  .tape::before {
    content: "";
    position: absolute;
    left: 50%;
    top: -1px;
    width: 2px;
    height: 7px;
    margin-left: -1px;
    background: var(--cb-accent);
  }
  .cell {
    width: 46px;
    height: 34px;
    border: 0;
    padding: 0;
    background: none;
    color: var(--cb-muted);
    font-family: var(--sse-font-mono, monospace);
    font-size: 10.5px;
    font-variant-numeric: tabular-nums;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    cursor: pointer;
  }
  .cell small {
    font-family: var(--sse-font-body);
    font-size: 9px;
    height: 10px;
  }
  .cell:hover:not(:disabled) {
    color: var(--cb-ink);
  }
  .cell.on {
    color: var(--cb-ink);
    font-size: 13px;
    font-weight: 600;
  }
  .cell.beyond {
    color: var(--cb-beyond);
  }
  .cell.off {
    visibility: hidden;
  }
  .quiet .cell.on {
    opacity: 0.75;
  }
  .disabled {
    opacity: 0.5;
  }
  .disabled .cell {
    cursor: default;
  }
</style>
