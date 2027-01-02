<!--
  The start sheet (top-level design 3.1 and 16, step 3): what the app opens on.
  Begin (carry on or the sample campaign, grow a new system, open or bring a
  campaign), What it can do (ten verbs, each opening the real thing), one line
  of reassurance, and an opening line that changes by itself. Lines and verbs
  are data (start.lines.json); anything that names a feature not built yet is
  held back. Not modal: Escape or "Go to the chart" leaves it, and it can be
  reopened from More.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { fade } from "svelte/transition";
  import { MADE_LINE, SUPPORT_LINKS, V3_URL, VIDEO_CREDIT, VIDEO_EXCEPTION } from "./alpha.ts";
  import { reportThis } from "./report/report.ts";
  import { BUILD, buildLine } from "./site.ts";
  import { opensKey, pickLine, safeHref, shownLines, type PackIntro, type StartLine, type StartLinesDoc, type StartOpens } from "../../ui-contract/src/index.ts";
  import { reducedMotion } from "../../chart-grammar/src/index.ts";
  import { loadPref, savePref } from "./prefs.ts";
  import { appCopy } from "./device/app-copy.svelte.ts";

  export type Starter = "alpha_centauri" | "sirius" | "procyon" | "61_cygni" | "kepler_16";
  export type StartAction = StartOpens | { door: "sol" | "carry" | "grow" | "bring" | "chart"; then?: "ahead" } | { door: "starter"; starter: Starter };
  // The measured double stars in packs/base-starters, in the order the line names them.
  const STARTERS: readonly { id: Starter; name: string }[] = [
    { id: "alpha_centauri", name: "Alpha Centauri" },
    { id: "sirius", name: "Sirius" },
    { id: "procyon", name: "Procyon" },
    { id: "61_cygni", name: "61 Cygni" },
    { id: "kepler_16", name: "Kepler-16" },
  ];
  interface AtlasEntry {
    verb: string;
    hint: string;
    /** The desk it belongs to on the sheet: Edit, Play or Explore (Alex, 29 Nov: grouped by desk, toolkit first). */
    desk: "edit" | "play" | "explore";
    opens: StartOpens;
    /** Its guided walk (GW3): the first press walks it; after that the press opens the thing, and "Walk me through
     * it" is beside it. */
    walk?: string;
    needs?: string[];
  }
  const DESK_GROUPS = [
    { id: "edit", words: "Edit", sub: "make it yours" },
    { id: "play", words: "Play", sub: "at the table" },
    { id: "explore", words: "Explore", sub: "look around, ask why" },
  ] as const;

  let {
    doc,
    built,
    carryOn,
    sample,
    ready,
    walks,
    walked,
    intros = [],
    onopen,
    onabout,
    onsystem,
    onfresh,
    ondevice,
  }: {
    doc: StartLinesDoc & { atlas: AtlasEntry[] };
    built: ReadonlySet<string>;
    carryOn: { title: string; when: string } | null;
    sample: string;
    ready: boolean;
    /** The walks that can be played here (their needs are built). */
    walks: ReadonlySet<string>;
    /** The walks this device has walked. */
    walked: readonly string[];
    /** The added packs that introduce themselves (`provides.other.introduction`), offered at the top (Alex, 15 Dec
     * 2026: "When the history pack is loaded it should offer itself on the First page - at the top"). */
    intros?: readonly PackIntro[];
    onopen: (a: StartAction) => void;
    /** Open a pack's own pages ("About this pack", track PP). Absent: no "Read more". */
    onabout?: (pack: string) => void;
    /** Go to a star system a pack brings, entering it the first time. Absent: no such button. */
    onsystem?: (id: string) => void;
    /** Start fresh (alpha aid, Alex 27 Nov: "just during alpha - at beta we can calm down"). */
    onfresh?: () => void;
    /** Keep the app on this device, and see what ever leaves it (OF1). */
    ondevice?: () => void;
  } = $props();

  const readList = (k: string): string[] => {
    try {
      const v = JSON.parse(loadPref(k) ?? "[]");
      return Array.isArray(v) ? v.map(String) : [];
    } catch {
      return [];
    }
  };
  const visits = untrack(() => Number(loadPref("start.visits") ?? "0") || 0);
  let skip = $state(loadPref("start") === "skip");
  let line = $state<StartLine | null>(null);
  untrack(() => {
    line = pickLine(doc.lines, built, { visits, last: loadPref("start.last"), opened: readList("start.opened") }, Math.random());
    savePref("start.visits", String(visits + 1));
    if (line) savePref("start.last", line.id);
  });
  // An entry is shown when what it names is built and, if it has a walk, the walk can be played: no option arrives
  // without its walk (Alex, 29 Nov).
  const atlas = $derived(doc.atlas.filter((a) => (a.needs ?? []).every((n) => built.has(n)) && (!a.walk || walks.has(a.walk))));
  const firstPress = (a: AtlasEntry) => !!a.walk && !walked.includes(a.walk);
  const pick = (a: AtlasEntry) => (firstPress(a) ? open({ walk: a.walk! }) : open(a.opens));
  const GROW_WALK = "grow-a-system";
  const many = $derived(shownLines(doc.lines, built).length > 1);

  // The line gives way to the next about every twelve seconds, holding still under the pointer or focus; with reduced
  // motion it changes per visit only.
  let held = $state(false);
  $effect(() => {
    if (reducedMotion() || !many) return;
    const t = setInterval(() => {
      if (held) return;
      const next = pickLine(doc.lines, built, { visits: Number.MAX_SAFE_INTEGER, last: line?.id, opened: readList("start.opened") }, Math.random());
      if (next) ((line = next), savePref("start.last", next.id));
    }, 12000);
    return () => clearInterval(t);
  });

  function open(a: StartAction) {
    if (!("door" in a && ["sol", "starter", "carry", "grow", "bring", "chart"].includes(a.door))) {
      const seen = readList("start.opened");
      const k = opensKey(a);
      if (!seen.includes(k)) savePref("start.opened", JSON.stringify([...seen, k]));
    }
    onopen(a);
  }
  function setSkip(v: boolean) {
    skip = v;
    savePref("start", v ? "skip" : "show");
  }
  const showable = (o: StartOpens) => !("link" in o);
</script>

<section class="start" aria-labelledby="start-title" data-start>
  <div class="sheet">
    <header class="head">
      <p class="mark" id="start-title">Star System Explorer <span class="stage">Alpha</span>{#if BUILD.channel === "beta" || BUILD.channel === "preview"} <span class="stage" data-channel={BUILD.channel}>Beta</span>{/if}</p>
      <div class="line" aria-live="polite" role="group" aria-label="About" onpointerenter={() => (held = true)} onpointerleave={() => (held = false)} onfocusin={() => (held = true)} onfocusout={() => (held = false)}>
        {#if line}
          {#key line.id}
            <div class="said" in:fade={{ duration: reducedMotion() ? 0 : 600 }} data-start-line={line.id}>
              <h1>{line.headline}</h1>
              <p>
                {line.sentence}
                {#if showable(line.opens)}<button type="button" class="show" disabled={!ready} onclick={() => open(line!.opens)}>Show me ›</button>
                {:else if "link" in line.opens && safeHref(line.opens.link)}<a class="show" href={safeHref(line.opens.link)} target="_blank" rel="noopener">Show me ›</a>{/if}
              </p>
            </div>
          {/key}
        {/if}
      </div>
    </header>

    <!-- Packs added to this campaign introduce themselves first: what each is, how it is used, and its walk. -->
    {#if intros.length}
      <section class="intros" aria-label="Added to this campaign" data-pack-intros>
        {#each intros as p (p.pack)}
          <article class="intro" aria-labelledby="intro-{p.pack}" data-pack-intro={p.pack}>
            <p class="eyebrow">Added to this campaign</p>
            <h2 id="intro-{p.pack}">{p.headline}</h2>
            <p class="what">{p.what}</p>
            {#if p.how.length}<ul class="how">{#each p.how as l, i (i)}<li>{l}</li>{/each}</ul>{/if}
            <p class="acts">
              <!-- A pack with postcards starts on them (Alex, 15 Dec 2026); its walk is beside them. -->
              {#if p.opens && p.postcards}<button type="button" class="go" disabled={!ready} onclick={() => open(p.opens!)} data-pack-open={p.pack} data-pack-postcards={p.postcards}>{p.postcards === 1 ? "See its postcard" : `See its ${p.postcards} postcards`} ›</button>{/if}
              {#if onsystem}{#each p.systems as s (s.id)}<button type="button" class="go" class:alt={!!p.postcards} disabled={!ready} onclick={() => onsystem(s.id)} data-pack-go-system={s.id}>Go to {s.title} ›</button>{/each}{/if}
              {#if p.walk}<button type="button" class="go" class:alt={!!p.postcards} disabled={!ready} onclick={() => open({ walk: p.walk!.id })} data-pack-walk={p.walk.id}>{walked.includes(p.walk.id) ? "Walk me through it again" : "Show me how"} ›</button>{/if}
              {#if p.opens && !p.postcards}<button type="button" class="linkbtn" disabled={!ready} onclick={() => open(p.opens!)} data-pack-open={p.pack}>Open it ›</button>{/if}
              {#if onabout}<button type="button" class="linkbtn" disabled={!ready} onclick={() => onabout(p.pack)} data-pack-about={p.pack}>Read more ›</button>{/if}
            </p>
          </article>
        {/each}
      </section>
    {/if}

    <!-- Alex, 24 Nov: say plainly that this is an alpha preview, and point anyone who wants to use it for real to V3. -->
    <aside class="alpha" aria-label="Alpha" data-alpha>
      <p><b>This is an alpha preview.</b> Most of the core is built, but it is not yet pulled together into one interface, so expect rough edges and gaps. It shows what is coming.</p>
      <p>To use Star System Explorer for real today, use <a href={V3_URL} target="_blank" rel="noopener" data-v3-link>version 3 ›</a></p>
      {#if onfresh}<p>Not seeing what is new? This browser remembers your choices and your campaign between visits. <button type="button" class="fresh" data-start-fresh onclick={onfresh}>Start fresh…</button></p>{/if}
    </aside>

    <div class="cols">
      <section class="begin" aria-labelledby="begin-h">
        <h2 id="begin-h">Begin</h2>
        {#if built.has("sol")}
          <button type="button" class="door" class:primary={!carryOn} data-door="sol" disabled={!ready} onclick={() => open({ door: "sol" })}><b>Open the Solar System</b><span>{#if !carryOn}<em class="here">Start here.</em> {/if}The Sun, its planets and belts, as measured</span></button>
          <p class="doubles" data-doubles>Or a double star, as measured:
            {#each STARTERS as s, i (s.id)}{#if i}{" · "}{/if}<button type="button" class="linkbtn" data-door="starter" data-starter={s.id} disabled={!ready} onclick={() => open({ door: "starter", starter: s.id })}>{s.name}</button>{/each}
          </p>
        {/if}
        {#if carryOn}
          <button type="button" class="door primary" data-door="carry" onclick={() => open({ door: "carry" })}><b>Carry on: {carryOn.title}</b><span>kept {carryOn.when}</span></button>
        {:else}
          <button type="button" class="door" class:primary={!built.has("sol")} data-door="carry" onclick={() => open({ door: "carry" })}><b>Open the sample campaign</b><span>{sample}: a K dwarf with five worlds and their moons</span></button>
        {/if}
        <button type="button" class="door" data-door="grow" disabled={!ready} onclick={() => open(walks.has(GROW_WALK) && !walked.includes(GROW_WALK) ? { walk: GROW_WALK } : { door: "grow" })}><b>Grow a new system</b><span>from a cloud of gas, every stage kept</span></button>
        <button type="button" class="door" data-door="bring" disabled={!ready} onclick={() => open({ door: "bring" })}><b>Open or bring a campaign</b><span>a campaign file, or a V3 save</span></button>
        {#if !ready}<p class="wait" aria-busy="true">Opening the chart…</p>{/if}
      </section>

      <section class="atlas" aria-labelledby="atlas-h">
        <h2 id="atlas-h">What it can do</h2>
        {#each DESK_GROUPS as g (g.id)}
          {@const here = atlas.filter(({ desk: group }) => group === g.id)}
          {#if here.length}
            <section class="group" aria-labelledby="atlas-{g.id}" data-atlas-desk={g.id}>
              <h3 id="atlas-{g.id}">{g.words} <small>{g.sub}</small></h3>
              <ol>
                {#each here as a (a.verb)}
                  <li class:walked={!!a.walk && !firstPress(a)}>
                    <button type="button" disabled={!ready} onclick={() => pick(a)} data-atlas={opensKey(a.opens)} data-atlas-walk={firstPress(a) ? a.walk : undefined}><b>{a.verb}</b><span>{a.hint}</span></button>
                    {#if a.walk && !firstPress(a)}<button type="button" class="again" disabled={!ready} onclick={() => open({ walk: a.walk! })} data-walk-again={a.walk}>Walk me through it</button>{/if}
                  </li>
                {/each}
              </ol>
            </section>
          {/if}
        {/each}
      </section>
    </div>

    <footer class="foot">
      <p>Runs on your own device, with no account. Your work is kept here.{#if ondevice}{" "}<button type="button" class="linkbtn" data-start-device onclick={ondevice}>{appCopy.offered || appCopy.ready ? "A newer version is out" : appCopy.state === "yes" ? "Kept here: opens with no connection" : "Use it with no connection"}</button>{/if}</p>
      <label><input type="checkbox" checked={skip} onchange={(e) => setSkip((e.currentTarget as HTMLInputElement).checked)} /> Open straight to the chart next time</label>
      <button type="button" class="linkbtn" data-door="chart" onclick={() => open({ door: "chart" })}>Go to the chart ›</button>
    </footer>
    <p class="made" data-made>
      {#if buildLine()}<span data-build={BUILD.channel}>{buildLine()}</span> · {/if}© 2026 FrunkQ · Apache-2.0 · {MADE_LINE} · <button type="button" class="linkbtn" data-start-report onclick={() => reportThis()}>Report a problem</button> · <a href="./acknowledgements.html" target="_blank" rel="noopener" data-start-acknowledgements>Acknowledgements</a>{#each SUPPORT_LINKS as l (l.label)}{" · "}<a href={l.href} target="_blank" rel="noopener" data-support={l.label}>{l.label}</a>{/each}
    </p>
    <p class="made" data-video-credit><b>Using SSE4 in your videos.</b> {VIDEO_CREDIT} {VIDEO_EXCEPTION}</p>
  </div>
</section>

<style>
  .start {
    position: fixed;
    inset: 0;
    z-index: 40;
    overflow: auto;
    background: var(--sse-ground);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
  }
  .sheet {
    box-sizing: border-box;
    max-width: 1080px;
    margin: 0 auto;
    padding: 48px 32px 32px;
    display: flex;
    flex-direction: column;
    gap: 36px;
    min-height: 100%;
  }
  .mark {
    margin: 0 0 18px;
    font-family: var(--sse-font-mono);
    font-size: 12px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .line {
    min-height: 132px;
    display: grid;
  }
  .said {
    grid-area: 1 / 1;
  }
  h1 {
    margin: 0 0 10px;
    font-family: var(--sse-font-display);
    font-weight: 400;
    font-size: clamp(30px, 4.4vw, 48px);
    line-height: 1.08;
    max-width: 22ch;
  }
  .said p {
    margin: 0;
    font-size: 17px;
    max-width: 60ch;
    color: var(--sse-ink-muted);
  }
  .show {
    margin-left: 6px;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: var(--sse-accent);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .stage {
    margin-left: 8px;
    padding: 1px 6px;
    border: var(--sse-line, 1px) solid var(--sse-accent);
    color: var(--sse-accent);
    border-radius: 2px;
  }
  .made {
    margin: 0;
    max-width: 72ch;
    font-size: 13px;
    line-height: 1.45;
    color: var(--sse-ink-muted);
  }
  .made a {
    color: var(--sse-accent);
    text-underline-offset: 3px;
  }
  .intros {
    display: grid;
    gap: 12px;
    margin-top: -12px;
  }
  .intro {
    padding: 14px 18px;
    border: var(--sse-line, 1px) solid var(--sse-accent);
    background: var(--sse-ground-raised);
    max-width: 80ch;
    font-size: 15px;
    line-height: 1.45;
  }
  .intro .eyebrow {
    margin: 0 0 2px;
    font-family: var(--sse-font-mono);
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .intro h2 {
    margin: 0 0 6px;
    font-family: inherit;
    font-size: 20px;
    letter-spacing: 0;
    text-transform: none;
    color: var(--sse-ink);
  }
  .intro .what {
    margin: 0;
  }
  .intro .how {
    margin: 8px 0 0;
    padding-left: 1.2em;
    color: var(--sse-ink-muted);
  }
  .intro .acts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 16px;
    margin: 12px 0 0;
  }
  .intro .go {
    font: inherit;
    padding: 6px 14px;
    border: var(--sse-line, 1px) solid var(--sse-ink);
    background: var(--sse-ink);
    color: var(--sse-ground);
    cursor: pointer;
  }
  .intro .go.alt {
    background: transparent;
    color: var(--sse-ink);
  }
  .intro .go:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .alpha {
    margin-top: -12px;
    padding: 12px 16px;
    border-left: 3px solid var(--sse-accent);
    background: var(--sse-ground-raised);
    max-width: 72ch;
    font-size: 15px;
    line-height: 1.45;
  }
  .alpha p {
    margin: 0;
  }
  .alpha p + p {
    margin-top: 6px;
  }
  .alpha .fresh {
    font: inherit;
    padding: 2px 10px;
    border: var(--sse-line, 1px) solid currentColor;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  .alpha a {
    color: var(--sse-accent);
    text-underline-offset: 3px;
    white-space: nowrap;
  }
  .cols {
    display: grid;
    grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
    gap: 40px;
  }
  h2 {
    margin: 0 0 12px;
    font-family: var(--sse-font-mono);
    font-size: 12px;
    font-weight: 400;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .begin {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .door {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 14px 16px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
    box-shadow: var(--sse-card-shadow);
  }
  .door b {
    font-family: var(--sse-font-display);
    font-weight: 400;
    font-size: 20px;
  }
  .door span {
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  .door.primary {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .here {
    font-style: normal;
    font-family: var(--sse-font-mono);
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .door.primary span {
    color: var(--sse-ground);
    opacity: 0.8;
  }
  .door:disabled,
  .atlas button:disabled {
    opacity: 0.5;
    cursor: progress;
  }
  .doubles {
    margin: -4px 0 0;
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  .doubles .linkbtn:disabled {
    opacity: 0.5;
    cursor: progress;
  }
  .wait {
    margin: 0;
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  .atlas {
    counter-reset: atlas;
  }
  .atlas li.walked > button:first-child {
    padding-bottom: 28px;
  }
  .group + .group {
    margin-top: 18px;
  }
  .group h3 {
    margin: 0 0 4px;
    font-family: var(--sse-font-mono);
    font-weight: 500;
    font-size: 12px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-accent);
  }
  .group h3 small {
    font: inherit;
    letter-spacing: 0;
    text-transform: none;
    color: var(--sse-ink-muted);
    margin-left: 8px;
  }
  .atlas li {
    position: relative;
  }
  .atlas button.again {
    position: absolute;
    right: 8px;
    bottom: 6px;
    width: auto;
    display: inline;
    padding: 0;
    font-size: 12px;
    color: var(--sse-accent);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .atlas button.again::before {
    content: none;
  }
  .atlas ol {
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    border-top: var(--sse-line) solid var(--sse-ink);
  }
  .atlas li {
    border-bottom: 1px solid var(--sse-ink-faint);
    counter-increment: atlas;
  }
  .atlas button {
    width: 100%;
    display: grid;
    grid-template-columns: 2.2em 1fr;
    gap: 0 6px;
    padding: 12px 8px 12px 0;
    border: 0;
    background: none;
    color: var(--sse-ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .atlas button::before {
    content: counter(atlas, decimal-leading-zero);
    grid-row: span 2;
    font-family: var(--sse-font-mono);
    font-size: 12px;
    color: var(--sse-ink-muted);
    padding-top: 3px;
  }
  .atlas button b {
    font-weight: 600;
  }
  .atlas button span {
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  .atlas button:hover b,
  .door:not(.primary):hover b {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .foot {
    margin-top: auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 24px;
    padding-top: 16px;
    border-top: 1px solid var(--sse-ink-faint);
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  .foot p {
    margin: 0;
    flex: 1 1 320px;
  }
  .foot label {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .linkbtn {
    border: 0;
    background: none;
    padding: 0;
    font: inherit;
    color: var(--sse-ink);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  @media (max-width: 760px) {
    .sheet {
      padding: 28px 16px 20px;
      gap: 24px;
    }
    .line {
      min-height: 168px;
    }
    .cols {
      grid-template-columns: minmax(0, 1fr);
      gap: 24px;
    }
    .atlas ol {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
