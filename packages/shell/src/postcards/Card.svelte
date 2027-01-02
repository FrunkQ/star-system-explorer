<script lang="ts">
  // One postcard (PC3, postcards design section 5): the front drawn live from its data, the back laid out like the back
  // of a postcard (left the caption and why it looks like this; right where, when, how, who, the message and what it
  // travels with; foot Go there, Send, Save picture). Presentation only.
  import { untrack } from "svelte";
  import ViewControls from "../../../chart-grammar/src/ViewControls.svelte";
  import { SYSTEM_CHART_CONTROLS } from "../../../views/system-chart/src/controls.ts";
  import { bodyControlsFor } from "../../../views/body/src/controls.ts";
  import { DEFAULT_VIEW, GLOBE_INSTRUMENT, frontView, viewOptions, type PostcardView } from "../../../ui-contract/src/index.ts";
  import { COMPOSITE, COMPOSITE_WORD, choiceBand, chosenLens, creditWords, goesWith, packsNeeded, sayNumber, someNames, SCALE_WORDS, VIEW_BAND_WORDS, VIEW_STYLE_WORDS, STAMP_SIDE, postcardPng, stampOf, type Postcard, type SystemScene, type ViewBand, type ViewChoice, type ViewContext } from "../../../ui-contract/src/index.ts";
  import { dateWords, ageClock, dateFrom, defaultCalendar, fromPackCalendar, starsOf } from "../../../chart-grammar/src/index.ts";
  import { canLand, canLaunch, withLanding, ridesRoute, DIAL_CHOICES, DIAL_WORDS, RIDE_STOP_WORDS, ZOOM_DIALS, flightEvents, TRAVELOGUE_WORD, arriveByOf, arriveWords, dialsOf, fromPresent, isTravelogue, routeEvents, stopCaption, travelFor, travelLine, withAlong, withDial, zoomFroms, type Approach, type ArriveBy, type RideEvent, type TravelDials } from "../../../ui-contract/src/index.ts";
  import { drawStill, stillBlocker } from "./still.ts";
  import { PICTURE_SIZES, pictureSize, setPictureSize, sizeNow } from "./picture-size.svelte.ts";
  import Send from "./Send.svelte";
  import { credit as ours, setCredit } from "../credit/credit.svelte.ts";
  import { withCredit } from "../credit/stamp.ts";
  import type { Packed } from "./pack.ts";

  let {
    ctx,
    scene,
    card,
    later = null,
    stamp = null,
    visiting = false,
    reachable = true,
    newer = null,
    packs = [],
    shop = () => null,
    ongo,
    onkeep,
    onstamp,
    onpack,
    shared = false,
    onkeepnew,
    ontravel,
    onrouteback,
    ongmonly,
    others = [],
  }: {
    ctx: ViewContext;
    scene: SystemScene;
    card: Postcard;
    /** In a story, how long after the card before it this one is. */
    later?: string | null;
    /** A kept picture for this card: the envelope's, or one kept on this device for a campaign postcard. */
    stamp?: string | null;
    /** Opened from outside: read-only, and the back says whose it is. */
    visiting?: boolean;
    /** Go there can open its place here. */
    reachable?: boolean;
    /** The kernel version here, when it is newer than the one it was made with. */
    newer?: string | null;
    /** The packs in force here, for the list of packs it needs. */
    packs?: readonly { id: string; version: string }[];
    shop?: (id: string) => "free" | "paid" | null;
    ongo?: () => void;
    /** "Keep this system": the ordinary paste of its clip. */
    onkeep?: () => void;
    /** A stamp was drawn here (the wall keeps it on this device). */
    onstamp?: (uri: string) => void;
    /** The envelope to send: a campaign postcard is packed for sending first, `leave` without what only the game master knows. */
    onpack?: (leave: boolean) => Promise<Packed | string>;
    /** Players are connected, so a card always goes as they know the place. */
    shared?: boolean;
    /** Keep the card as seen now (another lens, HUD or sky) as a new postcard; the card itself never changes. */
    onkeepnew?: (view: PostcardView) => void;
    /** TL4: the card's way of arriving changed in its Arrive by row (null: a cut). Absent: the row is read-only. */
    ontravel?: (travel: Approach | null) => void;
    /** The whole route on the front again, on a card showing a picture picked along it. */
    onrouteback?: () => void;
    /** Hidden from the store and players, or not; only a campaign's own card can be changed. */
    ongmonly?: (on: boolean) => void;
    /** The other cards a journey may start from ("From another card"), by id and name. */
    others?: readonly { id: string; name: string }[];
  } = $props();

  // Arrive by (travelogues TL4, design section 5): one row on the back, Cut or Zoom in from a level or From another
  // card or Along the route, then the dials. A change is kept on the card at once; Go there plays it.
  const arrive = $derived(arriveByOf(card.bookmark));
  const dials = $derived(dialsOf(card.bookmark.travel));
  const froms = $derived(zoomFroms(card.bookmark));
  const nameOf = (id: string) => others.find((o) => o.id === id)?.name;
  const arriveKey = (a: ArriveBy) => (a.by === "zoom" ? `zoom:${a.from}` : a.by === "card" ? `card:${a.card}` : a.by);
  function pickArrive(key: string) {
    const a: ArriveBy = key.startsWith("zoom:") ? { by: "zoom", from: key.slice(5) as never } : key.startsWith("card:") ? { by: "card", card: key.slice(5) } : key === "route" || key === "landing" || key === "launch" ? { by: key } : { by: "cut" };
    ontravel?.(travelFor(a, card.bookmark.travel));
  }
  function pickDial<K extends keyof TravelDials>(dial: K, value: TravelDials[K]) {
    const t = card.bookmark.travel;
    if (t) ontravel?.(withDial(t, dial, value));
  }
  const travelling = $derived(isTravelogue(card.bookmark));
  // "Then ride the route" (TL3): a card that zooms in, or starts at another card, and shows a route rides it after.
  function pickAlong(on: boolean) {
    const t = card.bookmark.travel;
    if (t) ontravel?.(withAlong(t, on));
  }
  // "Then fly the landing" (TL8), the same for a card of a site to land at.
  function pickLanding(on: boolean, what: "landing" | "launch") {
    const t = card.bookmark.travel;
    if (t) ontravel?.(withLanding(t, on, what));
  }
  const dialWord = (k: keyof TravelDials, v: string, w: string) => (k === "stops" && arrive.by === "route" ? RIDE_STOP_WORDS[v as TravelDials["stops"]] : w);

  // The route on the back (TL2, design section 1 point 4): the card points at the flight log and its back lists the
  // log's events over the route's dates, read from the kernel when the back is turned to. Nothing is copied into the card
  // kept in its campaign.
  let route = $state.raw<{ name: string; from_s: number; to_s: number; events: RideEvent[] } | null>(null);
  let routeWhy = $state<string | null>(null);
  $effect(() => {
    const r = card.bookmark.route;
    if (side !== "back" || !r) return;
    // A sent card carries the campaign's own flight (TL7): its back reads the events from that, with no kernel to ask.
    const carried = card.world.how === "clip" ? card.world.flight : undefined;
    if (carried && carried.construct === r.ship) {
      const from_s = r.from_s ?? Math.min(...carried.events.map((e) => e.at_s));
      const to_s = r.to_s ?? Math.max(...carried.events.map((e) => e.at_s));
      routeWhy = null;
      route = Number.isFinite(from_s) && Number.isFinite(to_s) ? { name: carried.name, from_s, to_s, events: flightEvents(carried, from_s, to_s) } : null;
      return;
    }
    if (!ctx.session.flightTrack) return;
    const scope = card.bookmark.scope;
    // An answer that comes once the card is put down asks nothing of it: its props are gone with it.
    let live = true;
    untrack(() => {
      routeWhy = null;
      void ctx.session.flightTrack!({ construct: r.ship, at_s: Math.round(r.from_s ?? r.to_s ?? 0), ...(r.from_s !== undefined ? { from_s: r.from_s } : {}), ...(r.to_s !== undefined ? { to_s: r.to_s } : {}), system: scope, points: 2 }).then((x) => {
        if (!live || card.bookmark.route !== r) return;
        if (!x.ok) return void ((route = null), (routeWhy = "Its flight log is read when the place is open at the route's dates."));
        const from_s = r.from_s ?? x.track.from_s;
        const to_s = r.to_s ?? x.track.to_s;
        route = { name: x.track.name, from_s, to_s, events: routeEvents(x.track.marks, from_s, to_s) };
      });
    });
    return () => (live = false);
  });

  // FC3b (free camera design 8.5; Alex 4 Dec 2026, "it is all post production"): a card is a record drawn again, so its
  // Lens, HUD and Sky (and exposure) can be changed here while its camera, zoom and date stay fixed. That changes the
  // view only; "Keep as a new postcard" makes a new card with the new choices. The controls are the shared view
  // controls' Show switches (the one Lens control, Composite's picker included), never a copy.
  let look = $state<PostcardView | null>(null);
  let restyling = $state(false);
  const baseView = $derived<PostcardView>(frontView(card.bookmark.view ?? DEFAULT_VIEW));
  // A card of a star re-looks with the star's controls (X-ray offered), as the Body screen does: the kind is the scene's.
  const lookSpec = $derived(card.bookmark.instrument === GLOBE_INSTRUMENT ? bodyControlsFor(scene.subjects.find((x) => x.address === card.bookmark.selected)?.kind) : SYSTEM_CHART_CONTROLS);
  function relook(c: PostcardView) {
    const v: PostcardView = { ...c, style: baseView.style, seen: baseView.seen, scale: baseView.scale ?? "readable", ...(baseView.mix ? { mix: baseView.mix } : {}) };
    look = JSON.stringify(v) === JSON.stringify(baseView) ? null : v;
  }
  const shownCard = $derived.by((): Postcard => {
    if (!look) return card;
    const p = card.bookmark.pose;
    const pose = p ? { ...p, exposure: { mode: "eye" as const, ev: typeof look.ev === "number" ? look.ev : p.exposure.ev } } : undefined;
    return { ...card, bookmark: { ...card.bookmark, view: look, ...(pose ? { pose } : {}) } };
  });

  let side = $state<"front" | "back">("front");
  let canvasHost = $state<HTMLElement | undefined>();
  let progress = $state<string | null>(null);
  let drawn = $state<HTMLCanvasElement | null>(null);
  let note = $state<string | null>(null);
  let why = $state<string | null>(null);
  let sending = $state(false);
  const blocker = $derived(stillBlocker(card, scene));

  // The front is drawn again only when what it shows changes: a new way of arriving (TL4) or a kept stamp is not that.
  const drawSig = $derived(JSON.stringify(shownCard, (k, v) => (k === "travel" || k === "stamp" ? undefined : v)));
  $effect(() => {
    void drawSig;
    const host = canvasHost;
    if (!host) return;
    untrack(() => void draw(shownCard, host));
    // Put down, or showing something else, before it is drawn: that picture is nobody's stamp.
    return () => void gen++;
  });
  let gen = 0;
  async function draw(c: Postcard, host: HTMLElement) {
    const g = ++gen;
    drawn = null;
    why = stillBlocker(c, scene);
    if (why) return;
    progress = "Drawing…";
    try {
      const r = await drawStill(ctx, scene, c, 1024, { onProgress: (d, n) => g === gen && (progress = n > 1 ? `Refining ${d} of ${n}…` : "Drawing…") });
      if (g !== gen) return;
      if (!r.ok) return void (why = r.why);
      r.photo.canvas.className = "front-canvas";
      r.photo.canvas.setAttribute("data-postcard-drawn", "");
      host.replaceChildren(r.photo.canvas);
      drawn = r.photo.canvas;
      note = r.photo.note;
      why = r.lacks ?? null;
      // The stamp is the card's own picture: a look under another lens is not kept as it.
      const s = c === card ? stampOf(r.photo.canvas, STAMP_SIDE) : null;
      if (s) onstamp?.(s);
    } catch (e) {
      if (g === gen) why = `No picture: ${e instanceof Error ? e.message : String(e)}`;
    } finally {
      if (g === gen) progress = null;
    }
  }

  const b = $derived(card.bookmark);
  const calendar = $derived(ctx.workspace.pack_calendar ? fromPackCalendar(ctx.workspace.pack_calendar, ctx.workspace.birth_s ?? null) : defaultCalendar(ctx.workspace.campaign_epoch_yr ?? ctx.workspace.campaign_now_yr ?? ctx.workspace.now_yr));
  const where = $derived.by(() => {
    const about = b.pose?.about ?? b.selected;
    const w = about ? scene.subjects.find((s) => s.address === about)?.label : null;
    return b.scope === scene.system ? (w ? `${w}, ${scene.title}` : scene.title) : (w ?? card.name);
  });
  const said = (a: { words: string; since: string }) => `${a.words}, ${a.since}`;
  // In this system, both clocks: a date on its calendar and the star's age. From elsewhere, only the age of its own star:
  // its calendar is not ours.
  const when = $derived(b.scope === scene.system ? `${dateWords(b.at_yr, calendar, true)}, ${dateFrom(calendar)}. ${said(ageClock(b.at_yr, starsOf(scene)))}` : said(ageClock(b.at_yr)));
  const view = $derived(b.view);
  // The lens by name where its band has several (LN1): "Infrared band (Thermal infrared)".
  const lensNamed = (v: ViewChoice | undefined) => {
    const l = chosenLens(v);
    return l.id === "symbols" || l.id === "eye" || choiceBand(v) === COMPOSITE || l.name === VIEW_BAND_WORDS[choiceBand(v) as ViewBand] ? "" : ` (${l.name})`;
  };
  // An enhanced picture is always said to be one, on a card as in the view it was taken in.
  const enhanced = $derived(viewOptions(lookSpec, { ...DEFAULT_VIEW, ...(look ?? baseView) }).enhanced);
  const how = $derived.by(() => {
    const parts = [view ? VIEW_STYLE_WORDS[view.style] : null, `${choiceBand(view) === COMPOSITE ? COMPOSITE_WORD : VIEW_BAND_WORDS[choiceBand(view) as ViewBand]} band${lensNamed(view)}`, `${SCALE_WORDS[view?.scale ?? "readable"]} scale`, b.pose ? `${sayNumber(b.pose.fov_deg, 2)}° across` : null].filter(Boolean);
    return parts.join(", ");
  });
  const exposure = $derived(enhanced ? null : b.pose?.exposure.mode === "eye" ? "As an eye would see it." : b.pose ? "A long exposure: to the eye the night side would be darker." : null);
  const goes = $derived(goesWith(card));
  const needed = $derived(packsNeeded(card, packs, shop));
  const credit = $derived(creditWords(card.credit));
  const STATE_WORDS: Record<string, string> = { have: "you have it", "other-version": "you have another version", free: "free to get", paid: "in the shop", unknown: "not found" };

  // Save picture (PC9, Alex 11 Dec 2026): the PNG carries this card's record inside it, so dropping the picture back on
  // SSE4 reopens the view. A campaign postcard is packed as for sending, so the picture reopens anywhere; if it cannot
  // be packed it keeps the campaign's own record, which reopens in this campaign. The picture is as drawn now, so a card
  // seen under another lens saves that look.
  let warned = false;
  let saved = $state<string | null>(null);
  let wideNow = $state<string | null>(null);
  let wideKept: { key: string; canvas: HTMLCanvasElement } | null = null;
  async function savePicture() {
    if (!drawn || wideNow) return;
    const { size, label } = sizeNow();
    let c = drawn;
    if (size) {
      // Drawn again at that size from the card's own camera. Kept while the card and the size stay the same, so the
      // second press a warning asks for does not draw it twice.
      const key = `${size.width}|${drawSig}`;
      if (wideKept?.key !== key) {
        wideNow = `Drawing ${label}…`;
        saved = null;
        try {
          const r = await drawStill(ctx, scene, shownCard, size);
          if (!r.ok) return void (saved = `${label} could not be drawn: ${r.why}`);
          wideKept = { key, canvas: r.photo.canvas };
        } catch (e) {
          return void (saved = `${label} could not be drawn: ${e instanceof Error ? e.message : String(e)}. Square still saves.`);
        } finally {
          wideNow = null;
        }
      }
      c = wideKept!.canvas;
    }
    // Our small credit goes on the file alone (US1): the postcard, its kept picture and what Send sends stay clean.
    if (ours.on) {
      try {
        c = (await withCredit(c)).canvas;
      } catch {
        // The picture still saves; it just goes without the credit.
      }
    }
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
    if (!blob) return void (note = "The browser would not make the picture.");
    let record: Postcard = shownCard;
    let bare = false;
    if (record.world.how === "here" && onpack) {
      const p = await onpack(false);
      // The picture is the game master's own view, whoever the record is made for.
      const hidden = typeof p === "string" ? [] : [...p.only_you, ...p.left];
      if ((hidden.length || (shared && typeof p === "string")) && !warned) {
        warned = true;
        saved = typeof p === "string" ? `${p} The picture shows it. Press Save picture again to save it all the same.` : `Only you know of ${someNames(hidden)}, and the picture may show it. Press Save picture again to save it all the same.`;
        return;
      }
      saved = null;
      // A record that cannot go as players know the place stays out of the file.
      if (typeof p === "string" && shared) bare = true;
      const packed = typeof p === "string" ? null : p.card;
      if (packed) record = { ...packed, bookmark: { ...packed.bookmark, ...(shownCard.bookmark.view ? { view: shownCard.bookmark.view } : {}), ...(shownCard.bookmark.pose ? { pose: shownCard.bookmark.pose } : {}) } };
    }
    const raw = new Uint8Array(await blob.arrayBuffer());
    let bytes: Uint8Array = raw;
    try {
      if (!bare) bytes = postcardPng(raw, record);
    } catch {
      // The picture still saves; it just will not reopen its view.
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/png" }));
    a.download = `${card.name.replace(/[^\w -]+/g, "").trim() || "postcard"}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
</script>

<article class="card" data-postcard={card.id} data-side={side} aria-label="Postcard: {card.name}">
  <div class="face front" hidden={side !== "front"}>
    <div class="picture" bind:this={canvasHost}>
      {#if !drawn && stamp}<img class="stamp" src={stamp} alt="Kept picture of {card.name}" data-postcard-stamp />{/if}
    </div>
    {#if later}<span class="later" data-postcard-later>{later}</span>{/if}
    {#if travelling}<span class="mark" data-postcard-travelogue title={travelLine(card.bookmark, nameOf)}>▶ {TRAVELOGUE_WORD}</span>{/if}
    {#if progress}<div class="refine" data-postcard-progress>{progress}</div>{/if}
    {#if why && !progress}<p class="why" data-postcard-why>{stamp && !drawn ? "Kept picture. " : ""}{why}</p>{/if}
    <div class="corner">
      <button type="button" class="ctl" data-postcard-turn onclick={() => (side = "back")}>Turn over</button>
      {#if reachable && ongo}<button type="button" class="ctl" data-postcard-go onclick={ongo} title={travelling ? travelLine(card.bookmark, nameOf) : undefined}>{travelling ? "▶ Go there" : "Go there"}</button>{/if}
      <button type="button" class="ctl" data-postcard-send onclick={() => (sending = true)}>Send</button>
      <button type="button" class="ctl" aria-expanded={restyling} data-postcard-relook title="See this card under another lens, with or without the HUD and sky: the camera, zoom and date stay as taken" onclick={() => (restyling = !restyling)}>Lens, HUD, Sky</button>
    </div>
    {#if restyling}
      <div class="relook" data-postcard-relook-panel>
        <ViewControls only="show" spec={lookSpec} choice={look ?? baseView} onchange={relook} />
        <p class="relook-said" data-postcard-relook-said>{look ? "Seen again: the card itself is unchanged." : "As taken. The camera, zoom and date stay as they are."}</p>
        <div class="relook-acts">
          {#if look}<button type="button" class="ctl" data-postcard-relook-back onclick={() => (look = null)}>Back to the card</button>{/if}
          {#if look && onkeepnew}<button type="button" class="ctl" data-postcard-keep-new onclick={() => look && onkeepnew?.(look)}>Keep as a new postcard</button>{/if}
        </div>
      </div>
    {/if}
  </div>
  <div class="face back" hidden={side !== "back"} data-postcard-back>
    <div class="left">
      <h3>{card.name}</h3>
      {#if card.caption}<p class="caption">{card.caption}</p>{/if}
      <h4>Why it looks like this</h4>
      <ul class="reasons">
        {#if note}<li>{note}</li>{/if}
        {#if view?.scale === "readable"}<li>Sizes exaggerated: taken at Readable scale.</li>{/if}
        <li class="quiet">The reasons pass by pass, each with its why?, come with the renderer's reason lines.</li>
      </ul>
    </div>
    <div class="right">
      {#if visiting}<p class="visiting" data-postcard-visiting>Visiting: a postcard{credit ? ` from ${card.credit.at(-1)}` : ""}</p>{/if}
      {#if card.message}<p class="message" data-postcard-message>{card.message.text}{#if card.message.from}<br /><span class="from">{card.message.from}</span>{/if}</p>{/if}
      <dl>
        <dt>Where</dt><dd>{where}</dd>
        <dt>When</dt><dd>{when}{later ? `. ${later}` : ""}</dd>
        <dt>How</dt><dd>{how}{enhanced ? `. ${enhanced}` : ""}{exposure ? `. ${exposure}` : ""}</dd>
        {#if credit}<dt>Who</dt><dd>{credit}</dd>{/if}
        {#if ongmonly || card.bookmark.gm_only}
          <dt>Shown to</dt>
          <dd>
            {#if ongmonly}
              <label class="gm-only" title="The store page, its pictures and counts leave this postcard out, and it never turns up by itself on a player's screen. You use it, and can show it, like any other. Somebody who opens the saved file could still find it."
                ><input type="checkbox" data-postcard-gm-only checked={!!card.bookmark.gm_only} onchange={(e) => ongmonly?.(e.currentTarget.checked)} /> Hide from store</label
              >
            {:else}<span data-postcard-gm-only-said>Hidden from the store: only you see it, until you show it</span>{/if}
          </dd>
        {/if}
        <dt>Travels as</dt><dd data-postcard-goes>{goes.words}</dd>
        <dt>Arrive by</dt>
        <dd class="arrive" data-postcard-arrive>
          {#if ontravel}
            <select aria-label="Arrive by" data-postcard-arrive-by value={arriveKey(arrive)} onchange={(e) => pickArrive(e.currentTarget.value)}>
              <option value="cut">{arriveWords({ by: "cut" })}</option>
              {#each froms as f (f)}<option value={`zoom:${f}`}>{arriveWords({ by: "zoom", from: f })}</option>{/each}
              {#each others as o (o.id)}<option value={`card:${o.id}`}>{arriveWords({ by: "card", card: o.id }, nameOf)}</option>{/each}
              {#if card.bookmark.route || arrive.by === "route"}<option value="route">{arriveWords({ by: "route" })}</option>{/if}
              {#if canLand(card.bookmark) || arrive.by === "landing"}<option value="landing">{arriveWords({ by: "landing" })}</option>{/if}
              {#if canLaunch(card.bookmark) || arrive.by === "launch"}<option value="launch">{arriveWords({ by: "launch" })}</option>{/if}
            </select>
            {#if arrive.by !== "cut" && arrive.by !== "landing" && arrive.by !== "launch"}
              <span class="dials" data-postcard-dials>
                {#each Object.keys(DIAL_CHOICES).filter((d) => arrive.by !== "route" || !ZOOM_DIALS.includes(d as keyof TravelDials)) as d (d)}
                  {@const k = d as keyof TravelDials}
                  {@const off = (k === "hud" || k === "words") && dials.stops === "none"}
                  <label class:off
                    >{DIAL_WORDS[k]}
                    <select data-postcard-dial={k} value={dials[k]} disabled={off} title={off ? "One smooth zoom has no stops, HUD or words" : undefined} onchange={(e) => pickDial(k, e.currentTarget.value as never)}>
                      {#each DIAL_CHOICES[k] as [v, w] (v)}<option value={v}>{dialWord(k, v, w)}</option>{/each}
                    </select></label
                  >
                {/each}
              </span>
            {/if}
          {/if}
          {#if ontravel && b.route && (arrive.by === "zoom" || arrive.by === "card")}
            <label class="then"><input type="checkbox" data-postcard-then-ride checked={!!b.travel?.along} onchange={(e) => pickAlong(e.currentTarget.checked)} /> Then ride the route</label>
          {/if}
          {#if ontravel && canLand(b) && (arrive.by === "zoom" || arrive.by === "card")}
            <label class="then"><input type="checkbox" data-postcard-then-land checked={b.travel?.ends === "landing"} onchange={(e) => pickLanding(e.currentTarget.checked, "landing")} /> Then fly the landing</label>
            {#if canLaunch(b)}<label class="then"><input type="checkbox" data-postcard-then-launch checked={b.travel?.ends === "launch"} onchange={(e) => pickLanding(e.currentTarget.checked, "launch")} /> Then watch the launch</label>{/if}
          {/if}
          <span class="line" data-postcard-arrive-line>{travelLine(card.bookmark, nameOf)}.</span>
        </dd>
        {#if b.route && ridesRoute(b) && !visiting}
          <dt>Front</dt>
          <dd data-postcard-front={b.picked ? "picked" : "route"}>
            {#if b.picked}A picture picked along the route; a press opens there.{#if onrouteback}{" "}<button type="button" class="ctl" data-postcard-route-front onclick={onrouteback}>Show the whole route</button>{/if}
            {:else}The whole route. To use a picture from along it, play the journey and press Use as its picture.{/if}
          </dd>
        {/if}
        {#if b.route}
          <dt>Route</dt>
          <dd data-postcard-route={b.route.ship}>
            {#if route}
              {route.name}, {dateWords(fromPresent(route.from_s), calendar, true)} to {dateWords(fromPresent(route.to_s), calendar, true)}{route.events.length ? `, ${route.events.length} events` : ""}.
              {#if route.events.length}
                <ol class="events" data-postcard-route-events>
                  {#each route.events as e}<li data-route-event={e.kind}><span class="quiet">{dateWords(fromPresent(e.at_s), calendar, true)}</span> {stopCaption({ events: [e] }, "captions")}</li>{/each}
                </ol>
              {/if}
            {:else}
              {b.route.ship}{routeWhy ? `. ${routeWhy}` : "…"}
            {/if}
          </dd>
        {/if}
      </dl>
      {#if needed.length}
        <ul class="packs" data-postcard-packs>
          {#each needed as n (n.id)}<li data-pack-state={n.state}>{n.id} {n.version}: {STATE_WORDS[n.state]}{#if n.state !== "have"}{" "}<span class="quiet">(drawn without it, so it may differ)</span>{/if}</li>{/each}
        </ul>
      {/if}
      {#if newer}<p class="quiet" data-postcard-newer>Made with {card.world.how !== "here" ? card.world.made_with : ""}; the physics here is {newer}, so it may look different now. The kept picture shows how it looked when taken.</p>{/if}
    </div>
    <div class="foot">
      <button type="button" class="ctl" onclick={() => (side = "front")}>Turn over</button>
      {#if reachable && ongo}<button type="button" class="ctl" onclick={ongo}>Go there</button>{/if}
      {#if onkeep}<button type="button" class="ctl" data-postcard-keep onclick={onkeep}>Keep this system</button>{/if}
      <button type="button" class="ctl" onclick={() => (sending = true)}>Send</button>
      <button type="button" class="ctl" data-postcard-save disabled={!drawn || !!wideNow} title={drawn ? "Save the picture as a PNG: drop it back on SSE4 and it reopens this view" : (blocker ?? "Still drawing")} onclick={() => void savePicture()}>{wideNow ?? "Save picture"}</button>
      <select aria-label="Picture size" data-postcard-size value={pictureSize.id} disabled={!!wideNow} onchange={(e) => setPictureSize(e.currentTarget.value)}>
        {#each PICTURE_SIZES as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
      </select>
      <label class="credit" title="A small starsystemx.com in a corner of the saved picture, and our logo for ten seconds when you fill the screen. The postcard itself stays clean."><input type="checkbox" checked={ours.on} onchange={(e) => setCredit(e.currentTarget.checked)} data-postcard-credit /> With our credit</label>
      <a class="credit" href="./use-it.html" target="_blank" rel="noopener" data-postcard-use-it>Use it in your work</a>
    </div>
  </div>
  {#if saved}<p role="status" class="saved" data-postcard-save-warns>{saved}</p>{/if}
  {#if sending}<Send {card} {stamp} {onpack} {shared} onclose={() => (sending = false)} />{/if}
</article>

<style>
  .card {
    position: relative;
    display: block;
    max-width: 960px;
    margin: 0 auto;
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
  }
  .face {
    position: relative;
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    background: var(--sse-ground-raised);
    overflow: hidden;
  }
  .front {
    aspect-ratio: 1 / 1;
    max-height: 70vh;
    background: #000;
  }
  .picture {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
  }
  .picture :global(canvas.front-canvas),
  .picture img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .refine {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 2px 8px;
    font-size: 12px;
    color: #ddd;
    border-top: 2px solid var(--sse-accent);
    background: rgb(0 0 0 / 0.4);
  }
  .why {
    position: absolute;
    left: 12px;
    right: 12px;
    top: 40%;
    text-align: center;
    color: #eee;
    font-size: 14px;
  }
  .corner {
    position: absolute;
    right: 8px;
    top: 8px;
    display: flex;
    gap: 6px;
  }
  .relook {
    position: absolute;
    left: 8px;
    right: 8px;
    bottom: 8px;
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    max-height: 60%;
    overflow: auto;
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
  }
  .relook-said {
    margin: 0;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .relook-acts {
    display: flex;
    gap: 6px;
  }
  .corner .ctl {
    background: rgb(0 0 0 / 0.45);
    color: #fff;
    border-color: rgb(255 255 255 / 0.5);
  }
  .ctl {
    font: inherit;
    font-size: 13px;
    padding: 4px 10px;
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  .ctl:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .back {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    padding: 16px;
    min-height: 320px;
    align-content: start;
  }
  .back .left {
    border-right: var(--sse-line) solid var(--sse-ink);
    padding-right: 16px;
  }
  h3 {
    margin: 0 0 6px;
    font-family: var(--sse-font-display, var(--sse-font-body));
  }
  h4 {
    margin: 12px 0 4px;
    font-size: 13px;
  }
  .caption {
    font-style: italic;
  }
  .reasons {
    padding-left: 18px;
    margin: 0;
    font-size: 13px;
  }
  .quiet {
    opacity: 0.7;
    font-size: 12px;
  }
  .message {
    font-family: var(--sse-font-display, var(--sse-font-body));
    font-size: 18px;
    margin: 0 0 12px;
    white-space: pre-wrap;
  }
  .from {
    font-size: 14px;
  }
  .visiting {
    font-weight: 600;
    margin: 0 0 8px;
  }
  .later {
    position: absolute;
    left: 14px;
    bottom: 12px;
    padding: 2px 8px;
    font-family: var(--sse-font-display, var(--sse-font-body));
    font-size: 20px;
    font-style: italic;
    background: rgba(0, 0, 0, 0.55);
    color: #eee;
    border-radius: 2px;
  }
  .mark {
    position: absolute;
    left: 10px;
    top: 10px;
    padding: 2px 8px;
    font-size: 13px;
    background: rgba(0, 0, 0, 0.55);
    color: #eee;
    border-radius: 2px;
  }
  .arrive {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 10px;
    align-items: center;
  }
  .arrive select {
    font: inherit;
    min-height: 30px;
  }
  .dials {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 10px;
  }
  .dials label {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }
  .dials label.off {
    opacity: 0.55;
  }
  .then {
    display: block;
    margin-top: 4px;
  }
  .events {
    max-height: 12em;
    overflow: auto;
    margin: 4px 0 0;
    padding-left: 1.4em;
    font-size: 0.92em;
  }
  .arrive .line {
    flex-basis: 100%;
    color: var(--sse-ink-muted, var(--sse-ink));
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px 10px;
    margin: 0;
    font-size: 13px;
  }
  dt {
    font-weight: 600;
  }
  dd {
    margin: 0;
  }
  .packs {
    font-size: 12px;
    padding-left: 18px;
  }
  a.credit {
    color: var(--sse-accent-ink);
    text-underline-offset: 3px;
  }
  .credit {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    font-size: 13px;
    cursor: pointer;
  }
  .foot {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    border-top: var(--sse-line) solid var(--sse-ink);
    padding-top: 10px;
  }
  @media (max-width: 640px) {
    .back {
      grid-template-columns: 1fr;
    }
    .back .left {
      border-right: none;
      padding-right: 0;
    }
  }
</style>
