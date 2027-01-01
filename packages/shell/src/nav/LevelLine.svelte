<!-- The level line (one render engine design 14.7, 17.1, 17.3 and 17.9; track UF1b): the top line of the one frame. Back
     and Forward; the eight levels, largest on the left, each with the name of the thing on your chain at that level (the
     target); a marker under them for the level in view (the camera); then Find. A press on another level goes there; a
     press on the level in view opens its list, which holds what is in it and the ways of looking at it (the old
     ways-of-looking rail, folded in: 17.1). A level with nothing chosen opens the list of the level above, to choose.
     App holds where the GM is; this draws it and turns a press into a move through the callbacks. -->
<script lang="ts">
  import { tick } from "svelte";
  import { FrameSteps, Picker, opensFrom } from "../../../chart-grammar/src/index.ts";
  import PlaceNotes from "./PlaceNotes.svelte";
  import { lastOf, LEVELS, LEVEL_WORDS, LEVEL_SCALE, levelLine, waysOf, PLACE_WORDS, SUBJECT_KIND_ORDER, subjectItems, subjectKinds, insideOf, trailRoot, campaignAddress, webId, WEB_SLICES_MPC, type ElsewhereItem, type Level, type LevelCell, type PickItem, type Place, type PlaceNote, type PlaceScale, type PlaceStep, type RailGroup, type RailLine, type RailScale, type SceneSubject, type ViewSession, type Framing, type FrameStep, findWords, groupOf, litChoices, plainTag, sameLit, tagColour, tagCounts, tagLabel, type LitTags, type TagsRead, type FoundSystem } from "../../../ui-contract/src/index.ts";

  type Rail = { group: RailGroup; words: string; lines: RailLine[] }[];
  let {
    railScale,
    place,
    steps,
    title,
    baseTitle,
    subjects,
    selection,
    adoptedSystems,
    offered = [],
    onoffered,
    viewing,
    notes,
    recentElsewhere,
    goPlace,
    goTo,
    switchSystem,
    railFor,
    screen,
    goScreen,
    toSystem,
    session = null,
    systemAddress = "",
    stepper = false,
    framing = null,
    onframe,
    pickBody,
    postcards = [],
    onpostcard,
    canBack = false,
    canForward = false,
    back,
    forward,
    depths = false,
    tags = null,
    litTags = null,
    onlighttags,
    findAsk = null,
    found = null,
    ownSystem = "",
    finding = $bindable(false),
    onfound,
  }: {
    railScale: RailScale;
    place: Place | null;
    steps: PlaceStep[];
    /** The system in view's title. */
    title: string;
    /** The campaign's own system's title (the shipped sample, or what it was renamed to). */
    baseTitle: string;
    subjects: readonly SceneSubject[];
    selection: string | null;
    adoptedSystems: readonly { system: string; title: string }[];
    /** The systems the campaign's packs carry that nobody has opened yet, and the press that opens one. */
    offered?: readonly { id: string; title: string }[];
    onoffered?: (id: string) => void;
    viewing: { system: string } | null;
    /** What each view above a system says it is and holds (sse:place). */
    notes: Partial<Record<PlaceScale, PlaceNote>>;
    recentElsewhere: readonly Place[];
    goPlace: (p: Place) => void;
    /** Go to a body by address, or "@system" for the whole system. */
    goTo: (v: string) => void;
    /** Show another system of the campaign ("" for the campaign's own). */
    switchSystem: (system: string) => void;
    /** The screens' rail entries at a scale, for this desk (railOf): a level's ways of looking. */
    railFor: (scale: RailScale) => Rail;
    /** The screen in view. */
    screen: string;
    /** Open a screen at the level in view. */
    goScreen: (screen: string) => void;
    /** Out of the Workshop, back to the system. */
    toSystem: () => void;
    /** The record, for the place's description and notes (V3 gap 42); absent: no notes. */
    session?: Pick<ViewSession, "record" | "addNote"> | null;
    /** The system in view's address ("u:kestrel/sys:1"); the campaign's notes live at its root. */
    systemAddress?: string;
    /** The Play desk (three desks design 3.2): Out and In at the line's end, with Page Up and Page Down. */
    stepper?: boolean;
    /** FC1: the view in front's framing steps for the selection, and the press of one. */
    framing?: Framing | null;
    onframe?: (step: FrameStep) => void;
    /** FC1: a body (or "@system") picked from a list or Find: frame it in the view in front, or at a world go to it. */
    pickBody?: (v: string) => void;
    /** The campaign's postcards; a pick opens one. */
    postcards?: readonly { id: string; label: string; caption?: string }[];
    onpostcard?: (id: string) => void;
    /** Back and Forward through places (17.9). */
    canBack?: boolean;
    canForward?: boolean;
    back?: () => void;
    forward?: () => void;
    /** The world in view has no ground: its last level reads Depths (21.2), as the view there says (`FrameFill.depths`). */
    depths?: boolean;
    /** TG10: every tag in the campaign, for "#" in Find; what is lit; and the press that lights. */
    tags?: TagsRead | null;
    litTags?: LitTags | null;
    onlighttags?: (lit: LitTags | null) => void;
    /** Find opened with something typed in it. */
    findAsk?: { q?: string; n: number; from?: HTMLElement | null } | null;
    /** Everything in the campaign, by system (find-index.ts); null until it is read. */
    found?: readonly FoundSystem[] | null;
    /** The address of the campaign's own first system, which places name "". */
    ownSystem?: string;
    /** Find has opened (or closed): the list is read afresh. */
    finding?: boolean;
    /** Go straight to something the list found that is not a world of the system in view. */
    onfound?: (id: string) => void;
  } = $props();

  const pressBody = (v: string) => (pickBody ?? goTo)(v);
  const atBodies = $derived(railScale === "system" || railScale === "world");
  const inWorkshop = $derived(railScale === "workshop");

  // The world on the chain: the body selected at a system or a world (the system's own star too: the Body screen draws
  // it). A ship, station, belt or zone is no world: the World level keeps the one it had.
  const root = $derived(trailRoot(subjects));
  const WORLD_KINDS = ["Stars", "Planets", "Moons", "Other"];
  const chosen = $derived.by(() => {
    const s = selection && atBodies ? subjects.find((x) => x.address === selection) : undefined;
    return s && subjectKinds(s).some((k) => WORLD_KINDS.includes(k)) ? { address: s.address, name: s.label } : null;
  });
  const cells = $derived(levelLine(place, steps, { system: title, world: chosen, viewing: viewing?.system ?? "", depths }));
  const current = $derived(cells.find((c) => c.current) ?? null);

  // Out and In (the Play desk, and Page Up and Page Down there): the nearest level each way that can be gone to.
  const iAt = $derived(current ? LEVELS.indexOf(current.level) : -1);
  const outTo = $derived(stepper && iAt > 0 ? ([...cells.slice(0, iAt)].reverse().find((c) => c.place)?.place ?? null) : null);
  const inTo = $derived(stepper && iAt >= 0 ? (cells[iAt + 1]?.place ?? null) : null);
  function stepKeys(e: KeyboardEvent) {
    if (!stepper || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest?.("input, textarea, select, [contenteditable=true], [role=slider], dialog")) return;
    if (e.key === "PageUp" && outTo) (e.preventDefault(), goPlace(outTo));
    else if (e.key === "PageDown" && inTo) (e.preventDefault(), goPlace(inTo));
  }

  // The list: one at a time, under the line and over the picture; it closes on a pick, Esc, or a press elsewhere.
  let open = $state<Level | "workshop" | null>(null);
  let lineEl = $state<HTMLElement | undefined>();
  let listEl = $state<HTMLElement | undefined>();
  let opener = $state<HTMLElement | null>(null);
  // Going somewhere closes the list. The place is handed in new when its picture has loaded and names what it shows, with
  // nobody gone anywhere: the list stays open then, or it shuts under a press.
  const gone = $derived(`${railScale} ${place?.scale ?? ""} ${place?.screen ?? ""}`);
  $effect(() => {
    void gone;
    open = null;
  });
  $effect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!listEl?.contains(t) && !opener?.contains(t)) open = null;
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      open = null;
      opener?.focus();
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key, true);
    return () => (document.removeEventListener("pointerdown", away, true), document.removeEventListener("keydown", key, true));
  });
  async function toggle(which: Level | "workshop", from: HTMLElement) {
    opener = from;
    open = open === which ? null : which;
    if (open) {
      await tick();
      listEl?.querySelector<HTMLElement>("button:not(:disabled)")?.focus({ preventScroll: true });
    }
  }
  function press(c: LevelCell, from: HTMLElement) {
    if (c.current) return void toggle(c.level, from);
    if (c.place) return goPlace(c.place);
    if (c.opens) return void toggle(c.opens, from);
  }
  /** Do a pick, while the list (and its {@const}s) still reads, then close the list. */
  const then = (f: () => void) => () => (f(), (open = null));

  // What is in a level: the things one level down (17.1, "what is in it").
  const sys = $derived(viewing?.system ?? "");
  const systems = $derived([{ id: "", label: baseTitle }, ...adoptedSystems.map((a) => ({ id: a.system, label: a.title }))]);
  const packRows = $derived(onoffered ? { head: "From your packs", rows: offered.map((o): Thing => ({ id: `pack:${o.id}`, label: o.title, small: "not opened yet", go: () => onoffered(o.id) })) } : { head: "", rows: [] });
  /** The switch beside the system's name: one of the campaign's systems, or one a pack still offers. */
  function pickSystem(from: HTMLSelectElement) {
    const v = from.value;
    if (!v.startsWith("pack:")) return switchSystem(v);
    // It goes in first, which can take a moment or be refused: until then the switch says the system in view.
    from.value = sys;
    onoffered?.(v.slice(5));
  }
  type Thing = { id: string; label: string; small?: string; on?: boolean; go: () => void };
  function thingsIn(level: Level): { head: string; rows: Thing[] }[] {
    return thingsOf(level).filter((g) => g.rows.length);
  }
  function thingsOf(level: Level): { head: string; rows: Thing[] }[] {
    const child = (scale: "web" | "cluster", to: "cluster" | "galaxy") => (notes[scale]?.children ?? []).map((k) => ({ id: `child:${k.id}`, label: k.name, go: () => goPlace({ scale: to, system: sys, id: k.id }) }));
    const sysRows = systems.map((s) => ({ id: `sys:${s.id}`, label: s.label, on: s.id === sys, go: () => goPlace({ scale: "system", system: s.id }) }));
    switch (level) {
      case "web":
        // The whole web holds the slices the Filament level looks at, round home.
        return [{ head: "Slices round home", rows: WEB_SLICES_MPC.map((e) => ({ id: `slice:${e}`, label: `A slice ${e} Mpc across`, on: notes.web?.id === webId(e), go: () => goPlace({ scale: "web", system: sys, id: webId(e) }) })) }];
      case "filament":
        return [{ head: notes.web ? `In ${notes.web.name}` : "Below", rows: [{ id: "scale:cluster", label: PLACE_WORDS.cluster, go: () => goPlace({ scale: "cluster", system: sys }) }, ...child("web", "cluster")] }];
      case "nearby":
        return [{ head: notes.cluster ? `In ${notes.cluster.name}` : "Below", rows: child("cluster", "galaxy") }];
      case "galaxy":
        return [{ head: "In this galaxy", rows: [{ id: "level:local", label: LEVEL_WORDS.local, go: () => { const c = cells.find((x) => x.level === "local"); if (c?.place) goPlace(c.place); } }, ...sysRows] }, packRows];
      case "local":
        return [{ head: "Systems in this campaign", rows: sysRows }, packRows];
      case "system":
        return [{ head: `Worlds of ${title}`, rows: bodyRows(insideOf(subjects, null)) }];
      case "world": {
        // A moon's own level first (the others round its planet), then what goes round the world itself (FC1: each step
        // of the chain lists only its own level).
        const w = subjects.find((x) => x.address === chosen?.address);
        if (!w) return [];
        const up = w.parent && w.parent !== root?.address ? subjects.find((x) => x.address === w.parent) : undefined;
        return [...(up ? [{ head: `Round ${up.label}`, rows: bodyRows(insideOf(subjects, up.address)) }] : []), { head: `Round ${w.label}`, rows: bodyRows(insideOf(subjects, w.address)) }];
      }
      case "ground": {
        const c = cells.find((x) => x.level === "ground");
        return [{ head: "", rows: c?.place && !c.current ? [{ id: "land", label: `Land on ${chosen?.name ?? "it"}`, go: () => goPlace(c.place!) }] : [] }];
      }
      default:
        return [];
    }
  }
  const bodyRows = (rows: readonly { id: string; label: string }[]): Thing[] => rows.map((r) => ({ id: r.id, label: r.label, on: r.id === selection, go: () => pressBody(r.id) }));
  /** A level's ways of looking (17.1): the rail entries of its scale, the lower level's own where two share one. */
  function waysAt(level: Level): Rail {
    const scale = LEVEL_SCALE[level];
    return scale ? waysOf(level, railFor(scale)) : [];
  }
  function goWay(level: Level, s: string) {
    const c = cells.find((x) => x.level === level);
    if (c?.current) return goScreen(s);
    if (c?.place) goPlace({ ...c.place, screen: s });
  }
  const workshopRail = $derived(inWorkshop ? railFor("workshop") : []);
  const listCell = $derived(open && open !== "workshop" ? (cells.find((c) => c.level === open) ?? null) : null);
  const listThings = $derived(listCell ? thingsIn(listCell.level) : []);
  const listWays = $derived(listCell ? waysAt(listCell.level) : []);

  // Notes (V3 gap 42), in the list of the level in view: at a system or a world, the system's; above, the campaign's.
  let notesOpen = $state(false);
  let notesFrom = $state<HTMLElement | null>(null);
  const notesFor = $derived(
    !session?.record || !systemAddress
      ? null
      : atBodies
        ? { address: systemAddress, label: title, kicker: "System" }
        : { address: campaignAddress(systemAddress), label: "This campaign", kicker: "Every system in it" },
  );

  // Find (17.2's Find): the one picker, campaign-wide. Its content is what the place line's picker held.
  const downScale = $derived<PlaceScale | null>(railScale === "web" ? "cluster" : railScale === "cluster" ? "galaxy" : null);
  const belowNote = $derived(downScale ? notes[railScale as PlaceScale] : undefined);
  const systemTitle = (s: string) => (s ? (adoptedSystems.find((x) => x.system === s)?.title ?? lastOf(s)) : baseTitle);
  function placeWords(p: Place): string {
    if (p.scale === "world") return `${p.label ?? "A world"} · ${systemTitle(p.system)}`;
    if (p.scale === "system") return systemTitle(p.system);
    return p.label ?? PLACE_WORDS[p.scale];
  }
  function findPick(v: string) {
    if (v.startsWith("pack:")) return onoffered?.(v.slice(5));
    const there = found?.flatMap((f) => f.items).find((i) => i.id === v);
    // A world of the system in view is framed in the view in front; anything else is gone to.
    if (there && (there.at !== "world" || !atBodies || there.system !== systemAddress)) return onfound?.(v);
    if (v.startsWith("scale:")) return goPlace({ scale: v.slice(6) as PlaceScale, system: sys });
    if (v.startsWith("sys:")) return goPlace({ scale: "system", system: v.slice(4) });
    if (v.startsWith("up:")) {
      const k = v.slice(3);
      const u = steps.find((x) => (x.local ? "local" : x.scale) === k && !x.current && !x.below);
      return void (u && goPlace(u.place));
    }
    if (v.startsWith("child:")) {
      const c = belowNote?.children?.[Number(v.slice(6))];
      return void (c && downScale && goPlace({ scale: downScale, system: sys, id: c.id }));
    }
    if (v.startsWith("recent:")) {
      const r = recentElsewhere[Number(v.slice(7))];
      return void (r && goPlace(r));
    }
    pressBody(v);
  }
  const pickSystems = $derived(systems.map((s) => ({ id: `sys:${s.id}`, label: s.label })));
  // Tags (TG10): each thing is found by its tags' words as well as its name.
  function withTags<T extends PickItem>(items: readonly T[]): T[] {
    const t = tags;
    return t ? items.map((i) => (t.things[i.id]?.on.length ? { ...i, tags: [...(i.tags ?? []), ...findWords(t, i.id)] } : i)) : [...items];
  }
  // What the picture's own list leaves out (FA1): the craft here, each with what it is doing, and the places marked on the ground.
  const foundHere = $derived(atBodies ? (found?.find((f) => f.system === systemAddress)?.items ?? []) : []);
  function withFound(items: PickItem[]): PickItem[] {
    const have = new Map(items.map((i) => [i.id, i]));
    const more = foundHere.filter((i) => i.at !== "world" && !have.has(i.id)).map((i) => ({ ...i, parent: i.parent ?? root?.address ?? null }));
    const doing = new Map(foundHere.filter((i) => i.at !== "world" && i.caption).map((i) => [i.id, i.caption!]));
    return [...items.map((i) => (doing.has(i.id) ? { ...i, caption: doing.get(i.id)! } : i)), ...more];
  }
  // A ship here that carries a tag is known from the tags already, so "#" finds it before the campaign's list is read.
  function withTagged(items: PickItem[]): PickItem[] {
    const have = new Set(items.map((i) => i.id));
    return [...items, ...Object.entries(tags?.things ?? {}).filter(([a, x]) => x.on.length && !have.has(a) && a.startsWith(`${systemAddress}/`)).map(([a, x]) => ({ id: a, label: x.name ?? plainTag(lastOf(a)), parent: root?.address ?? null, kinds: subjectKinds({ kind: "construct" }), caption: "ship or station" }))];
  }
  const tagOffers = $derived.by(() => {
    const t = tags;
    if (!t) return [];
    const n = tagCounts(t);
    return [
      ...litChoices(t).map((g) => ({ find: `#${g.label}/`, label: `${g.label}: all`, count: g.count })),
      ...[...n].map(([id, count]) => ({ find: `#${tagLabel(t, id)}`, label: groupOf(t, id) ? `${groupOf(t, id)!.label}: ${tagLabel(t, id)}` : tagLabel(t, id), colour: tagColour(t, id), count })).sort((a, b) => a.label.localeCompare(b.label)),
    ];
  });
  /** The tag or group a "#" search names in full, so it is lit in its own colours; any other search is lit as found. */
  function named(q: string): LitTags | null {
    const t = tags;
    const w = q.replace(/^#/, "").toLowerCase();
    if (!t || !w) return null;
    const g = t.groups.find((x) => w === `${x.label.toLowerCase()}/`);
    const id = [...tagCounts(t).keys()].find((x) => tagLabel(t, x).toLowerCase() === w || x.toLowerCase() === w);
    return g ? { group: g.id } : id ? { tag: id } : null;
  }
  const pickItems = $derived.by<PickItem[]>(() => {
    if (atBodies) return withTags(withTagged(withFound(subjectItems(subjects))));
    // The galaxy holds the campaign's systems: the whole list below.
    if (railScale === "galaxy") return [];
    return [...(downScale ? [{ id: `scale:${downScale}`, label: PLACE_WORDS[downScale], kinds: [] }] : []), ...(downScale ? (belowNote?.children ?? []).map((c, j) => ({ id: `child:${j}`, label: c.name, kinds: [] })) : [])];
  });
  // The rest of the campaign (FA1): every other system with everything in it, folded, and the systems its packs carry.
  // Until the list is read, the systems by name.
  const pickElsewhere = $derived.by<ElsewhereItem[]>(() => {
    const here = atBodies ? systemAddress : null;
    if (!found) return pickSystems.filter((x) => !(atBodies && x.id === `sys:${sys}`)).map((x) => ({ ...x, kinds: ["Systems"], where: "a system in this campaign" }));
    return found.filter((f) => f.system !== here).flatMap((f): ElsewhereItem[] => {
      const id = f.pack ? `pack:${f.system}` : f.system ? `sys:${f.system === ownSystem ? "" : f.system}` : "between";
      const caption = f.pack ? `not opened yet, from ${f.pack.title}` : undefined;
      const head: ElsewhereItem[] = f.system ? [{ id, label: f.title, kinds: ["Systems"], where: caption ?? "a system in this campaign", ...(caption ? { caption } : {}) }] : [];
      return [...head, ...withTags(f.items).map((i) => ({ ...i, parent: i.parent ?? (f.system ? id : null) }))];
    });
  });
  // Light up a tag (V3 gap 41): everything a "#tag" search found is marked wherever it is drawn (data-address).
  let lit = $state<{ tag: string; ids: string[] } | null>(null);
  const litCss = $derived(lit?.ids.length ? `${lit.ids.map((a) => `[data-address="${CSS.escape(a)}"]:not([data-pick-row])`).join(",\n")} { filter: drop-shadow(0 0 3px var(--sse-accent)) drop-shadow(0 0 1px var(--sse-accent)); }` : "");
  const pickAbove = $derived(steps.filter((x) => !x.current && !x.below).reverse().map((u) => ({ id: `up:${u.local ? "local" : u.scale}`, label: u.label, caption: u.local || PLACE_WORDS[u.scale] === u.label ? undefined : PLACE_WORDS[u.scale] })));
  const pickSections = $derived([
    { label: "Recent", entries: recentElsewhere.map((r, j) => ({ id: `recent:${j}`, label: placeWords(r) })) },
  ]);

  // A phone's line scrolls sideways: the level in view is brought into sight when it changes, and only then. A scene
  // read again at the same level leaves the line where the reader scrolled it, or a button moves from under their tap.
  const levelNow = $derived(current?.level);
  $effect(() => {
    const l = levelNow;
    const nav = lineEl;
    if (!l || !nav || nav.scrollWidth <= nav.clientWidth + 1) return;
    const c = nav.querySelector<HTMLElement>(`.lv[data-level="${l}"]`);
    if (c) nav.scrollLeft = Math.max(0, c.offsetLeft - (nav.clientWidth - c.offsetWidth) / 2);
  });
  // The camera marker sits under the level in view (17.3); it slides when the level changes.
  const markAt = $derived(iAt >= 0 ? iAt : null);
</script>

<svelte:head>{#if litCss}{@html `<style data-lit-tag>${litCss}</style>`}{/if}</svelte:head>

<svelte:window onkeydown={stepKeys} />

<nav class="place" class:stepper aria-label="Place" bind:this={lineEl} data-scale={railScale} data-level={current?.level ?? (inWorkshop ? "workshop" : undefined)} data-stepper={stepper ? "" : undefined}>
  <span class="backfwd" role="group" aria-label="Back and forward">
    <button type="button" class="bf" data-nav-back disabled={!canBack} onclick={() => back?.()} title="Back to where you were" aria-label="Back to where you were">←</button>
    <button type="button" class="bf" data-nav-forward disabled={!canForward} onclick={() => forward?.()} title="Forward again" aria-label="Forward again">→</button>
  </span>
  <div class="levels" style="--n: {LEVELS.length + (inWorkshop ? 1 : 0)}">
    <div class="cells">
      {#each cells as c (c.level)}
        <div class="lv" class:current={c.current} class:below={c.below} class:none={!c.name} data-level={c.level} data-current={c.current ? "" : undefined}>
          {#if c.current}
            <span class="word" aria-hidden="true">{c.word}</span>
            <h1 class="title" data-place={LEVEL_SCALE[c.level]} data-level={c.level}>
              <button type="button" class="name" aria-expanded={open === c.level} aria-haspopup="true" data-level-open={c.level} data-crumb={c.level === "world" && chosen ? chosen.address : undefined} onclick={(e) => press(c, e.currentTarget)} title="What is in {c.name ?? c.word}, and the ways of looking at it">{c.name ?? c.word}</button>
            </h1>
            {#if c.level === "system" && (adoptedSystems.length || (onoffered && offered.length))}
              <label class="sys-switch" title="Switch to another system in this campaign">
                <span class="caret" aria-hidden="true">▾</span>
                <select aria-label="System on the chart" value={sys} onchange={(e) => pickSystem(e.currentTarget)} data-viewing={sys}>
                  <option value="">{baseTitle}</option>
                  {#each adoptedSystems as a (a.system)}<option value={a.system}>{a.title}</option>{/each}
                  {#if onoffered && offered.length}<optgroup label="From your packs">{#each offered as o (o.id)}<option value="pack:{o.id}">{o.title}</option>{/each}</optgroup>{/if}
                </select>
              </label>
            {/if}
          {:else}
            <button
              type="button"
              class="lv-btn"
              data-level-go={c.level}
              data-unvisited={c.name ? undefined : ""}
              aria-disabled={!c.place && !c.opens ? "true" : undefined}
              aria-expanded={!c.place && c.opens ? open === c.opens : undefined}
              onclick={(e) => press(c, e.currentTarget)}
              title={c.quiet ?? (c.place ? `Go to ${c.name ?? c.word}` : `Choose a ${c.word.toLowerCase()} first: ${LEVEL_WORDS[c.opens ?? "system"]} lists them`)}
            >
              <span class="word">{c.word}</span>
              <span class="nm" data-crumb={c.level === "world" && chosen && c.name === chosen.name ? chosen.address : undefined}>{c.name ?? "none chosen"}</span>
            </button>
          {/if}
        </div>
      {/each}
      {#if inWorkshop}
        <div class="lv current" data-level="workshop" data-current="">
          <span class="word" aria-hidden="true">Workshop</span>
          <h1 class="title" data-place="workshop"><button type="button" class="name" aria-expanded={open === "workshop"} aria-haspopup="true" data-level-open="workshop" onclick={(e) => toggle("workshop", e.currentTarget)} title="Everything that changes the tool">Workshop</button></h1>
        </div>
      {/if}
    </div>
    <!-- The camera: how far in you are. It only shows until the levels share one stage (UR4); then it drags. -->
    <div class="track" aria-hidden="true">
      {#if markAt !== null}<span class="marker" data-camera-level={current?.level} style="--at: {markAt}"></span>{/if}
    </div>
  </div>
  <span class="goto" data-below={railScale}>
    <Picker
      summary="Find…"
      label="Find"
      items={pickItems}
      selected={atBodies ? selection : null}
      kindOrder={SUBJECT_KIND_ORDER}
      above={pickAbove}
      top={atBodies ? { id: "@system", label: "The whole system", caption: title } : undefined}
      sections={pickSections}
      placeholder="Find anything in the campaign…"
      heading={!atBodies && belowNote?.children?.length ? `In ${belowNote.name}` : undefined}
      elsewhere={pickElsewhere}
      elsewhereHead={atBodies ? "Other systems in this campaign" : "Systems in this campaign"}
      onopen={(open) => (finding = open)}
      lit={litTags && tags ? ("tag" in litTags ? `#${tagLabel(tags, litTags.tag).toLowerCase()}` : `#${(tags.groups.find((g) => g.id === (litTags as { group: string }).group)?.label ?? "").toLowerCase()}/`) : (lit?.tag ?? null)}
      onlight={(tag, ids) => {
        const l = tag ? named(tag) : null;
        lit = tag && !l ? { tag, ids } : null;
        if (!sameLit(l, litTags)) onlighttags?.(l);
      }}
      tags={tagOffers}
      ask={findAsk}
      onpick={findPick}
    />
  </span>
  {#if lit}
    <button type="button" class="lit-chip" onclick={() => (lit = null)} title="Turn off the marks for {lit.tag}" data-lit-chip>{lit.tag} <span aria-hidden="true">×</span></button>
  {/if}
  {#if framing && onframe && atBodies}
    <span class="steps-at"><FrameSteps steps={framing.steps} step={framing.step} name={subjects.find((x) => x.address === framing.subject)?.label ?? ""} onstep={(x) => onframe(x as FrameStep)} /></span>
  {/if}
  {#if stepper && place}
    <span class="outin" role="group" aria-label="Out and In">
      <button type="button" class="oi" data-step-out disabled={!outTo} onclick={() => outTo && goPlace(outTo)} title="Out one level (Page Up)">Out</button>
      <button type="button" class="oi" data-step-in disabled={!inTo} onclick={() => inTo && goPlace(inTo)} title={inTo ? "In one level (Page Down)" : "Select something to go into"}>In</button>
    </span>
  {/if}

  {#if open}
    <div class="list" bind:this={listEl} use:opensFrom={() => opener} role="group" aria-label={open === "workshop" ? "Workshop" : `${LEVEL_WORDS[open]}: what is in it, and ways of looking`} data-level-list={open}>
      {#if open === "workshop"}
        <button type="button" class="row back" data-go="back" onclick={then(toSystem)}>‹ Back to {title}</button>
        {#each workshopRail as g (g.group)}
          <div class="grp" role="group" aria-label={g.words}>
            {#each g.lines as l (l.screen)}<button type="button" class="row way" aria-pressed={screen === l.screen} data-go={l.screen} title={l.hint} onclick={then(() => goScreen(l.screen))}>{l.label}</button>{/each}
          </div>
        {/each}
      {:else if listCell}
        {@const lv = listCell.level}
        {@const here = listCell.current}
        {#if listCell.level === "system" && listCell.current}
          <button type="button" class="row top" data-level-thing="@system" onclick={then(() => pressBody("@system"))}>The whole system <small>frame it again</small></button>
        {/if}
        {#each listThings as g, gi (gi)}
          <h2>{g.head || "In it"}</h2>
          <div class="grp things" role="group" aria-label={g.head || "In it"}>
            {#each g.rows as t (t.id)}<button type="button" class="row thing" class:on={t.on} data-level-thing={t.id} onclick={then(t.go)}>{t.label}{#if t.small} <small>{t.small}</small>{/if}</button>{/each}
          </div>
        {/each}
        {#if listWays.length}
          <h2>Ways of looking</h2>
          {#each listWays as g (g.group)}
            <div class="grp" role="group" aria-label={g.words}>
              {#each g.lines as l (l.screen)}<button type="button" class="row way" aria-pressed={here && screen === l.screen} data-go={l.screen} title={l.hint} onclick={then(() => goWay(lv, l.screen))}>{l.label}</button>{/each}
            </div>
          {/each}
        {/if}
        {#if listCell.current && ((postcards.length && onpostcard) || notesFor)}
          <h2>Kept here</h2>
          <div class="grp">
            {#if notesFor}<button type="button" class="row" data-place-notes-open onclick={(e) => ((notesFrom = opener), (open = null), (notesOpen = true), e.stopPropagation())} title="Description and notes for {notesFor.label === 'This campaign' ? 'this campaign' : notesFor.label}">Notes <small>{notesFor.label}</small></button>{/if}
            {#each onpostcard ? postcards : [] as p (p.id)}<button type="button" class="row" data-level-postcard={p.id} onclick={then(() => onpostcard!(p.id))}>{p.label} <small>postcard</small></button>{/each}
          </div>
        {/if}
      {/if}
    </div>
  {/if}
  {#if notesOpen && notesFor && session}<PlaceNotes {session} address={notesFor.address} label={notesFor.label} kicker={notesFor.kicker} from={notesFrom ?? lineEl ?? null} onclose={() => (notesOpen = false)} />{/if}
</nav>

<style>
  .place {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
    flex: 1 1 auto;
  }
  .backfwd {
    display: inline-flex;
    gap: 3px;
    flex: none;
  }
  .bf {
    width: 34px;
    height: 40px;
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: var(--sse-radius);
    background: transparent;
    color: var(--sse-ink);
    font: inherit;
    cursor: pointer;
  }
  .bf:disabled {
    color: var(--sse-ink-muted);
    opacity: 0.5;
    cursor: default;
  }
  .levels {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .cells {
    display: grid;
    grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    gap: 3px;
  }
  .lv {
    position: relative;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: stretch;
  }
  .lv-btn,
  .lv.current {
    min-height: 40px;
    padding: 2px 4px;
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: var(--sse-radius);
    background: transparent;
    color: var(--sse-ink);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-width: 0;
    font: inherit;
    cursor: pointer;
    transition: border-color var(--sse-motion) var(--sse-ease), transform var(--sse-motion) var(--sse-ease);
  }
  .lv-btn:hover {
    border-color: var(--sse-ink);
    transform: translateY(-1px);
  }
  .lv-btn:focus-visible,
  .name:focus-visible,
  .bf:focus-visible,
  .row:focus-visible {
    outline: 2px solid var(--sse-accent);
    outline-offset: 1px;
  }
  .lv-btn[aria-disabled="true"] {
    cursor: default;
    opacity: 0.6;
  }
  .lv-btn[aria-disabled="true"]:hover {
    transform: none;
    border-color: var(--sse-rule);
  }
  .lv.current {
    border-color: var(--sse-accent);
    cursor: default;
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
  .nm,
  .name {
    max-width: 100%;
    font-family: var(--sse-font-display);
    font-size: 15px;
    line-height: 1.15;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .lv.below .nm,
  .lv.none .nm {
    color: var(--sse-ink-muted);
  }
  .lv.none .nm {
    font-style: italic;
  }
  .title {
    margin: 0;
    max-width: 100%;
    min-width: 0;
    display: flex;
    justify-content: center;
    font-size: inherit;
    font-weight: 600;
  }
  .name {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .name:hover {
    text-decoration: underline dotted var(--sse-rule);
    text-underline-offset: 4px;
  }
  .sys-switch {
    position: absolute;
    right: 3px;
    top: 2px;
    display: inline-flex;
    color: var(--sse-ink-muted);
    font-size: 11px;
    cursor: pointer;
  }
  .sys-switch select {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    cursor: pointer;
  }
  .track {
    position: relative;
    height: 6px;
    margin-top: 2px;
  }
  .track::before {
    content: "";
    position: absolute;
    left: calc(50% / var(--n));
    right: calc(50% / var(--n));
    top: 2px;
    border-top: var(--sse-line) solid var(--sse-rule);
  }
  .marker {
    position: absolute;
    top: 0;
    left: calc((var(--at) + 0.5) * 100% / var(--n));
    width: 0;
    height: 0;
    border-left: 5px solid transparent;
    border-right: 5px solid transparent;
    border-bottom: 6px solid var(--sse-accent);
    transform: translateX(-50%);
    transition: left var(--sse-motion) var(--sse-ease);
  }
  .goto {
    flex: none;
    display: inline-flex;
    align-self: center;
  }
  /* The framing steps (FC1) for the body in view: a small strip hung under the line's right end, so the eight levels
     keep their room. */
  .steps-at {
    position: absolute;
    z-index: 6;
    top: calc(100% + 6px);
    right: 0;
    padding: 2px 6px;
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-rule, currentColor);
    border-radius: var(--sse-radius);
  }
  .lit-chip {
    align-self: center;
    padding: 1px 6px;
    border: var(--sse-line) solid var(--sse-accent);
    background: transparent;
    color: var(--sse-accent);
    font: 12px var(--sse-font-mono);
    cursor: pointer;
  }
  .outin {
    display: inline-flex;
    gap: 4px;
    align-self: center;
  }
  .oi {
    height: 30px;
    padding: 0 10px;
    font: inherit;
    font-size: 12px;
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    background: transparent;
    color: var(--sse-ink);
    cursor: pointer;
  }
  .oi:disabled {
    opacity: 0.4;
    cursor: default;
  }
  /* The list opens under the line, over the picture, in the chart style (17.9: paper, ink, thin rules). */
  .list {
    position: absolute;
    z-index: 30;
    top: calc(100% + 4px);
    left: 80px;
    width: min(320px, calc(100vw - 24px));
    max-height: 70vh;
    overflow: auto;
    padding: 10px 12px;
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    box-shadow: 0 6px 18px rgb(0 0 0 / 0.14);
  }
  .list h2 {
    margin: 8px 0 3px;
    font: 10px var(--sse-font-mono);
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .list h2:first-child {
    margin-top: 0;
  }
  .grp {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .row {
    position: relative;
    text-align: left;
    padding: 5px 8px;
    border: 0;
    background: none;
    color: var(--sse-ink);
    font: inherit;
    font-size: 14px;
    cursor: pointer;
  }
  .row:hover {
    background: var(--sse-ground);
  }
  .row small {
    color: var(--sse-ink-muted);
    font-size: 11px;
    margin-left: 4px;
  }
  .row.on,
  .row[aria-pressed="true"] {
    font-weight: 600;
  }
  .row[aria-pressed="true"]::before {
    content: "";
    position: absolute;
    left: 0;
    top: 6px;
    bottom: 6px;
    width: 3px;
    background: var(--sse-accent);
  }
  .row.back {
    color: var(--sse-accent);
  }
  .row.top {
    margin-bottom: 4px;
    border-bottom: 1px solid var(--sse-rule);
  }
  /* A narrower desk: the names give way first, then the line scrolls sideways (the phone's form, 17.9). */
  @media (max-width: 1180px) {
    .nm,
    .name {
      font-size: 13px;
    }
    .word {
      font-size: 9px;
    }
  }
  /* The level in view keeps room for its name, which opens its list: squeezed evenly with the rest it fell to nothing
     at 1000 px on air. The other seven share what is left, and the camera's marker follows. */
  @media (min-width: 761px) and (max-width: 1180px) {
    .cells {
      grid-template-columns: repeat(var(--n), minmax(auto, 1fr));
    }
    .lv.current {
      box-sizing: border-box;
      min-width: 72px;
    }
    .marker {
      left: calc(var(--at) * (100% - 72px) / (var(--n) - 1) + 36px);
    }
  }
  /* A small window: everything on the line draws in, so it stays clear of Find and of Out and In on Play. */
  @media (min-width: 761px) and (max-width: 1000px) {
    .place {
      gap: 3px;
    }
    .lv-btn {
      padding: 2px 0;
    }
    .bf {
      width: 24px;
      padding: 0;
    }
    .oi {
      padding: 0 4px;
    }
  }
  @media (max-width: 760px) {
    .place {
      flex-wrap: nowrap;
      overflow-x: auto;
      overflow-y: hidden;
      scrollbar-width: none;
    }
    .levels {
      flex: none;
    }
    .cells {
      grid-template-columns: repeat(var(--n), 88px);
    }
    .bf {
      height: 44px;
    }
    .lv-btn,
    .lv.current {
      min-height: 44px;
    }
    .steps-at {
      display: none;
    }
    .list {
      position: fixed;
      top: 104px;
      left: 12px;
      right: 12px;
      width: auto;
    }
    .oi {
      height: 44px;
      min-width: 56px;
      font-size: 14px;
    }
    /* On Play, Out and In are held at the row's two ends, thumb-sized, over the levels as the row scrolls (design 8). */
    .place.stepper .outin {
      display: contents;
    }
    .place.stepper .oi {
      position: sticky;
      z-index: 1;
      flex: none;
      align-self: center;
      background: var(--sse-ground);
    }
    .place.stepper .oi:disabled {
      opacity: 1;
      color: var(--sse-ink-muted);
      border-color: var(--sse-rule);
    }
    .place.stepper [data-step-out] {
      order: -1;
      left: 0;
    }
    .place.stepper [data-step-in] {
      order: 99;
      right: 0;
    }
  }
</style>
