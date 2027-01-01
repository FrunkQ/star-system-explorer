<!--
  The screens runtime (H8.3, V3): mounts a checked screen document onto a
  player scene, the same on a player's device, in the composer's preview and
  in a printed report. The document decides everything: which views, where
  (its layout's areas), with which parameters, and what each item shows
  (`bind`). Views that fill a box (a chart) get one; the rest grow with what
  they show. Selection is shared by the views of one screen. Each item's
  `controls` (AT13) reach its view as `ctx.controls`; a part with every
  control off is a picture, made inert so nothing in it is reachable.
  `still` makes every part a picture (a clean output for a stream, PB8).
  `freedom` is the screen's dial stop (PV1): a control is drawn only when its rung is at or under it.
  `frame` puts the screen in the one frame (UF5): its one picture fills the frame and hands over its words, scale and
  Home, and its other parts are the info panel's sections (seat-frame.ts `pictureOf`). A screen that is not one picture
  keeps its own arrangement and scrolls inside the frame. Without `frame` (a preview, a stream, a tabletop) nothing
  changes.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { InfoPanel, onPhone } from "../../../chart-grammar/src/index.ts";
  import { boundScene, controlsAt, pictureOf, type SeatFill, type ViewChoice, withLive, type Freedom, type CheckedScreen, type Mark, type PlayerContext, type PlayerScene, type PlayerSubject, type Vocab, type ViewHandle, type LandingGround, type LandingShow, type Shown } from "../../../ui-contract/src/index.ts";

  let {
    screen,
    scene,
    vocab,
    mark,
    selection = $bindable(null),
    compact = false,
    live,
    landing,
    landingView,
    picture,
    flight,
    ground,
    shown,
    brand,
    still = false,
    places = {},
    controlSet,
    freedom = "adjust",
    frame,
    ownView,
    panel,
    panelOpen = $bindable(!onPhone()),
    foot,
  }: {
    /** The one frame's hook: what the picture hands over, or null when it goes. */
    frame?: (fill: SeatFill | null) => void;
    /** The view this seat chose with the frame's chips. */
    ownView?: () => ViewChoice | null;
    /** The info panel's heading in the frame. */
    panel?: { kind: string; name: string };
    /** Whether that panel is open: the page keeps it, since a theme with words of its own mounts this afresh. */
    panelOpen?: boolean;
    /** After the parts: in the frame's panel, or under the arrangement. */
    foot?: Snippet;
    /** The system this screen is at, for the picture the game master's chart draws (PlayerContext `picture`). */
    picture?: PlayerContext["picture"];
    /** The party's ship for its own display (PlayerContext `flight`). */
    flight?: PlayerContext["flight"];
    freedom?: Freedom; controlSet?: import("../../../ui-contract/src/index.ts").ControlSet; still?: boolean; places?: Record<string, PlayerScene>; screen: CheckedScreen; scene: PlayerScene; vocab: Vocab; mark?: (s: PlayerSubject) => Mark; selection?: string | null; compact?: boolean; live?: Record<string, boolean>; landing?: () => LandingShow | null; landingView?: PlayerContext["landing_view"]; ground?: LandingGround; shown?: () => Shown | null; brand?: PlayerContext["brand"] } = $props();

  const handles: { h: ViewHandle<PlayerScene>; m: CheckedScreen["mounts"][number] }[] = [];
  // A box that holds a place (PB13 part 2) draws that place's scene; the rest draw what was sent.
  const sceneFor = (m: CheckedScreen["mounts"][number]) => (m.place ? (places[m.place.scope] ?? null) : scene);
  $effect(() => {
    void scene;
    void places;
    for (const x of handles) {
      const s = sceneFor(x.m);
      if (s) x.h.update(boundScene(s, x.m.bind));
    }
  });
  // In the one frame: which part is the picture. A box that holds another place is never it: the level line says where
  // the screen is, and that would be somewhere else.
  const pic = $derived.by(() => {
    if (!frame || compact) return null;
    const i = pictureOf(screen.doc.layout, screen.mounts.map((m) => m.module.box === "fill"));
    return i === null || screen.mounts[i]!.place ? null : screen.mounts[i]!;
  });
  const beside = $derived(pic ? screen.mounts.filter((m) => m !== pic) : []);
  const hasPanel = $derived(!!pic && (beside.length > 0 || !!foot));
  let stageW = $state(0);
  // Beside the picture where there is room for both; over its edge otherwise (InfoPanel is at most 360 px, 12 px in).
  const panelRoom = $derived(hasPanel && panelOpen && stageW >= 900 ? 384 : 0);
  // A press on a thing opens its card; on a phone the card is a sheet and waits for that press.
  const pickThing = (a: string | null) => {
    selection = a;
    if (a && onPhone()) panelOpen = true;
  };
  function view(node: HTMLElement, m: CheckedScreen["mounts"][number]) {
    // A placed box is about its own thing (the bookmark's selection), not the screen's shared selection.
    const own = m.place;
    const framed = !!frame && m === pic;
    // The frame knows it holds a picture before the part has said a word; a part that says none leaves the screen's.
    if (framed) frame({ words: "" });
    // The words are read as they stand: a tag named or dressed after the part opened shows at once.
    const ctx: PlayerContext = { params: withLive(m.params, m.module.params ?? [], live), get vocab() { return vocab; }, selection: own ? () => own.focus ?? null : () => selection, select: own ? () => {} : pickThing, ...(mark ? { mark } : {}), ...(landing ? { landing: () => landing() } : {}), ...(landingView ? { landing_view: landingView } : {}), ...(ground ? { ground } : {}), ...(picture ? { picture: () => (own ? null : picture()) } : {}), ...(flight ? { flight: () => flight() } : {}), ...(shown ? { shown: () => shown() } : {}), ...(brand ? { brand: () => brand() } : {}), controls: still ? Object.fromEntries(Object.keys(m.controls).map((k) => [k, false])) : controlsAt(m.module.switchable, m.controls, freedom), ...(controlSet ? { control_set: controlSet } : {}), ...(framed ? { frame: (f: SeatFill | null) => frame!(f), own_card: !hasPanel, view: () => ownView?.() ?? null } : {}) };
    const h = m.module.mount(node, ctx, boundScene(sceneFor(m)!, m.bind)) as ViewHandle<PlayerScene>;
    const entry = { h, m };
    handles.push(entry);
    return { destroy: () => (handles.splice(handles.indexOf(entry), 1), h.dispose(), framed && frame?.(null)) };
  }
  const layout = $derived(screen.doc.layout);
  // A part whose every control is above the dial is a picture at this stop, as one the layout switched off is.
  const offAt = (m: CheckedScreen["mounts"][number]) => {
    const on = controlsAt(m.module.switchable, m.controls, freedom);
    const ids = (m.module.switchable ?? []).map((c) => c.id);
    return ids.length > 0 && ids.every((k) => !on[k]);
  };
</script>

{#snippet part(m: CheckedScreen["mounts"][number])}
    <section class="area area-{m.area}" class:boxed={m.module.box === "fill"} class:solo={screen.mounts.length === 1 && !compact} data-view={m.module.id} data-area={m.area} aria-label="{m.module.id.replace('sse.view.', '')} ({m.area})" inert={still || m.picture || offAt(m) || freedom === "watch"} data-picture={still || m.picture || offAt(m) || undefined} data-placed={m.place?.scope}>
      {#if m.place?.title}<p class="placed" data-place-title>{m.place.title}</p>{/if}
      {#if sceneFor(m)}<div class="fill" use:view={m}></div>{:else}<p class="placed">Reading {m.place?.title ?? "that place"}…</p>{/if}
    </section>
{/snippet}

{#if pic}
<div class="screen framed" data-screen-id={screen.doc.id} data-layout={layout} data-seat-framed bind:clientWidth={stageW}>
  {#key `${JSON.stringify(live ?? {})}|${freedom}|${screen.doc.id}:${pic.area}:${pic.module.id}`}
    <div class="pic" style:right="{panelRoom}px">{@render part(pic)}</div>
  {/key}
  {#if hasPanel}
    <InfoPanel kind={panel?.kind ?? screen.doc.label} name={panel?.name ?? screen.doc.label} open={panelOpen} onopen={(o) => (panelOpen = o)}>
      {#key `${JSON.stringify(live ?? {})}|${freedom}`}
        {#each beside as m (`${screen.doc.id}:${m.area}:${m.module.id}`)}<div class="beside">{@render part(m)}</div>{/each}
      {/key}
      {@render foot?.()}
    </InfoPanel>
  {/if}
</div>
{:else}
<div class="screen layout-{layout}" class:compact data-screen-id={screen.doc.id} data-layout={layout}>
  {#key `${JSON.stringify(live ?? {})}|${freedom}`}
  <!-- Keyed by the screen and the view as well as the area: another screen document (a landing sent to the table) remounts its views. -->
  {#each screen.mounts as m (`${screen.doc.id}:${m.area}:${m.module.id}`)}
    {@render part(m)}
  {/each}
  {/key}
</div>
{@render foot?.()}
{/if}

<style>
  .area {
    position: relative;
  }
  .boxed .placed {
    position: absolute;
    top: 6px;
    left: 10px;
    z-index: 1;
    pointer-events: none;
  }
  .placed {
    margin: 0 0 4px;
    font-size: 12px;
    letter-spacing: var(--sse-label-tracking);
    text-transform: var(--sse-label-case);
    color: var(--sse-ink-muted);
  }
  /* The one frame (UF5): the picture is the whole of it, with no box of its own; the rest are the panel's sections. */
  .screen.framed {
    position: absolute;
    inset: 0;
    display: block;
  }
  .pic {
    position: absolute;
    inset: 0;
  }
  .framed .pic > .area {
    height: 100%;
    border: 0;
    border-radius: 0;
    box-shadow: none;
  }
  .beside + .beside {
    margin-top: 12px;
    padding-top: 12px;
    border-top: var(--sse-line) solid var(--sse-rule);
  }
  .screen {
    display: grid;
    gap: 20px;
    align-items: start;
  }
  .compact {
    gap: 12px;
  }
  .boxed {
    height: 460px;
    overflow: hidden;
    border: var(--sse-frame-width) solid var(--sse-frame-line);
    border-radius: var(--sse-frame-radius);
    box-shadow: var(--sse-frame-shadow);
  }
  .compact .boxed {
    height: 300px;
  }
  /* A screen of one filling view (the Landing screen) takes the page's height, less the bars above and below. */
  .boxed.solo {
    height: max(460px, calc(100dvh - 190px));
  }
  .boxed .fill {
    height: 100%;
  }
  /* grid: a large first area, a side column, then full-width rows. */
  .layout-grid {
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr);
    grid-template-areas:
      "a a b"
      "a a b"
      "c d b"
      "e e e"
      "f f f";
  }
  .compact.layout-grid {
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
    grid-template-areas: "a b" "c b" "d b" "e e" "f f";
  }
  .layout-grid .area-a { grid-area: a; }
  .layout-grid .area-b { grid-area: b; }
  .layout-grid .area-c { grid-area: c; }
  .layout-grid .area-d { grid-area: d; }
  .layout-grid .area-e { grid-area: e; }
  .layout-grid .area-f { grid-area: f; }
  /* stack: one column, in area order. */
  .layout-stack,
  .layout-page {
    grid-template-columns: minmax(0, 1fr);
  }
  /* flow: tiles that wrap. */
  .layout-flow {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
  }
  .layout-stack .area,
  .layout-flow .area,
  .layout-page .area {
    order: var(--o, 0);
  }
  .area-1 { --o: 1; }
  .area-2 { --o: 2; }
  .area-3 { --o: 3; }
  .area-4 { --o: 4; }
  .area-5 { --o: 5; }
  .area-6 { --o: 6; }
  .area-7 { --o: 7; }
  .area-8 { --o: 8; }
  /* page: a printable report, one column at reading width. */
  .layout-page {
    max-width: 760px;
    margin: 0 auto;
  }
  @media print {
    .layout-page .area {
      break-inside: avoid;
    }
    .boxed {
      box-shadow: none;
    }
  }
  @media (max-width: 760px) {
    .layout-grid,
    .compact.layout-grid {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: "a" "b" "c" "d" "e" "f";
      gap: 14px;
    }
    .boxed {
      height: 320px;
    }
    .boxed.solo {
      height: max(320px, calc(100dvh - 170px));
    }
  }
</style>
