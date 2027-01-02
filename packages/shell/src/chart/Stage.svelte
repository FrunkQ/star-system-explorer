<!-- The stage (system chart and body cards section, owned by the chart room build): the view in front with its view
     controls, the tools beside it, the undo and clipboard notes, and the card. App says which views are mounted and
     mounts them (`view`); this lays them out.
     A view whose module says `frame` sits in the one frame (track UF1, one render engine design 14 and 17): the picture
     fills the stage; the slim tool rail lies over its left edge (the fixed group, then what this desk brings); the scale
     bar is the one thing pinned on it; one line under it holds what the picture is and the chips (Style, Seen from,
     Scale, then the camera bar's Lens and Camera and the shutter). The view draws its own card in the info panel over
     the right edge, and the shell draws the time bar in the ruler's place. Views not yet moved keep the old layout. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { CameraBar, FrameRail, ScaleMark, ToolButton, ViewChips, ViewControls } from "../../../chart-grammar/src/index.ts";
  import { actionById, compositeLegend, VIEW_BAND_WORDS, hasTool, partShows, viewOptions, DEFAULT_VIEW, type Desk, type Json, type Level, type ViewChoice, type ViewControlsSpec, type ViewModule, type Workspace } from "../../../ui-contract/src/index.ts";

  type Mount = { module: ViewModule; params: Record<string, Json> };
  let {
    ws,
    desk,
    lensId,
    ahead,
    viewSpec,
    setView,
    chartMount,
    cardMount,
    openings,
    view,
    clipArmed,
    cuttable,
    undoNote,
    clipNote,
    undo,
    copyBody,
    openAdd,
    openAddConstruct,
    typeAdd,
    cutBody,
    openKeys,
    extraTools,
    viewLead,
    takePostcard,
    askZoom,
    askBlend,
    framed = false,
    level = null,
    railTucked = false,
    tuckRail,
    goPostcards,
    goFind,
  }: {
    ws: Workspace;
    desk: Desk;
    lensId: string;
    /** A look ahead is open (the views show its snapshot). */
    ahead: boolean;
    viewSpec: ViewControlsSpec | undefined;
    setView: (c: ViewChoice) => void;
    chartMount: Mount | undefined;
    cardMount: Mount | undefined;
    /** Bumped to mount the chart's view afresh (a place opened again). */
    openings: number;
    /** Mounts a view module on a node (App's, with the session, workspace, marks and styles). */
    view: (node: HTMLElement, m: Mount) => { update?: (m: Mount) => void; destroy?: () => void } | void;
    clipArmed: boolean;
    cuttable: boolean;
    undoNote: string | null;
    clipNote: string | null;
    undo: (back: boolean) => void;
    copyBody: () => void;
    openAdd: () => void;
    /** Put a stock ship, station or site by hand (P5a): the ghost first round the star, or the picker at a chosen world. */
    openAddConstruct?: () => void;
    /** While the Add ghost follows the pointer (ED4): open Add here to type a distance instead. */
    typeAdd?: () => void;
    cutBody: () => void;
    openKeys: () => void;
    /** Tools another section adds after Redo (the Play desk's Bookmarks, PB2b), so the stage imports nothing of theirs. */
    extraTools?: Snippet;
    /** At the head of the view controls: the Play desk's folded rail (three desks design 3.1). */
    viewLead?: Snippet;
    /** The camera bar's shutter (CB1): keep a postcard of the view and stay on it; what to say beside "kept", or null. */
    takePostcard?: () => string | null;
    /** The camera bar's lens dial: turn the view in front's zoom to this focal length, mm. */
    askZoom?: (mm: number) => void;
    /** The sensor panel's Make a new blend and Edit (CB3): the `blend` command. */
    askBlend?: (a: { from: string; edit: boolean }) => void;
    /** The view in front sits in the one frame (its module's `frame`, track UF1). */
    framed?: boolean;
    /** The level in view (levels.ts), whose elements the HUD lists (one render engine design 19). */
    level?: Level | null;
    /** The frame's tool rail is tucked away (kept on the device by the shell). */
    railTucked?: boolean;
    tuckRail?: (tucked: boolean) => void;
    /** The rail's Postcards: the postcards taken here and everywhere. */
    goPostcards?: () => void;
    /** The rail's Find: everything in the campaign, opened from the button pressed. */
    goFind?: (from: HTMLElement) => void;
  } = $props();
  // The card over a framed picture opens on what is chosen, and is a tab while nothing is, so the picture has the width.
  // A card that is about the whole system (the roll call) stays open.
  let cardOpen = $state(false);
  /** On a phone the card is a low sheet, the chart fitting itself above it, until it is raised. */
  let cardTall = $state(false);
  $effect(() => {
    cardOpen = !!ws.selection || cardMount?.module.id !== "sse.view.body-card";
  });
  // The frame's Home (17.9): ring home and level the view; the view adds its own (the galaxy: back to the Sun's ring).
  const home = () => {
    ws.frame?.home?.();
    if (ws.view) setView({ ...ws.view, framed: (ws.view.framed ?? 0) + 1 });
  };
  /** A composite's colours, said before anything else about the picture: which light each stands for. */
  const legend = $derived.by(() => {
    if (!framed || !ws.view || !viewSpec) return null;
    const o = viewOptions(viewSpec, ws.view);
    return o.composite ? compositeLegend({ layers: o.layers }, VIEW_BAND_WORDS) : null;
  });
  const darkPicture = $derived(!!ws.view && !!viewSpec && viewOptions(viewSpec, ws.view ?? DEFAULT_VIEW).shown.style === "true");

  // The view controls' height: what sits below them starts there, however many rows they wrap to.
  let viewbarH = $state(0);
  // On a phone the ruler stays stuck to the foot of the screen (App's --sse-ruler-h): the system chart ends above it
  // at the top of the page, so no world sits under the ruler where it can't be pressed (3 Dec 2026, Land on a world).
  let chartEl = $state<HTMLElement | undefined>();
  let chartTop = $state(0);
  $effect(() => {
    const el = chartEl;
    void viewbarH;
    if (!el) return;
    const measure = () => (chartTop = Math.round(el.getBoundingClientRect().top + scrollY));
    measure();
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  });
  // Build's Copy and Add here say what the object menu and More say: the words and keys come from the one action list
  // (ui-contract actions.ts). A tool's name has no "…": the button is the action itself.
  const tool = (id: string) => {
    const a = actionById(id)!;
    return { label: a.label({ address: "", kind: "", label: "" }).replace(/…$/, ""), key: a.key };
  };
</script>

<!-- Find (FA1): in the same place at every level and desk, as SSE3 had it. -->
{#snippet find()}{#if goFind}<ToolButton label="Find anything in the campaign" icon="M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M15.5 15.5L21 21" keyhint="/" onclick={(e) => goFind(e.currentTarget as HTMLElement)} />{/if}{/snippet}
{#snippet addingNote(a: NonNullable<Workspace["adding"]>)}
    <p class="undo-note clip-note" role="status" data-add-note={a.what ?? "world"}>{#if a.what === "construct"}Press where the ship or station should go: round {a.label}, or on a world to put it above that world.{:else}Press on the chart where it should go round {a.label}; the ghost says how far out.{/if} Esc puts it away.{#if typeAdd} <button type="button" class="type-add" data-add-type onclick={typeAdd}>Type a distance</button>{/if}</p>
{/snippet}

{#if framed}
<main class="stage framed" data-framed data-desk={desk} data-screen={ws.screen} data-lens={lensId} data-branch={ws.branch ? "open" : ahead ? "ahead" : undefined}>
  {#if ws.branch}<div class="branch-stamp" aria-hidden="true">What if · not kept</div>{/if}
  <div class="picture">
    <div class="area-chart" bind:this={chartEl}>{#if chartMount}{#key openings}<div class="fill" use:view={chartMount}></div>{/key}{/if}</div>
    <div class="rail-at">
      <FrameRail tucked={railTucked} ontuck={(t) => tuckRail?.(t)}>
        {#snippet fixed()}
          {#if ws.frame?.measure}<ToolButton label="Measure" icon="M3 17L17 3M6 14l2 2M9 11l2 2M12 8l2 2M15 5l2 2" pressed={ws.frame.measure.on} onclick={ws.frame.measure.press} />{:else}<ToolButton label="Measure: comes to this level with the one stage" icon="M3 17L17 3M6 14l2 2M9 11l2 2M12 8l2 2M15 5l2 2" disabled={true} />{/if}
          <ToolButton label="Home: ring home and level the view" icon="M4 11l8-7 8 7M6 9.5V20h12V9.5" onclick={home} />
          <ToolButton label="Postcards" icon="M4 6h16v12H4zM4 6l8 6 8-6" onclick={() => goPostcards?.()} />
          {@render find()}
        {/snippet}
        {#snippet context()}
          {#if hasTool(ws.lens, "undo") && (partShows("tools", desk, "undo") || ws.branch)}<ToolButton label="Undo" icon="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" keyhint="Control+Z" disabled={ws.undo.length === 0 || ws.mode !== "edit" || !!ws.branch} onclick={() => undo(true)} />
          <ToolButton label="Redo" icon="M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3" keyhint="Control+Shift+Z" disabled={ws.redo.length === 0 || ws.mode !== "edit" || !!ws.branch} onclick={() => undo(false)} />{/if}
          {@render extraTools?.()}
          {#if cardMount && clipArmed}
            <ToolButton label={tool("copy").label} icon="M8 8h11v11H8zM5 16V5h11" keyhint={tool("copy").key} disabled={!ws.selection} onclick={copyBody} />
            <ToolButton label={tool("add").label} icon="M12 5v14M5 12h14" keyhint={tool("add").key} onclick={openAdd} />
            {#if openAddConstruct}<ToolButton label={tool("add_construct").label} icon="M4 12h4M16 12h4M8 9h8v6H8zM12 5v4M12 15v4" onclick={openAddConstruct} />{/if}
            {#if cuttable}<ToolButton label="Cut" icon="M6 4l12 16M18 4L6 20M4 18a2 2 0 1 0 4 0M16 18a2 2 0 1 0 4 0" keyhint="Control+X" onclick={cutBody} />{/if}
          {/if}
          {#if partShows("tools", desk, "keys")}<ToolButton label="Keyboard shortcuts" icon="M3 7h18v10H3zM7 11h1M11 11h1M15 11h2M7 14h10" keyhint="?" onclick={openKeys} />{/if}
        {/snippet}
      </FrameRail>
    </div>
    {#if cardMount}
      <!-- The card of a level whose card is a view of its own (System, UF7): over the picture's right edge, put away to a
           tab, as the info panel is; on a phone a sheet that a press on a world brings up. -->
      <div class="card-at" class:stowed={!cardOpen} class:tall={cardTall}>
        {#if !cardOpen}<button type="button" class="card-tab" data-panel-tab data-chart-overlay title="Open its card" onclick={() => (cardOpen = true)}>Card ‹</button>{:else}<button type="button" class="card-close" data-chart-overlay aria-label="Close the card" title="Close the card (it stays a tab)" onclick={() => (cardOpen = false)}>✕</button><button type="button" class="card-close grow" data-chart-overlay aria-label={cardTall ? "Lower the card" : "Raise the card"} title={cardTall ? "Lower the card" : "Raise the card"} onclick={() => (cardTall = !cardTall)}>{cardTall ? "⌄" : "⌃"}</button>{/if}
        <aside class="area-card" hidden={!cardOpen} aria-label="Selected body" data-info-panel data-chart-overlay data-picked={ws.selection ? "" : undefined}>
          <div use:view={cardMount}></div>
        </aside>
      </div>
    {/if}
    <div class="scale-at" class:over-notes={!!cardMount}><ScaleMark m_per_px={ws.frame?.m_per_px} dark={darkPicture || !!ws.frame?.dark} /></div>
    {#if ws.adding && ws.adding.a_au === null}{@render addingNote(ws.adding)}{:else if undoNote}<p class="undo-note" role="status">{undoNote}</p>{:else if clipNote}<p class="undo-note clip-note" role="status" data-clip-note>{clipNote}</p>{/if}
  </div>
  <div class="wordsline" data-words-line>
    <p class="words" data-frame-words data-refining={ws.frame?.refining ? "" : undefined}>{#if ws.frame?.refining}<span class="refining">Refining…</span> {/if}{#if legend}<span data-composite-legend data-mapped={legend.mapped ? "yes" : "no"}>{legend.text}</span> {/if}{ws.frame?.words ?? ""}</p>
    {@render viewLead?.()}
    {#if viewSpec && ws.view}<ViewChips spec={viewSpec} choice={ws.view} {level} onchange={setView} metered={ws.metered ?? null} zoom={ws.zoom ?? null} onzoom={askZoom} ontake={takePostcard} onblend={askBlend} />{/if}
  </div>
</main>
{:else}
<main class="stage" style:--viewbar-h={viewbarH ? `${viewbarH}px` : undefined} style:--chart-top={chartTop ? `${chartTop}px` : undefined} data-viewbar={viewSpec ? "" : undefined} data-desk={desk} data-screen={ws.screen} data-page={cardMount ? undefined : ""} data-lens={lensId} data-branch={ws.branch ? "open" : ahead ? "ahead" : undefined}>
  {#if ws.branch}<div class="branch-stamp" aria-hidden="true">What if · not kept</div>{/if}
  {#if (viewSpec && ws.view) || viewLead}<div class="viewbar" bind:clientHeight={viewbarH} data-chart-overlay><div class="viewrow">{@render viewLead?.()}{#if viewSpec && ws.view}<ViewControls spec={viewSpec} choice={ws.view} onchange={setView} metered={ws.metered ?? null} bar="none" />{/if}</div></div>{/if}
  <!-- The camera bar (CB1): one bar and shutter at the foot of every view, at every level and in every style. -->
  {#if viewSpec && ws.view}<div class="camera-at"><div class="camera-box" data-chart-overlay><CameraBar spec={viewSpec} choice={ws.view} {level} onchange={setView} metered={ws.metered ?? null} zoom={ws.zoom ?? null} onzoom={askZoom} ontake={takePostcard} onblend={askBlend} /></div></div>{/if}
  <div class="area-chart" bind:this={chartEl}>{#if chartMount}{#key openings}<div class="fill" use:view={chartMount}></div>{/key}{/if}</div>
  <nav class="tools" aria-label="Tools" data-chart-overlay>
    {@render find()}
    {#if partShows("tools", desk, "select")}<ToolButton label="Select" icon="M5 3l14 8-6 2-2 6z" pressed={true} />{/if}
    {#if hasTool(ws.lens, "undo") && (partShows("tools", desk, "undo") || ws.branch)}<ToolButton label="Undo" icon="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" keyhint="Control+Z" disabled={ws.undo.length === 0 || ws.mode !== "edit" || !!ws.branch} onclick={() => undo(true)} />
    <ToolButton label="Redo" icon="M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3" keyhint="Control+Shift+Z" disabled={ws.redo.length === 0 || ws.mode !== "edit" || !!ws.branch} onclick={() => undo(false)} />{/if}
    {@render extraTools?.()}
    {#if clipArmed}<ToolButton label={tool("copy").label} icon="M8 8h11v11H8zM5 16V5h11" keyhint={tool("copy").key} disabled={!ws.selection} onclick={copyBody} />{/if}
    {#if clipArmed}<ToolButton label={tool("add").label} icon="M12 5v14M5 12h14" keyhint={tool("add").key} onclick={openAdd} />{/if}
    {#if clipArmed && openAddConstruct}<ToolButton label={tool("add_construct").label} icon="M4 12h4M16 12h4M8 9h8v6H8zM12 5v4M12 15v4" onclick={openAddConstruct} />{/if}
    {#if clipArmed && cuttable}<ToolButton label="Cut" icon="M6 4l12 16M18 4L6 20M4 18a2 2 0 1 0 4 0M16 18a2 2 0 1 0 4 0" keyhint="Control+X" onclick={cutBody} />{/if}
    {#if partShows("tools", desk, "keys")}<ToolButton label="Keyboard shortcuts" icon="M3 7h18v10H3zM7 11h1M11 11h1M15 11h2M7 14h10" keyhint="?" onclick={openKeys} />{/if}
  </nav>
  {#if undoNote}<p class="undo-note" role="status">{undoNote}</p>{/if}
  {#if ws.adding && ws.adding.a_au === null}
    {@render addingNote(ws.adding)}
  {:else if clipNote}<p class="undo-note clip-note" role="status" data-clip-note>{clipNote}</p>{/if}
  <aside class="area-card" aria-label={ws.screen === "physics" ? "Draft" : "Selected body"} data-picked={ws.selection ? "" : undefined} data-sheet={partShows("card-sheet", desk) ? "" : undefined}>{#if partShows("card-sheet", desk) && ws.selection}<button type="button" class="sheet-close" data-sheet-close onclick={() => ws.select(null)}>Close</button>{/if}{#if cardMount}<div use:view={cardMount} data-chart-overlay></div>{/if}</aside>
</main>
{/if}

<style>
  /* The one frame (track UF1): the picture takes every pixel the line under it leaves. */
  .stage.framed {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .framed .picture {
    position: relative;
    flex: 1 1 0;
    min-height: 0;
    overflow: hidden;
  }
  .framed .area-chart {
    position: absolute;
    inset: 0;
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
  .card-at {
    position: absolute;
    z-index: 2;
    top: 12px;
    right: 12px;
    /* Clear of the camera's own tools in the corner under it. */
    bottom: 124px;
    width: 386px;
    pointer-events: none;
  }
  .card-at.stowed {
    width: auto;
  }
  @media (max-width: 760px) {
    .card-at:not(.stowed) {
      z-index: 6;
      inset: auto 0 0;
      width: auto;
      max-height: 42%;
      display: flex;
    }
    .card-at.tall:not(.stowed) {
      max-height: calc(100% - 56px);
    }
    .card-close.grow.grow {
      display: block;
      right: 48px;
    }
    .card-close.card-close {
      right: 0;
      top: auto;
      bottom: 100%;
    }
    .framed .area-card {
      flex: 1;
      max-height: none;
      overflow: auto;
      overscroll-behavior: contain;
      padding: 8px 12px 12px;
      background: var(--sse-ground);
      border-top: var(--sse-line) solid var(--sse-ink);
      box-shadow: 0 -6px 18px rgb(0 0 0 / 0.14);
    }
    /* The low sheet is the one thing that scrolls: an opened figure's own scroller inside it hid its line. */
    .framed .area-card :global([data-dock]) {
      position: static;
      max-height: none;
      overflow: visible;
    }
  }
  .card-at > * {
    pointer-events: auto;
  }
  .framed .area-card {
    position: relative;
    inset: auto;
    width: auto;
    max-height: 100%;
    box-sizing: border-box;
    margin: 0;
  }
  .framed .area-card[hidden] {
    display: none;
  }
  .card-close {
    position: absolute;
    right: 100%;
    top: 0;
    min-width: 44px;
    min-height: 44px;
    font: inherit;
    color: var(--sse-ink);
    background: var(--sse-ground);
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: var(--sse-radius);
    cursor: pointer;
  }
  .card-close.grow {
    display: none;
  }
  .card-tab {
    min-height: 44px;
    padding: 0 12px;
    font-family: var(--sse-font-display);
    font-size: 16px;
    color: var(--sse-ink);
    background: color-mix(in srgb, var(--sse-ground) 90%, transparent);
    border: var(--sse-line) solid var(--sse-ink-muted);
    border-radius: var(--sse-radius);
    cursor: pointer;
  }
  /* The system's picture has "About this picture" in that corner; the bar stands on it. */
  .scale-at.over-notes {
    bottom: 50px;
  }
  .framed .undo-note {
    left: 76px;
    top: 16px;
    z-index: 3;
  }
  /* Beside the picture's own figures (top left on the ground), never over them. */
  @media (min-width: 1100px) {
    .framed .undo-note {
      left: 356px;
      max-width: min(560px, calc(100% - 372px));
    }
  }
  .wordsline {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px 10px;
    padding: 4px 12px;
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
  .refining {
    color: var(--sse-accent-ink);
  }
  /* A phone (UF5; design 17.9): the same frame, whole on the screen. The picture takes what the bar, this line and the
     time leave; the rail, the card and the chips are sheets over its foot, so nothing is in the page below it. */
  @media (max-width: 760px) {
    .stage.framed {
      display: flex;
    }
    .stage.framed[data-framed] .area-chart {
      position: absolute;
      inset: 0;
      height: auto;
      padding: 0;
      border-bottom: 0;
    }
    .stage.framed[data-framed] .area-chart .fill {
      position: relative;
      height: 100%;
      overflow: visible;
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
    .framed .undo-note {
      left: 12px;
      top: 64px;
    }
    .wordsline {
      padding: 4px 10px;
    }
    .words {
      flex-basis: 100%;
      font-size: 12px;
    }
  }
  .branch-stamp {
    position: absolute;
    top: 14px;
    left: 50%;
    transform: translateX(-50%) rotate(-1deg);
    z-index: 3;
    padding: 2px 10px;
    border: var(--sse-line) solid var(--sse-accent);
    color: var(--sse-accent-ink);
    font-family: var(--sse-font-mono);
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    background: var(--sse-ground);
    pointer-events: none;
  }
  .stage[data-branch] {
    outline: 2px dashed var(--sse-accent);
    outline-offset: -4px;
  }
  .stage {
    position: relative;
    min-height: 0;
  }
  .area-chart,
  .fill {
    position: absolute;
    inset: 0;
  }
  .area-chart .fill {
    position: relative;
    height: 100%;
  }
  .stage[data-screen="cutaway"] .area-chart,
  .stage[data-screen="compare"] .area-chart,
  .stage[data-screen="life"] .area-chart {
    inset: 24px 428px 24px 96px;
    overflow: auto;
  }
  .stage[data-page] .area-chart {
    inset: 24px 24px 24px 96px;
    overflow: auto;
  }
  .stage[data-page] .area-chart .fill {
    height: auto;
    min-height: 100%;
    padding: 0 0 24px;
  }
  .stage[data-page] .area-card {
    display: none;
  }
  .viewbar {
    position: absolute;
    left: 96px;
    top: 16px;
    right: 440px;
    z-index: 2;
    pointer-events: none;
  }
  .viewrow {
    display: flex;
    align-items: flex-end;
    gap: 14px;
    pointer-events: none;
  }
  .viewrow > :global(*) {
    pointer-events: auto;
  }
  .viewbar > :global(*) {
    pointer-events: auto;
    width: fit-content;
  }
  .stage[data-viewbar] .undo-note {
    top: calc(var(--viewbar-h, 68px) + 16px);
  }
  .stage[data-viewbar][data-screen="cutaway"] .area-chart,
  .stage[data-viewbar][data-screen="compare"] .area-chart,
  .stage[data-viewbar][data-page] .area-chart {
    top: calc(var(--viewbar-h, 68px) + 16px);
  }
  /* Above the picture's own foot row (back crumb, About this picture, Orbit / Look around / Fly), never over it. */
  .camera-at {
    position: absolute;
    left: 96px;
    right: 440px;
    bottom: 104px;
    z-index: 3;
    display: flex;
    justify-content: center;
    pointer-events: none;
  }
  /* The row spans the chart so the bar can sit in its middle; only the bar itself lies over the chart (a world's name
     beside the bar is clear of it: chart-feel, Pluto at its measured place, 12 Dec 2026). */
  .camera-at > .camera-box {
    pointer-events: auto;
  }
  .stage[data-page] .camera-at {
    right: 24px;
  }
  .tools {
    position: absolute;
    left: 24px;
    top: 24px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .undo-note {
    position: absolute;
    left: 88px;
    top: 24px;
    margin: 0;
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  /* A page of lists and cards starts at its top: there a notice lies at the foot, over nothing being read. */
  .stage:not(.framed):not([data-viewbar]) .undo-note {
    top: auto;
    bottom: 16px;
  }
  .type-add {
    margin-left: 6px;
    padding: 0 4px;
    border: 0;
    border-bottom: var(--sse-line) dotted var(--sse-accent-ink);
    background: none;
    color: var(--sse-accent-ink);
    font: inherit;
    cursor: pointer;
  }
  .clip-note {
    top: 48px;
    padding: 4px 8px;
    background: var(--sse-ground);
    max-width: min(560px, calc(100% - 520px));
  }
  .area-card {
    position: absolute;
    right: 24px;
    top: 24px;
    width: 380px;
    max-height: calc(100% - 110px);
    overflow: auto;
    padding: 0 6px 6px 0;
  }
  /* Close over a world's ground (within half a radius, the way down): the card folds to its edge so the ground has the
     whole view, and slides back while the pointer or the keyboard is on it (trailer check on the RTX 4070, 9 Dec). */
  @media (min-width: 761px) {
  .stage:has(:global([data-close-ground])) .area-card {
    transform: translateX(calc(100% - 36px));
    opacity: 0.55;
    transition:
      transform var(--sse-motion-short, 160ms) ease-out,
      opacity var(--sse-motion-short, 160ms) ease-out;
  }
  .stage:has(:global([data-close-ground])) .area-card:hover,
  .stage:has(:global([data-close-ground])) .area-card:focus-within {
    transform: none;
    opacity: 1;
  }
  }
  @media (max-width: 760px) {
    .tools {
      display: none;
    }
    .stage {
      display: contents;
    }
    .viewbar {
      position: static;
      padding: 8px 12px 6px;
      pointer-events: auto;
    }
    /* The camera bar sits in the flow on a phone, under the view controls and over the picture's top edge. */
    .camera-at {
      position: static;
      padding: 0 12px 6px;
    }
    /* The folded rail's button (Run) heads the view controls on its own line, where the chips row was. */
    .viewrow {
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
    }
    .area-chart {
      position: relative;
      height: max(200px, min(44vh, calc(100dvh - var(--chart-top, 0px) - var(--sse-ruler-h, 0px))));
      border-bottom: var(--sse-line) solid var(--sse-ink);
    }
    .area-chart .fill {
      position: absolute;
    }
    .stage:not([data-screen="system"]) .area-chart {
      height: 72dvh;
    }
    .stage:not([data-screen="system"]) .area-chart .fill {
      overflow: auto;
    }
    .stage:is([data-screen="physics"], [data-screen="cutaway"], [data-screen="compare"], [data-screen="life"], [data-page]) .area-chart {
      height: auto;
    }
    .stage:is([data-screen="physics"], [data-screen="cutaway"], [data-screen="compare"], [data-screen="life"], [data-page]) .area-chart .fill {
      position: relative;
    }
    .stage[data-screen="cutaway"] .area-chart,
    .stage[data-screen="compare"] .area-chart,
    .stage[data-screen="life"] .area-chart,
    .stage[data-page] .area-chart {
      inset: auto;
      padding: 12px 16px;
    }
    /* The view controls are in the flow on a phone, so nothing is pushed down under them: the wide screen's offset
       (top: the controls' height) only shifted the page down over the stuck ruler, and the landing site's times of day
       and Land sat under it where no press could reach them (3 Dec 2026). */
    .stage[data-viewbar]:is([data-screen], [data-page]) .area-chart {
      top: auto;
    }
    .undo-note {
      position: absolute;
      left: 88px;
      top: 24px;
      margin: 0;
      font-size: 13px;
      color: var(--sse-ink-muted);
    }
    .area-card {
      position: static;
      width: auto;
      max-height: none;
      overflow: visible;
      /* A card opening from its body (U12) slides a little sideways; it must never make the page scroll. */
      overflow-x: clip;
      margin: 16px 16px 24px;
      padding: 0 6px 6px 0;
    }
  }
  .sheet-close {
    display: none;
  }
  /* The phone's Run frame (three desks design section 8): the card is a sheet that comes up only on a press, over the
     foot of the picture, and goes with Close or Esc. */
  @media (max-width: 760px) {
    .area-card[data-sheet]:not([data-picked]) {
      display: none;
    }
    .area-card[data-sheet][data-picked] {
      position: fixed;
      top: auto;
      left: 0;
      right: 0;
      bottom: 0;
      width: auto;
      box-sizing: border-box;
      z-index: 30;
      max-height: 60dvh;
      margin: 0;
      padding: 8px 12px 12px;
      overflow: auto;
      background: var(--sse-ground);
      border-top: var(--sse-line) solid var(--sse-ink);
      box-shadow: 0 -6px 18px rgb(0 0 0 / 0.14);
    }
    .area-card[data-sheet] .sheet-close {
      display: block;
      margin: 0 0 8px auto;
      min-height: 44px;
      padding: 0 16px;
      font: inherit;
      border: var(--sse-line) solid var(--sse-ink);
      border-radius: var(--sse-radius);
      background: transparent;
      color: var(--sse-ink);
    }
  }
  @media (max-width: 760px) {
    .clip-note {
      position: static;
      max-width: none;
      margin: 8px 16px;
    }
  }
</style>
