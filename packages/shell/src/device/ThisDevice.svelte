<!--
  This device (OF1; Alex, 2 Jan 2027: "Is the app still installable? And can it offer to download the Common Explorer
  store offerings, so it's got them locally cached?" and "It proves to them that there is no server"). Three things, in
  the order someone asks them: keep the app here, keep packs here, and what ever leaves. Opening it asks nobody anything;
  each download says its size on the button that starts it.
-->
<script lang="ts">
  import { bytesWords } from "../your-data.ts";
  import { appCopy, checkNewer, costOf, forgetApp, getNewer, install, keep, keepUpToDate, look, switchNow } from "./app-copy.svelte.ts";
  import { ASKED, UNASKED } from "./outside.ts";
  import { newer } from "../../../ui-contract/src/index.ts";
  import { dropItem, keepItem, keptItems, readShelves, suggested, withNeeds, type KeptItem, type ShelfItem } from "./shelf.ts";

  let {
    save,
    added,
    onadd,
  }: {
    /** Keep the open campaign before the page reloads into a newer build; null when kept, else why not. */
    save: () => Promise<string | null>;
    /** The packs the open campaign has, by id, with their versions; null on the start sheet, where none is open. */
    added: ReadonlyMap<string, string> | null;
    /** Offer a kept pack to the open campaign, through the same door as any pack from Explorers. */
    onadd: (metaUrl: string) => void;
  } = $props();

  void look();
  let cost = $state<number | null>(null);
  let note = $state<string | null>(null);
  let confirmForget = $state(false);
  const part = $derived(appCopy.size ? Math.min(100, Math.round((100 * appCopy.done) / appCopy.size)) : 0);

  async function price() {
    note = null;
    const l = await costOf();
    if (l?.off) note = "Keeping the app is turned off for now, while something in it is put right. It still works from the site.";
    else if (l) cost = l.size;
    else note = "The site could not be reached, so there is nothing to download from.";
  }
  async function change() {
    const r = await switchNow(save);
    if (!r) return;
    note = "others" in r ? `Close the other ${r.others === 1 ? "window" : `${r.others} windows`} of the app first, so that no two run different versions. Or close them all: it changes by itself the next time you open it.` : `Not changed: your campaign could not be kept first (${r.why}).`;
  }
  async function check() {
    note = null;
    await checkNewer();
    if (!appCopy.offered && !appCopy.ready && !appCopy.why) note = "You have the newest version.";
  }

  let kept = $state.raw<KeptItem[]>([]);
  let shelves = $state.raw<ShelfItem[] | null>(null);
  let picked = $state<string[]>([]);
  let busy = $state<string | null>(null);
  let packNote = $state<string | null>(null);
  const refresh = async () => (kept = await keptItems());
  void refresh();
  const keptAt = $derived(new Map(kept.map((k) => [k.id, k.version])));
  const fresher = (i: ShelfItem) => keptAt.has(i.id) && newer(i.version, keptAt.get(i.id)!);
  const offered = $derived((shelves ?? []).filter((i) => !keptAt.has(i.id) || fresher(i)));
  const groups = $derived([
    { id: "suggested", title: "Suggested", words: "Our own, and packs whose licence lets anyone keep a copy.", items: offered.filter(suggested) },
    { id: "others", title: "Others on Explorers", words: "Their makers set their own terms: read them before you pick.", items: offered.filter((i) => !suggested(i)) },
  ]);
  const plan = $derived(withNeeds(picked, shelves ?? []));
  const toFetch = $derived(plan.items.filter((i) => !keptAt.has(i.id) || fresher(i)));
  const brought = $derived(toFetch.filter((i) => !picked.includes(i.id)));
  const total = $derived(toFetch.reduce((n, i) => n + i.bytes, 0));

  async function see() {
    busy = "Asking Explorers what it has…";
    packNote = null;
    const r = await readShelves();
    busy = null;
    if (!r.ok) return void (packNote = `${r.why} The packs already here still work.`);
    shelves = r.items;
    // The suggested ones start ticked: one press brings them, and nothing is fetched before it.
    picked = r.items.filter((i) => suggested(i) && (!keptAt.has(i.id) || fresher(i))).map((i) => i.id);
  }
  async function fetchPicked() {
    const list = [...toFetch];
    const failed: string[] = [];
    packNote = null;
    for (const [n, i] of list.entries()) {
      busy = `Fetching ${i.title}, ${n + 1} of ${list.length}…`;
      const why = await keepItem(i);
      if (why) failed.push(why);
      await refresh();
    }
    busy = null;
    picked = picked.filter((id) => offered.some((i) => i.id === id));
    const got = list.length - failed.length;
    packNote = `${got ? `${got} ${got === 1 ? "pack is" : "packs are"} on this device, and every file matches its listing.` : ""} ${failed.join(" ")}`.trim();
  }
  async function drop(i: KeptItem) {
    await dropItem(i.slug);
    await refresh();
  }
</script>

<h2 id="this-device-title">This device</h2>
<p>Every sum is done here, on your own device, and your campaign is kept here. We collect nothing about what you do. The way to check that is to keep the app here, turn your connection off, and use it.</p>

<section data-app-copy={appCopy.state}>
  <h3>The app</h3>
  {#if appCopy.state === "unable"}
    <p>This browser will not keep the app: a private window, or a browser with site storage turned off. It works here as long as you are connected.</p>
  {:else if appCopy.state === "fetching"}
    <p role="status" data-app-progress={part}>Fetching it: {part}%{appCopy.size ? ` of ${bytesWords(appCopy.size)}` : ""}. You can carry on.</p>
    <progress max="100" value={part} aria-label="Fetching the app"></progress>
  {:else if appCopy.state === "yes"}
    <p data-app-kept>The app is kept on this device{appCopy.kept ? ` (${bytesWords(appCopy.kept)})` : ""} and opens with no connection.{#if !appCopy.inUse} This window still comes from the site; the next one you open will not.{/if}</p>
    {#if appCopy.ready}
      <p class="row" data-app-ready><span>A newer version is here and checked.</span> <button type="button" data-app-switch onclick={change}>Save and change to it</button></p>
    {:else if appCopy.offered}
      <p class="row" data-app-offered><span>A newer version is out.</span> <button type="button" data-app-newer onclick={() => void getNewer()}>Get it ({bytesWords(appCopy.offered.size)})</button></p>
    {/if}
    <label class="row"><input type="checkbox" data-app-always checked={appCopy.always} onchange={(e) => void keepUpToDate(e.currentTarget.checked)} /> Fetch newer versions without asking me</label>
    {#if confirmForget}
      <p class="row" role="alert"><span>The app then needs a connection to open. Your campaign and packs stay.</span> <button type="button" data-app-forget onclick={() => ((confirmForget = false), (cost = null), void forgetApp())}>Remove the app's copy</button> <button type="button" class="linkbtn" onclick={() => (confirmForget = false)}>Keep it</button></p>
    {:else}
      <p class="row"><button type="button" class="linkbtn" data-app-check onclick={check}>Look for a newer version</button> · <button type="button" class="linkbtn" data-app-remove onclick={() => (confirmForget = true)}>Remove it from this device…</button></p>
      <p class="hint">If the kept app ever fails to open, add <b>?live</b> to its address: it then comes from our site again, and the kept copy goes.</p>
    {/if}
  {:else}
    <p>Now the app comes from our site each time. Kept here, it opens with no connection, with all its worlds, packs and measured ground.</p>
    {#if cost === null}<p class="row"><button type="button" data-app-price onclick={price}>Keep the app on this device…</button></p>
    {:else}<p class="row"><button type="button" data-app-keep onclick={() => void keep()}>Download it ({bytesWords(cost)})</button></p>{/if}
  {/if}
  {#if appCopy.canInstall && appCopy.state !== "unable"}<p class="row"><button type="button" class="quiet" data-app-install onclick={() => void install()}>Give it its own window and icon</button></p>
  {:else if appCopy.installed && appCopy.state === "no"}<p class="hint">It has its own window, but still comes from our site until you keep it here.</p>
  {:else if !appCopy.installed && appCopy.state === "yes"}<p class="hint">For its own window and icon, use your browser's Install, Add to Dock or Add to Home Screen. Safari clears a site it has not seen for a week unless it is installed that way.</p>{/if}
  {#if appCopy.why}<p role="alert" data-app-problem>It stopped: {appCopy.why}. What arrived is kept, so trying again carries on from there.</p>{/if}
  {#if note}<p role="status" data-app-note>{note}</p>{/if}
</section>

<section data-pack-shelf>
  <h3>Packs from Explorers</h3>
  {#if kept.length}
    <ul class="packs">
      {#each kept as k (k.slug)}
        <li data-kept-pack={k.id}>
          <span><b>{k.title}</b> {k.version}{k.maker ? `, by ${k.maker}` : ""}, {bytesWords(k.bytes)}</span>
          <span class="acts">{#if !added}<small>open a campaign to add it</small>{:else if added.get(k.id) === k.version}<small>in this campaign</small>{:else}<button type="button" class="linkbtn" data-pack-add={k.id} onclick={() => onadd(k.metaUrl)}>{added.has(k.id) ? `Update this campaign from ${added.get(k.id)}` : "Add to this campaign"}</button>{/if} · <button type="button" class="linkbtn" data-pack-drop={k.id} onclick={() => void drop(k)} aria-label="Remove {k.title} from this device">Remove</button></span>
        </li>
      {/each}
    </ul>
  {:else}
    <p>Keep packs here and you can add them to any campaign with no connection.</p>
  {/if}
  {#if !shelves}
    <p class="row"><button type="button" data-packs-see disabled={!!busy} onclick={see}>{kept.length ? "See what is new on Explorers" : "See what Explorers has"}</button></p>
  {:else if !offered.length}
    <p data-packs-all>Everything on Explorers is on this device, at its newest version.</p>
  {:else}
    {#each groups as g (g.id)}
      {#if g.items.length}
        <fieldset data-packs={g.id} disabled={!!busy}>
          <legend>{g.title} <small>{g.words}</small></legend>
          {#each g.items as i (i.id)}
            <label data-pack={i.id}>
              <input type="checkbox" value={i.id} bind:group={picked} />
              <span><b>{i.title}</b>{fresher(i) ? ` ${keptAt.get(i.id)} to ${i.version}` : ""}, {bytesWords(i.bytes)}{i.maker ? `, by ${i.maker}` : ""}<small>{i.summary}</small><small class="licence">{i.licence ?? "No licence given"}</small></span>
            </label>
          {/each}
        </fieldset>
      {/if}
    {/each}
    {#if brought.length}<p class="hint" data-packs-brought>With them: {brought.map((i) => i.title).join(", ")}, which they need.</p>{/if}
    {#if plan.missing.length}<p role="alert" data-packs-missing>Nobody has published {plan.missing.join(", ")}, which one of these needs.</p>{/if}
    <p class="row"><button type="button" data-packs-fetch disabled={!toFetch.length || !!busy} onclick={fetchPicked}>{toFetch.length ? `Download ${toFetch.length} (${bytesWords(total)})` : "Pick some to download"}</button></p>
  {/if}
  {#if busy}<p role="status" data-packs-busy>{busy}</p>{/if}
  {#if packNote}<p role="status" data-packs-note>{packNote}</p>{/if}
</section>

<section data-outside>
  <h3>What leaves this device</h3>
  <p>By itself:</p>
  {@render lines(UNASKED)}
  <p>Only when you do it:</p>
  {@render lines(ASKED)}
</section>

{#snippet lines(list: typeof ASKED)}
  <dl>
    {#each list as o (o.id)}
      <dt>{o.who}</dt>
      <dd data-outside-line={o.id}>{o.when} <span>{o.what}</span></dd>
    {/each}
  </dl>
{/snippet}

<style>
  section {
    margin-top: 20px;
  }
  h3 {
    margin: 0 0 6px;
  }
  p {
    margin: 6px 0;
    font-size: 14px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 14px;
  }
  button:not(.linkbtn) {
    min-height: 40px;
    padding: 0 16px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ink);
    color: var(--sse-on-ink);
    font-family: var(--sse-font-body);
  }
  button.quiet {
    background: none;
    color: var(--sse-ink);
  }
  button:disabled {
    opacity: 0.5;
  }
  .linkbtn {
    height: auto;
    padding: 0;
    border: none;
    background: none;
    color: var(--sse-accent-ink);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
  progress {
    width: 100%;
    accent-color: var(--sse-accent);
  }
  .packs {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .packs li {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 2px 12px;
    padding: 6px 0;
    border-bottom: 1px solid var(--sse-line-quiet, rgb(128 128 128 / 30%));
    font-size: 14px;
  }
  fieldset {
    margin: 10px 0;
    padding: 0;
    border: none;
  }
  legend {
    padding: 0;
    font-weight: 600;
    font-size: 14px;
  }
  legend small {
    font-weight: 400;
    color: var(--sse-ink-muted);
  }
  fieldset label {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 8px;
    padding: 6px 0;
    font-size: 14px;
  }
  label small {
    display: block;
    color: var(--sse-ink-muted);
  }
  .licence {
    font-style: italic;
  }
  .hint {
    color: var(--sse-ink-muted);
    font-size: 13px;
  }
  dl {
    margin: 0;
    font-size: 14px;
  }
  dt {
    font-weight: 600;
  }
  dd {
    margin: 0 0 8px;
  }
  dd span {
    color: var(--sse-ink-muted);
  }
</style>
