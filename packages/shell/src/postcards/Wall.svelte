<script lang="ts">
  // The wall (PC3, design section 6): this campaign's postcards, then postcards opened from outside (visits), then the
  // sets from packs. A row of stamps; press a picture and it goes there, its name and it opens as a card. Presentation only.
  import { untrack } from "svelte";
  import { addCard, constant, laterThan, withGmOnly, withTravel, isTravelogue, type Approach, chosenLens, envelope, nextCardId, STARTER_IDS, universeOf, type Card, type Postcard, type PostcardSet, type PostcardView, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import CardFace from "./Card.svelte";
  import { DAY_S, spanWords } from "../../../chart-grammar/src/index.ts";
  import { keepStamp, stampFor, withStamp } from "../../../ui-contract/src/index.ts";
  import { goPostcard, visits, PASTE_CLIP_EVENT, ROUTE_FRONT_EVENT } from "./visits.svelte.ts";
  import { howToOpen } from "./arrive.ts";
  import { packForSending } from "./pack.ts";
  import { loadSets, postcardSets } from "./sets.svelte.ts";

  let { ctx, scene }: { ctx: ViewContext; scene: SystemScene } = $props();
  const ws = $derived(ctx.workspace);

  // Every kept view is a postcard (Alex 11 Dec 2026: "Everything is just a postcard"): one kept without a camera, or on a
  // screen that draws no picture yet, is on the wall too, and its card says why it has no picture. Every one is kept with
  // its date fixed (makeCard); one that still follows the campaign's now (hand-made data) is fixed by "Open on the
  // wall" in the Keep a postcard list.
  const own = $derived((ws.bookmarks ?? []).filter((b): b is Card & { at_yr: number } => b.at_yr !== null));
  const ownCards = $derived(own.map((b) => envelope(b, { how: "here" }, { id: b.id, name: b.name })));
  let openId = $state<string | null>(null);
  $effect(() => {
    if (visits.open) {
      openId = `visit:${visits.open}`;
      visits.open = null;
    } else if (visits.own) {
      openId = visits.own;
      visits.own = null;
    }
  });
  const opened = $derived.by((): { card: Postcard; visiting: boolean } | null => {
    if (!openId) return null;
    if (openId.startsWith("set:")) {
      for (const set of postcardSets.list) {
        const c = set.cards.find((x) => `set:${set.id}:${x.id}` === openId);
        if (c) return { card: c, visiting: true };
      }
      return null;
    }
    if (openId.startsWith("visit:")) {
      const v = visits.list.find((x) => `visit:${x.id}` === openId);
      return v ? { card: v, visiting: true } : null;
    }
    const c = ownCards.find((x) => x.id === openId);
    return c ? { card: c, visiting: false } : null;
  });
  // A story's cards say how long after the one before each is: "6.6 years later". Days are told whole, as a story does.
  const whole = (s: number) => (s >= 0.9 * DAY_S && s < constant("yr_julian") ? Math.round(s / DAY_S) * DAY_S : s);
  const laterIn = (set: PostcardSet) => new Map([...laterThan(set)].map(([id, s]) => [id, `${spanWords(whole(s) / constant("yr_julian"))} later`]));
  const openedLater = $derived.by(() => {
    const set = postcardSets.list.find((x) => openId?.startsWith(`set:${x.id}:`));
    return set && opened ? (laterIn(set).get(opened.card.id) ?? null) : null;
  });
  let stamps = $state<Record<string, string>>({});
  // Stamps drawn for cards that had none, saved into the campaign's bookmarks when the card is put down.
  const toSave: Record<string, string> = {};
  function saveStamps() {
    let list = untrack(() => ws.bookmarks ?? []);
    const before = list;
    for (const [id, uri] of Object.entries(toSave)) (list = withStamp(list, id, uri)), delete toSave[id];
    if (list.some((b, i) => b !== before[i])) ws.bookmarks = list;
  }
  $effect(() => {
    void openId;
    untrack(saveStamps);
    return () => untrack(saveStamps);
  });
  const stampOf = (c: Postcard, visiting: boolean) => (visiting ? (c.stamp ?? null) : (stamps[c.id] ?? c.bookmark.stamp ?? stampFor(scene.system, c.id)));

  // The sets from packs (PC6): the base set, then any the stack carries.
  $effect(() => {
    void loadSets(ctx.session.stack().base);
  });

  let kernel = $state("");
  $effect(() => {
    void ctx.session.kernelVersion().then((v) => (kernel = v));
  });
  const packs = $derived(ctx.session.stack().base.map((p) => ({ id: p.id, version: p.version })));

  const openedSet = $derived(postcardSets.list.find((x) => openId?.startsWith(`set:${x.id}:`)));
  function keep(c: Postcard) {
    if (c.world.how !== "clip") return;
    window.dispatchEvent(new CustomEvent(PASTE_CLIP_EVENT, { detail: JSON.stringify(c.world.clip) }));
  }
  // FC3b: a card seen under another lens, HUD or sky kept as a new postcard beside it (the first is unchanged); the new
  // one opens, and draws its own stamp.
  function keepNew(c: Postcard, view: PostcardView) {
    const list = ws.bookmarks ?? [];
    const { stamp: _stamp, ...rest } = c.bookmark;
    const words = [chosenLens(view).name, view.hud ? "HUD" : null, view.sky === false ? "no sky" : null].filter(Boolean).join(", ");
    const b: Card = { ...rest, id: nextCardId(list), name: `${c.name} (${words})`, view };
    ws.bookmarks = addCard(list, b);
    openId = b.id;
  }
  // A system the card is of is opened if it has to be (postcards/arrive.ts); one nothing here carries is only looked at.
  const reachable = (c: Postcard, set?: PostcardSet) => {
    if (c.bookmark.scope === scene.system || (set?.here && c.bookmark.scope === set.here)) return true;
    const stack = ctx.session.stack().base;
    if (howToOpen(c.bookmark.scope, stack, STARTER_IDS)) return true;
    // One of this campaign's own is of a system already in it; one from elsewhere is only looked at.
    return !set && ownCards.includes(c) && universeOf(c.bookmark.scope) === universeOf(scene.system);
  };
  const newer = (c: Postcard) => (c.world.how !== "here" && c.world.made_with && kernel && c.world.made_with !== kernel ? kernel : null);
</script>

<!-- The picture goes where it was taken, in one press; the name under it opens the card, to turn over or send. -->
{#snippet tile(c: Postcard, stamp: string | null, id: string, set?: PostcardSet, later?: string)}
  <li class="tile" data-travelogue={isTravelogue(c.bookmark) ? "" : undefined}>
    {#if reachable(c, set)}
      <button type="button" class="picture" data-postcard-press={c.id} aria-label={`Go to ${c.name}`} title="Go there" onclick={() => goPostcard(c, set)}>{#if stamp}<img src={stamp} alt="" />{:else}<span class="blank"></span>{/if}<span class="there" aria-hidden="true">Go there</span></button>
    {:else}
      <button type="button" class="picture" tabindex="-1" aria-hidden="true" onclick={() => (openId = id)}>{#if stamp}<img src={stamp} alt="" />{:else}<span class="blank"></span>{/if}</button>
    {/if}
    <button type="button" class="words" data-postcard-tile={c.id} title="Open the card" onclick={() => (openId = id)}>{#if later}<span class="later" data-postcard-later>{later}</span>{/if}<span class="name">{isTravelogue(c.bookmark) ? "▶ " : ""}{c.name}</span>{#if c.bookmark.gm_only}<span class="hidden-mark" data-postcard-hidden>Hidden from the store</span>{/if}</button>
  </li>
{/snippet}

<section class="wall" data-postcard-wall aria-label="Postcards">
  {#if opened}
    <div class="opened">
      <button type="button" class="back" data-postcard-close onclick={() => (openId = null)}>← All postcards</button>
      {#key opened.card.id}
        <CardFace
          {ctx}
          {scene}
          card={opened.card}
          later={openedLater}
          visiting={opened.visiting}
          stamp={stampOf(opened.card, opened.visiting)}
          reachable={reachable(opened.card, openedSet)}
          newer={newer(opened.card)}
          {packs}
          ongo={() => goPostcard(opened.card, openedSet, true)}
          {...opened.visiting && opened.card.world.how === "clip" ? { onkeep: () => keep(opened.card) } : {}}
          onstamp={(uri) => {
            if (opened.visiting) return;
            stamps = { ...stamps, [opened.card.id]: uri };
            keepStamp(scene.system, opened.card.id, uri);
            // Saved with the campaign (FC1b) the first time a card has one, once the card is put down (changing the
            // list while it is open would draw the front again); a card that has one keeps it.
            if (!opened.card.bookmark.stamp) toSave[opened.card.id] = uri;
          }}
          shared={!!ws.shared}
          onpack={(leave) => packForSending(ctx, scene, opened.card.bookmark, { packs, kernel, credit: [], asTable: !!ws.shared || leave })}
          {...opened.visiting ? {} : { onkeepnew: (v: PostcardView) => keepNew(opened.card, v), ongmonly: (on: boolean) => (ws.bookmarks = withGmOnly(ws.bookmarks ?? [], opened.card.id, on)), onrouteback: () => window.dispatchEvent(new CustomEvent(ROUTE_FRONT_EVENT, { detail: opened.card.id })), ontravel: (t: Approach | null) => (ws.bookmarks = withTravel(ws.bookmarks ?? [], opened.card.id, t)) }}
          others={opened.visiting ? [] : ownCards.filter((x) => x.id !== opened.card.id && x.bookmark.scope === opened.card.bookmark.scope).map((x) => ({ id: x.id, name: x.name }))}
        />
      {/key}
    </div>
  {:else}
    <h2>Postcards</h2>
    <p class="lede">A postcard is where you were and how you were looking: the place, the date and the exact camera. It takes you back there, frames what players see, and travels to anyone. Press a picture to go there; press its name to open the card.</p>
    <h3>This campaign</h3>
    {#if ownCards.length}
      <ul class="row" data-postcard-row="campaign">
        {#each ownCards as c (c.id)}
          {@const s = stampOf(c, false)}
          {@render tile(c, s, c.id)}
        {/each}
      </ul>
    {:else}
      <p class="quiet" data-postcard-none>None yet. Press Take a postcard on any view, or Keep a postcard (B).</p>
    {/if}
    {#if visits.list.length}
      <h3>Opened here</h3>
      <ul class="row" data-postcard-row="visits">
        {#each visits.list as c (c.id)}
          {@render tile(c, c.stamp ?? null, `visit:${c.id}`)}
        {/each}
      </ul>
    {/if}
    {#each postcardSets.list.filter((x) => x.cards.length) as set (set.id)}
      {@const later = laterIn(set)}
      <h3>{set.title}</h3>
      <ul class="row" data-postcard-row={`set:${set.id}`}>
        {#each set.cards as c (c.id)}
          {@render tile(c, c.stamp ?? null, `set:${set.id}:${c.id}`, set, later.get(c.id))}
        {/each}
      </ul>
    {/each}
    <p class="quiet">Paste a postcard, open a postcard link or a .ssepostcard.json file, or drop a picture saved from a card, and it opens here as a visit: read-only, never changing this campaign. A picture taken in this campaign goes straight back to its view.</p>
  {/if}
</section>

<style>
  .wall {
    padding: 12px 16px;
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
  }
  h2 {
    margin: 0 0 4px;
    font-family: var(--sse-font-display, var(--sse-font-body));
  }
  h3 {
    margin: 16px 0 6px;
    font-size: 14px;
  }
  .lede {
    max-width: 60ch;
    margin: 0;
    font-size: 13px;
  }
  .quiet {
    opacity: 0.7;
    font-size: 12px;
  }
  .row {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin: 0;
    padding: 0;
  }
  .tile {
    display: grid;
    align-content: start;
    width: 160px;
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    background: var(--sse-ground-raised);
    font-size: 12px;
    overflow: hidden;
    transition: transform 120ms ease-out;
  }
  .tile:hover {
    transform: translateY(-2px);
  }
  .tile button {
    border: 0;
    padding: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .picture {
    position: relative;
  }
  .there {
    position: absolute;
    inset: auto 0 0;
    padding: 4px 6px;
    background: rgb(0 0 0 / 0.65);
    color: #fff;
    text-align: left;
    opacity: 0;
    transition: opacity 120ms ease-out;
  }
  .picture:hover .there,
  .picture:focus-visible .there {
    opacity: 1;
  }
  .tile .words {
    display: grid;
    gap: 4px;
    padding: 4px 0 6px;
  }
  .words:hover .name {
    text-decoration: underline;
  }
  .tile img,
  .blank {
    display: block;
    width: 100%;
    aspect-ratio: 1 / 1;
    object-fit: cover;
    background: #000;
  }
  .name {
    padding: 0 6px;
    text-align: left;
  }
  .later {
    padding: 0 6px;
    text-align: left;
    font-family: var(--sse-font-display, var(--sse-font-body));
    font-style: italic;
  }
  .hidden-mark {
    padding: 0 6px;
    text-align: left;
    font-size: 11px;
    opacity: 0.75;
  }
  .back {
    font: inherit;
    font-size: 13px;
    margin-bottom: 8px;
    padding: 4px 10px;
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  @media (prefers-reduced-motion: reduce) {
    .tile,
    .there {
      transition: none;
    }
  }
</style>
