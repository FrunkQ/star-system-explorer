<!--
  The one frame on a player's screen (track UF5; one render engine design 14.3 and 17.9): the GM's frame with fewer
  places filled, as the dial and what was sent decide. From the top: the level line (read only: the eight levels, the
  one in view named where the table knows its name), the picture with the tool rail and the scale bar over it, one line
  of words with the view chips, and one line with the campaign's date. A theme changes its look, never its layout. The
  card is the info panel, drawn by the screen's own parts (ScreenRuntime). Players never move time: the date is read.
  On a phone the page is the whole screen, the level line scrolls sideways and the rail, card and chips are sheets.
  Find (FA1) is on the bar and in the rail from the "look" stop up, and lists this seat's own scene and nothing more.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { FrameRail, Picker, ScaleMark, ToolButton, ViewChips, onPhone } from "../../../chart-grammar/src/index.ts";
  import { SUBJECT_KIND_ORDER, seatLevelLine, seatPlaces, type FoundItem, type Freedom, type Level, type SeatFill, type ViewChoice } from "../../../ui-contract/src/index.ts";
  import { loadPref, savePref } from "../prefs.ts";

  let {
    at,
    names,
    standBy = false,
    fill,
    words,
    kicker,
    freedom,
    choice,
    onchoice,
    date = "",
    found = [],
    selected = null,
    onfound,
    lead,
    ship,
    banner,
    menu,
    controls,
    notes,
    sound,
    roletabs,
    tabstrip,
    children,
  }: {
    /** The level in view. */
    at: Level;
    /** The names the seat knows, by level. */
    names: Partial<Record<Level, string | null | undefined>>;
    /** The screens are off or held: the frame says only that, and nothing of any place. */
    standBy?: boolean;
    /** What the part in the picture hands over; null while there is none, or where the screen keeps its own arrangement. */
    fill: SeatFill | null;
    /** The words where the picture gives none of its own. */
    words: string;
    /** Which screen this is and for whom. */
    kicker: string;
    freedom: Freedom;
    /** The view in front: the seat's own choice, or the one that was sent. */
    choice: ViewChoice | null;
    onchoice: (c: ViewChoice) => void;
    /** The campaign's date, as the GM's machine words it; empty where it has not said. */
    date?: string;
    /** What Find lists (FA1): only what this seat's own scene holds, so nothing it has not been told is ever named. */
    found?: readonly FoundItem[];
    selected?: string | null;
    onfound?: (address: string) => void;
    lead?: Snippet;
    ship?: Snippet;
    banner?: Snippet;
    menu: Snippet;
    controls?: Snippet;
    notes?: Snippet;
    sound?: Snippet;
    /** The roles this screen plays (CN2), when more than one: there while one of them is held, so the others can be reached. */
    roletabs?: Snippet;
    /** This seat's console (CN1): its tabs, under the level line. */
    tabstrip?: Snippet;
    children: Snippet;
  } = $props();

  const cells = $derived(seatLevelLine(at, names));
  const places = $derived(seatPlaces(freedom));
  let tucked = $state(loadPref("frame.rail") === "tucked");
  const tuck = (t: boolean) => {
    tucked = t;
    savePref("frame.rail", t ? "tucked" : "shown");
  };
  const home = () => {
    fill?.home?.();
    if (fill?.controls && choice) onchoice({ ...choice, framed: (choice.framed ?? 0) + 1 });
  };
  const canHome = $derived(!!fill?.home || !!fill?.controls);

  // Find, as the GM's frame has it: from the bar, and from the rail beside the button pressed.
  let ask = $state.raw<{ n: number; from: HTMLElement | null } | null>(null);
  const canFind = $derived(places.rail && !standBy && found.length > 0 && !!onfound);

  let more = $state(false);
  let moreRoot = $state<HTMLElement | null>(null);
  $effect(() => {
    if (!more) return;
    const away = (e: PointerEvent) => moreRoot && !moreRoot.contains(e.target as Node) && (more = false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (more = false);
    addEventListener("pointerdown", away, true);
    addEventListener("keydown", esc);
    return () => {
      removeEventListener("pointerdown", away, true);
      removeEventListener("keydown", esc);
    };
  });

  // On a phone the line is wider than the screen: the level in view is brought to its middle.
  let line = $state<HTMLElement | null>(null);
  $effect(() => {
    void at;
    const el = line;
    if (!el || !onPhone()) return;
    const here = el.querySelector<HTMLElement>("[data-current]");
    if (here) el.scrollLeft = here.offsetLeft - (el.clientWidth - here.offsetWidth) / 2;
  });
</script>

<header class="bar">
  {@render lead?.()}
  {#if standBy}
    <h1 class="stand-by">Stand by</h1>
    <span class="spacer"></span>
  {:else}
    <ol class="levels" bind:this={line} aria-label="Where this screen is" data-seat-levels={at}>
      {#each cells as c (c.level)}
        <li class:current={c.current} data-level={c.level} data-current={c.current ? "" : undefined} aria-current={c.current ? "location" : undefined}>
          <span class="word">{c.word}</span>
          {#if c.current}<h1 class="nm">{c.name ?? c.word}</h1>{:else if c.name}<span class="nm">{c.name}</span>{/if}
        </li>
      {/each}
    </ol>
  {/if}
  {@render ship?.()}
  {#if canFind}<span class="find"><Picker summary="Find…" label="Find" items={found} {selected} kindOrder={SUBJECT_KIND_ORDER} placeholder="Find anything you know of here…" {ask} onpick={(id) => onfound?.(id)} /></span>{/if}
  <div class="more" bind:this={moreRoot}>
    <button type="button" class="more-btn" aria-expanded={more} onclick={() => (more = !more)} data-seat-more>More</button>
    {#if more}<div class="menu" role="group" aria-label="More" data-seat-menu>{@render menu()}</div>{/if}
  </div>
  {@render banner?.()}
</header>
{@render roletabs?.()}
{#if !standBy}{@render tabstrip?.()}{/if}

<div class="picture" data-seat-picture={fill ? "framed" : "arranged"}>
  {@render children()}
  {#if fill && !standBy}
    {#if places.rail}
      <div class="rail-at">
        <FrameRail {tucked} ontuck={tuck}>
          {#snippet fixed()}
            <ToolButton label="Measure: comes to this level with the one stage" icon="M3 17L17 3M6 14l2 2M9 11l2 2M12 8l2 2M15 5l2 2" disabled={true} />
            <ToolButton label={canHome ? "Home: ring home and level the view" : "Home: this picture has one view"} icon="M4 11l8-7 8 7M6 9.5V20h12V9.5" disabled={!canHome} onclick={home} />
            <ToolButton label="Postcards: the game master keeps them; an album for players comes later" icon="M4 6h16v12H4zM4 6l8 6 8-6" disabled={true} />
            <ToolButton label={canFind ? "Find anything you know of here" : "Find: nothing you know of here yet"} icon="M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M15.5 15.5L21 21" disabled={!canFind} onclick={(e) => (ask = { n: (ask?.n ?? 0) + 1, from: e.currentTarget as HTMLElement })} />
          {/snippet}
        </FrameRail>
      </div>
    {/if}
    <div class="scale-at"><ScaleMark m_per_px={fill.m_per_px} /></div>
  {/if}
</div>

{#if !standBy}
  <div class="wordsline" data-words-line>
    <p class="words" data-frame-words data-refining={fill?.refining ? "" : undefined}>{#if fill?.refining}<span class="refining">Refining…</span> {/if}{fill?.words || words} <span class="kicker">{kicker}</span></p>
    {@render notes?.()}
    {@render controls?.()}
    {#if fill?.controls && choice && places.chips}<ViewChips spec={fill.controls} {choice} level={at} onchange={onchoice} camera={false} />{/if}
  </div>
  <div class="timeline" role="group" aria-label="Time">
    {#if date}<span class="date" data-seat-date>{date}</span><span class="now">the campaign's now</span>{/if}
    {@render sound?.()}
  </div>
{/if}

<style>
  .bar {
    position: relative;
    z-index: 20;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    padding: 6px 12px;
    border-bottom: var(--sse-line) solid var(--sse-ink);
  }
  .levels {
    flex: 1 1 0;
    min-width: 0;
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    gap: 3px;
  }
  .levels li {
    min-width: 0;
    min-height: 40px;
    box-sizing: border-box;
    padding: 2px 4px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    border-bottom: var(--sse-line) solid var(--sse-rule);
    color: var(--sse-ink-muted);
  }
  .levels li.current {
    border: var(--sse-line) solid var(--sse-accent);
    border-radius: var(--sse-radius);
    color: var(--sse-ink);
  }
  .word {
    max-width: 100%;
    font: 10px var(--sse-font-mono);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .nm {
    max-width: 100%;
    margin: 0;
    font-family: var(--sse-font-display);
    font-size: 15px;
    font-weight: 400;
    line-height: 1.15;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  h1.nm {
    font-weight: 600;
  }
  .stand-by {
    margin: 0;
    font-family: var(--sse-font-display);
    font-size: 22px;
    font-weight: 600;
  }
  .spacer {
    flex: 1;
  }
  .more {
    position: relative;
  }
  .find {
    flex: none;
  }
  .more-btn {
    min-height: 40px;
    padding: 0 12px;
    font: inherit;
    font-size: 14px;
    color: var(--sse-ink);
    background: transparent;
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: var(--sse-radius);
    cursor: pointer;
  }
  .menu {
    position: absolute;
    right: 0;
    top: calc(100% + 6px);
    z-index: 30;
    width: max-content;
    max-width: calc(100vw - 24px);
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 10px 14px;
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    box-shadow: 0 6px 18px rgb(0 0 0 / 0.14);
  }
  .picture {
    position: relative;
    flex: 1 1 0;
    min-height: 0;
    overflow: hidden;
  }
  .rail-at {
    position: absolute;
    left: 0;
    top: 16px;
    z-index: 4;
  }
  .scale-at {
    position: absolute;
    left: 12px;
    bottom: 10px;
    z-index: 3;
  }
  .wordsline {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px 10px;
    padding: 4px 12px;
    min-height: 32px;
    border-top: var(--sse-line) solid var(--sse-ink);
  }
  .words {
    flex: 999 1 300px;
    min-width: 0;
    margin: 0;
    font-size: 13px;
    color: var(--sse-ink-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .kicker {
    margin-left: 8px;
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .refining {
    color: var(--sse-accent-ink);
  }
  .timeline {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    padding: 4px 12px;
    font-size: 12px;
    color: var(--sse-ink-muted);
    border-top: var(--sse-line) solid var(--sse-rule);
  }
  .timeline:empty {
    display: none;
  }
  .date {
    font-family: var(--sse-font-display);
    font-size: 18px;
    color: var(--sse-ink);
  }
  .timeline > :global(:last-child:not(.now)) {
    margin-left: auto;
  }
  @media (max-width: 760px) {
    .levels {
      grid-template-columns: repeat(8, 88px);
      overflow-x: auto;
      scrollbar-width: none;
    }
    .bar > :global(.ship) {
      order: 11;
    }
    /* No name stands beside it here, so it keeps its word. */
    .find :global(.sum) {
      position: static;
      width: auto;
      height: auto;
      clip-path: none;
    }
    .find :global(.chip) {
      min-height: 44px;
      gap: 6px;
    }
    .more-btn {
      min-height: 44px;
    }
    .rail-at {
      position: static;
    }
    .rail-at :global([data-rail-tab]) {
      position: absolute;
      left: 0;
      top: 12px;
      z-index: 4;
    }
    .words {
      flex-basis: 100%;
      font-size: 12px;
    }
  }
</style>
