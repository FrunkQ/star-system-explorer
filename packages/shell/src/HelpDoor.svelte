<!--
  The Help door (V3 gap 31): one door in More, and "?" anywhere. Its pages, in the order someone in trouble needs them
  (feedback loop FB1, design section 5): Getting started (the stage 1 walk, handover/test-drive.md, as a few lines a
  newcomer can follow with the doors that start it), Build a ship (OS1: agents/ship-help.json, which Tars answers from too), Report a problem (report/ReportSheet.svelte), What's new (from
  whats-new.json, one entry per stage end) and Keyboard. Above them, the other ways out: Ask Tars, Questions and ideas
  on GitHub Discussions, then Discord last (Report is the tab itself; Alex, 16 Dec 2026), and the acknowledgements page. V3's separate guides become tours in stage 6, and its physics reference
  is the flows themselves and Look up, so Help stays small. The dot on More's Help marks an entry this device has not
  seen; opening What's new marks it seen (the shell's openHelp, or the page switch here).
-->
<script lang="ts" module>
  import doc from "./documents/whats-new.json";
  import { loadPref, savePref } from "./prefs.ts";

  export type { HelpPage } from "../../ui-contract/src/index.ts";
  import type { HelpPage } from "../../ui-contract/src/index.ts";
  export interface NewsEntry {
    id: string;
    date: string;
    title: string;
    items: string[];
  }
  export const NEWS: NewsEntry[] = doc.entries;
  const SEEN = "help.seen";
  /** True when the newest entry is one this device has not opened yet. */
  export function unseenNews(): boolean {
    return NEWS.length > 0 && loadPref(SEEN) !== NEWS[0]!.id;
  }
  export function markNewsSeen(): void {
    if (NEWS.length) savePref(SEEN, NEWS[0]!.id);
  }
</script>

<script lang="ts">
  import { Segmented } from "../../chart-grammar/src/index.ts";
  import { SHIP_HELP } from "../../agents/src/tars.ts";
  import { SUPPORT_LINKS } from "./alpha.ts";
  import ReportSheet from "./report/ReportSheet.svelte";
  import { DISCUSSIONS_URL, type ReportContext } from "./report/report.ts";
  import type { IdeaDraft } from "../../agents/src/orac.ts";

  let {
    page = $bindable("new"),
    context,
    draft = null,
    onstart,
    onask,
    onsol,
    onyard,
  }: { page?: HelpPage; context: ReportContext; draft?: (IdeaDraft & { n: number }) | null; onstart: () => void; onask: () => void; onsol: () => void; onyard: () => void } = $props();

  const PAGES: { value: HelpPage; label: string }[] = [
    { value: "start", label: "Getting started" },
    { value: "ships", label: "Build a ship" },
    { value: "report", label: "Report a problem" },
    { value: "idea", label: "Suggest an idea" },
    { value: "new", label: "What's new" },
    { value: "keys", label: "Keyboard" },
  ];
  const discord = SUPPORT_LINKS.find((l) => l.label === "Discord");
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  function choose(v: HelpPage) {
    page = v;
    if (v === "new") markNewsSeen();
  }
</script>

<h2 id="help-title">Help</h2>
<p class="doors ways" data-help-ways>
  <button type="button" class="linkbtn" onclick={onask}>Ask Tars</button>
  <a class="linkbtn" href={DISCUSSIONS_URL} target="_blank" rel="noopener">Questions and ideas</a>
  {#if discord}<a class="linkbtn" href={discord.href} target="_blank" rel="noopener">Discord</a>{/if}
  <a class="linkbtn" href="./acknowledgements.html" target="_blank" rel="noopener" data-help-acknowledgements>Acknowledgements</a>
  <a class="linkbtn" href="./use-it.html" target="_blank" rel="noopener" data-help-use-it>Use it in your work</a>
</p>
<Segmented label="Help page" value={page} options={PAGES} onchange={choose} slide />

<div class="page" data-help-page={page}>
  {#if page === "report"}
    <ReportSheet {context} {onask} />
  {:else if page === "idea"}
    <ReportSheet {context} {onask} {draft} idea />
  {:else if page === "new"}
    {#each NEWS as e (e.id)}
      <section class="entry" data-news={e.id}>
        <h3>{e.title}</h3>
        <p class="when">{day(e.date)}</p>
        <ul>{#each e.items as it (it)}<li>{it}</li>{/each}</ul>
      </section>
    {/each}
  {:else if page === "ships"}
    <p class="doors first"><button type="button" class="linkbtn" onclick={onyard} data-help-yard>Open the Ship builder</button></p>
    {#each SHIP_HELP as s (s.id)}
      <section class="entry" data-ship-help={s.id}>
        <h3>{s.title}</h3>
        <p>{s.text}</p>
        {#if s.steps}<ol>{#each s.steps as t (t)}<li>{t}</li>{/each}</ol>{/if}
      </section>
    {/each}
  {:else if page === "start"}
    <p>A first walk round, about five minutes. Nothing needs a key or an account.</p>
    <ol class="walk">
      <li><b>Open the Solar System</b> from the start sheet, or <button type="button" class="linkbtn" data-help-sol onclick={onsol}>open it now</button>.</li>
      <li><b>Pick a world</b> on the chart. Its card shows what it is made of and how it moves.</li>
      <li><b>Ask why.</b> Every value has a "why?" beside it: where it came from, at the depth you choose (Curious, Science or Engine).</li>
      <li><b>Change something.</b> Choose the Edit desk and type a new value. Whatever follows from it changes too, and Ctrl+Z takes it back.</li>
      <li><b>Open the world</b> with "Open … ›" on its card: its globe, Mag for its magnetic field, and Cutaway on the rail.</li>
      <li><b>Run time</b> with Play on the ruler at the bottom.</li>
      <li><b>Go out and back.</b> The place line at the top goes out to the galaxy and the cosmic web; "‹ Back" on the rail returns you.</li>
      <li><b>Look things up.</b> "Look up" on the rail has elements, substances, constants and units.</li>
    </ol>
    <p class="doors">
      <button type="button" class="linkbtn" onclick={onstart}>Start sheet</button>
      <button type="button" class="linkbtn" onclick={onask}>Ask Tars what you can do here</button>
    </p>
  {:else}
    <dl>
      <dt>?</dt><dd>This help, on the Keyboard page</dd>
      <dt>Tab</dt><dd>Move between the chart's bodies, the card and the ruler</dd>
      <dt>Arrows</dt><dd>On the chart, the next or previous body; on the ruler, 1 % of the span</dd>
      <dt>Enter</dt><dd>Select the focused body; on the card, ink the typed value</dd>
      <dt>Esc</dt><dd>Put a typed value back, or clear the selection</dd>
      <dt>[ and ]</dt><dd>Previous or next body</dd>
      <dt>C, T</dt><dd>Go to the chart, go to the time ruler</dd>
      <dt>Page Up, Page Down, Home, End</dt><dd>On the ruler, larger steps</dd>
      <dt>A</dt><dd>Add here: a world round the selected star, or a moon round the selected planet (Edit desk)</dd>
      <dt>Drag a body, or Page Up, Page Down on it</dt><dd>Move its orbit out or in (Edit desk)</dd>
      <dt>Ctrl+C, Ctrl+X, Ctrl+V</dt><dd>Copy the selected body with everything that orbits it; cut a pasted body; paste a copied body (Edit desk)</dd>
      <dt>Ctrl+Z, Ctrl+Shift+Z</dt><dd>Undo, redo (each is a new correction on the chart's history)</dd>
      <dt>why?</dt><dd>On any value: where it came from, at three depths (Curious, Science, Engine); "Open the flow" puts its physics on the bench</dd>
      <dt>S</dt><dd>Big screen: change what the table sees without leaving where you are; then Enter shows this view, 1 to 9 your presets, H hides it</dd>
      <dt>B</dt><dd>Keep a postcard: keep where you are and how you are looking, or go back to one</dd>
      <dt>P</dt><dd>Chart or Physics: the flow editor and change requests</dd>
      <dt>V, E, R</dt><dd>Desk: Explore (look), Edit (change), Play (the table)</dd>
      <dt>Page Up, Page Down (Play desk)</dt><dd>Out and In along the place line: up a level, or down onto what is selected</dd>
      <dt>.</dt><dd>Frame what is selected in the 3D view; press again for the next step (with moons, alone, with its parent)</dd>
      <dt>/</dt><dd>Find: the search on the place line</dd>
      <dt>F (Play desk)</dt><dd>Fill the screen: the picture alone; the bar comes back at the top edge, and F or Esc brings everything back</dd>
      <dt>D</dt><dd>Depth: Curious, Science, Engine (how much every card and number says)</dd>
      <dt>N</dt><dd>Chart room or Night chart</dd>
      <dt>L</dt><dd>See the desk through the next lens (Basic, Advanced, Building, Running, as players see it)</dd>
    </dl>
  {/if}
</div>

<style>
  h2 {
    margin: 0 0 12px;
    font-family: var(--sse-font-display);
  }
  .page {
    margin: 14px 0 16px;
    max-height: min(60vh, 520px);
    overflow-y: auto;
    font-size: 14px;
  }
  .entry + .entry {
    margin-top: 16px;
    padding-top: 12px;
    border-top: var(--sse-line) solid var(--sse-rule);
  }
  h3 {
    margin: 0;
    font-size: 15px;
  }
  .when {
    margin: 2px 0 6px;
    color: var(--sse-ink-muted);
    font-size: 13px;
  }
  ul,
  ol {
    margin: 0;
    padding-left: 20px;
  }
  li + li {
    margin-top: 4px;
  }
  .doors {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    margin-top: 12px;
  }
  .first {
    margin: 0 0 12px;
  }
  .ways {
    margin: -4px 0 12px;
    font-size: 14px;
  }
  .linkbtn {
    border: none;
    background: none;
    padding: 0;
    height: auto;
    color: var(--sse-accent-ink);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 6px 16px;
    margin: 0;
  }
  dt {
    font-family: var(--sse-font-mono);
    font-size: 13px;
  }
  dd {
    margin: 0;
  }
</style>
