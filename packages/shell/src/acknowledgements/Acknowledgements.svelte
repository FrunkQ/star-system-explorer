<!--
  Acknowledgements (Alex, 24 Dec 2026): everyone whose work SSE4 rests on. Papers first, each saying whether it has been
  checked and what uses it; then data and settings, code, libraries and fonts. Nothing here is typed by hand: the build
  gathers it (scripts/build-acknowledgements.mjs). A "why?" opens this page at its own block (?block=<id>), and a block
  that sits in a flow opens back in the app (./?block=<id>).
-->
<script lang="ts">
  import { safeHref, sayNumber } from "../../../ui-contract/src/index.ts";
  import { themeCss, THEMES } from "../../../skins/chart-room/src/index.ts";
  import { loadPref } from "../prefs.ts";
  import { find, STATUS, STATUS_ORDER, type Checked, type Credits } from "./credits.ts";

  const theme = loadPref("theme") === "night-chart" ? "night-chart" : "chart-room";
  const root = document.documentElement;
  root.setAttribute("style", themeCss(theme));
  root.style.colorScheme = THEMES.find((t) => t.id === theme)?.mode ?? "light";
  root.dataset.theme = theme;

  let credits = $state.raw<Credits | null>(null);
  let failed = $state(false);
  fetch("./acknowledgements.json")
    .then((r) => (r.ok ? (r.json() as Promise<Credits>) : Promise.reject(new Error(String(r.status)))))
    .then((c) => (credits = c))
    .catch(() => (failed = true));

  let words = $state("");
  let status = $state<Checked | null>(null);
  let block = $state(new URLSearchParams(location.search).get("block"));
  const PAGE = 60;
  let shown = $state(PAGE);
  const found = $derived(credits ? find(credits, words, status, block) : []);
  $effect(() => {
    void [words, status, block];
    shown = PAGE;
  });
  const count = (s: Checked) => credits?.papers.filter((p) => p.status === s).length ?? 0;
  const about = $derived(block && credits ? credits.blocks[block] : undefined);
  const n = (x: number) => sayNumber(x, 3, { decimals: 0 });
  function everything() {
    block = null;
    history.replaceState(null, "", location.pathname);
  }
</script>

{#snippet linked(text: string)}{#each text.split(/(https?:\/\/[^\s"<>),]+)/) as bit, i (i)}{@const href = i % 2 ? safeHref(bit) : null}{#if href}<a {href} target="_blank" rel="noopener noreferrer">{bit}</a>{:else}{bit}{/if}{/each}{/snippet}

<main>
  <header>
    <p class="back"><a href="./">Star System Explorer</a></p>
    <h1>Acknowledgements</h1>
    <p class="lead">Star System Explorer 4 is made by FrunkQ (Alex). It stands on the work of the people below.</p>
    <nav aria-label="On this page"><a href="#papers">Papers and sources</a><a href="#data">Data and settings</a><a href="#code">Code and pictures</a><a href="#libraries">Libraries and fonts</a></nav>
  </header>

  {#if failed}
    <p role="alert">The list did not load. Reload the page to try again.</p>
  {:else if !credits}
    <p class="muted" role="status">Fetching the list…</p>
  {:else}
    <section id="papers" aria-labelledby="papers-title">
      <h2 id="papers-title">Papers and sources</h2>
      {#if block}
        <div class="block" data-ack-block={block}>
          {#if about}
            <p class="for">Behind the block <b>{about.name}</b></p>
            {#if about.shown}<p class="formula">{about.shown}</p>{/if}
            {#if !credits.papers.some((p) => p.blocks.includes(block!))}<p class="muted">This one is SSE4's own working, with no paper behind it.</p>{/if}
          {:else}
            <p class="for">{block} is not one of the blocks SSE4 ships. Whoever made it gives its sources in its own "why?".</p>
          {/if}
          <p class="doors">{#if about?.flow}<a href="./?block={encodeURIComponent(block)}" data-ack-open>Open it in the app</a>{/if}<button type="button" onclick={everything}>Show every source</button></p>
        </div>
      {:else}
        <p>{n(credits.papers.length)} papers, books and data sheets. {n(count("confirmed"))} have been checked against what we use them for so far, and the checking goes on. Until a paper is checked, treat our use of it as a claim, not a fact.</p>
      {/if}
      {#if !block || about}
        <div class="tools">
          <label class="find"><span>Find</span><input type="search" bind:value={words} placeholder="An author, a subject or a block" data-ack-find /></label>
          <div class="states" role="group" aria-label="Show">
            <button type="button" aria-pressed={status === null} onclick={() => (status = null)}>All</button>
            {#each STATUS_ORDER.filter((s) => count(s)) as s (s)}
              <button type="button" aria-pressed={status === s} data-ack-state={s} title={STATUS[s].means} onclick={() => (status = status === s ? null : s)}><i class="dot" data-s={s}></i>{STATUS[s].label}{#if !block}<span class="n">{n(count(s))}</span>{/if}</button>
            {/each}
          </div>
          {#if status}<p class="muted means">{STATUS[status].means}</p>{/if}
        </div>
        <p class="muted" aria-live="polite" data-ack-count>{found.length === 0 ? "Nothing here matches." : `${n(found.length)} ${found.length === 1 ? "source" : "sources"}`}</p>
        <ol class="papers">
          {#each found.slice(0, shown) as p (p.id)}
            {@const href = p.href ? safeHref(p.href) : null}
            <li data-ack-source={p.id}>
              <p class="cite">{#if href}<a {href} target="_blank" rel="noopener noreferrer">{p.text}</a>{:else}{p.text}{/if}</p>
              <p class="meta"><span class="state" title={STATUS[p.status].means}><i class="dot" data-s={p.status}></i>{STATUS[p.status].label}</span>
                {#if p.parts.length}<span>{p.parts.join(", ")}</span>{/if}</p>
              {#if p.blocks.length && !(block && p.blocks.length === 1)}
                <details open={p.blocks.length <= 3}>
                  <summary>{p.blocks.length === 1 ? "1 physics block" : `${p.blocks.length} physics blocks`}</summary>
                  <ul>{#each p.blocks as b (b)}{@const x = credits.blocks[b]!}<li><a href="?block={encodeURIComponent(b)}">{x.name}</a>{#if x.shown}<span class="formula small">{x.shown}</span>{/if}</li>{/each}</ul>
                </details>
              {/if}
            </li>
          {/each}
        </ol>
        {#if found.length > shown}<p><button type="button" data-ack-more onclick={() => (shown += PAGE * 4)}>Show more ({n(found.length - shown)} left)</button></p>{/if}
      {/if}
    </section>

    <section id="data" aria-labelledby="data-title">
      <h2 id="data-title">Data and settings</h2>
      {#each credits.packs as p (p.name)}
        <h3>{p.name}</h3>
        <ul>{#each p.credits as c, i (i)}{@const href = c.url ? safeHref(c.url) : null}<li>{@render linked(c.text)}{#if href}{" "}<a {href} target="_blank" rel="noopener noreferrer">{c.url}</a>{/if}</li>{/each}</ul>
        {#if p.notice}<p class="notice">{p.notice}</p>{/if}
      {/each}
    </section>

    <section id="code" aria-labelledby="code-title">
      <h2 id="code-title">Code and pictures</h2>
      <p class="muted">From the NOTICE file that travels with SSE4.</p>
      {#each credits.notice as c, i (i)}
        <div class="credit"><p>{@render linked(c.text)}</p>{#if c.licence}<details><summary>Its licence</summary><pre>{c.licence}</pre></details>{/if}</div>
      {/each}
    </section>

    <section id="libraries" aria-labelledby="libraries-title">
      <h2 id="libraries-title">Libraries and fonts</h2>
      <p class="muted">Where a library offers a choice of licence that includes Apache-2.0, SSE4 uses it under Apache-2.0, <a href="https://www.apache.org/licenses/LICENSE-2.0" target="_blank" rel="noopener noreferrer">the licence it carries itself</a>.</p>
      {#each [false, true] as kernel (kernel)}
        <h3>{kernel ? "In the physics kernel" : "On the page"}</h3>
        <ul class="libs">
          {#each credits.software.filter((s) => !!s.kernel === kernel) as s (s.name)}
            {@const href = s.url ? safeHref(s.url) : null}
            <li>{#if href}<a {href} target="_blank" rel="noopener noreferrer">{s.name}</a>{:else}{s.name}{/if} <span class="muted">{s.licence}</span>{#if s.text}<details><summary>Its licence</summary><pre>{s.text}</pre></details>{/if}</li>
          {/each}
        </ul>
      {/each}
    </section>
  {/if}
</main>

<style>
  :global(html, body) {
    margin: 0;
    background: var(--sse-ground);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    font-size: 15px;
    line-height: 1.5;
  }
  :global(*:focus-visible) {
    outline: 2px solid var(--sse-accent);
    outline-offset: 2px;
  }
  main {
    max-width: 820px;
    margin: 0 auto;
    padding: 24px 20px 80px;
  }
  .back {
    margin: 0 0 20px;
    font-size: 14px;
  }
  h1,
  h2 {
    font-family: var(--sse-font-display);
    font-weight: 600;
    line-height: 1.2;
  }
  h1 {
    margin: 0;
    font-size: 36px;
  }
  h2 {
    margin: 48px 0 8px;
    padding-top: 16px;
    border-top: var(--sse-line) solid var(--sse-ink);
    font-size: 24px;
  }
  h3 {
    margin: 20px 0 4px;
    font-size: 15px;
  }
  .lead {
    margin: 8px 0 16px;
    font-size: 17px;
  }
  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 20px;
  }
  a {
    color: var(--sse-accent-ink);
    text-underline-offset: 2px;
    overflow-wrap: anywhere;
  }
  .muted,
  .meta {
    color: var(--sse-ink-muted);
  }
  button {
    padding: 5px 10px;
    border: var(--sse-line) solid var(--sse-rule);
    background: var(--sse-ground-raised);
    color: inherit;
    font: inherit;
    font-size: 14px;
    cursor: pointer;
  }
  button:hover {
    border-color: var(--sse-ink);
  }
  button[aria-pressed="true"] {
    border-color: var(--sse-ink);
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .tools {
    margin: 16px 0 8px;
  }
  .find {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .find input {
    flex: 1;
    min-width: 0;
    padding: 8px 10px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: inherit;
    font: inherit;
    font-size: 16px;
  }
  .states {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }
  .states .n {
    margin-left: 6px;
    opacity: 0.7;
    font-variant-numeric: tabular-nums;
  }
  .means {
    margin: 8px 0 0;
    font-size: 14px;
  }
  /* A filled mark is checked, an open one is not, a half one was looked for, a barred one is at fault: shape, not colour. */
  .dot {
    display: inline-block;
    box-sizing: border-box;
    width: 9px;
    height: 9px;
    margin-right: 6px;
    border: 1.5px solid currentColor;
    border-radius: 50%;
  }
  .dot[data-s="confirmed"] {
    background: currentColor;
  }
  .dot[data-s="not found"] {
    background: linear-gradient(90deg, currentColor 50%, transparent 50%);
  }
  .dot[data-s="wrong citation"],
  .dot[data-s="says something else"] {
    border-radius: 0;
    transform: rotate(45deg);
  }
  .papers {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .papers > li {
    padding: 12px 0;
    border-top: var(--sse-line) solid var(--sse-rule);
  }
  .cite,
  .meta {
    margin: 0;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    margin-top: 3px;
    font-size: 13px;
  }
  .state {
    white-space: nowrap;
  }
  details {
    margin-top: 4px;
    font-size: 13px;
  }
  summary {
    color: var(--sse-ink-muted);
    cursor: pointer;
  }
  ul {
    margin: 4px 0 0;
    padding-left: 20px;
  }
  .formula {
    margin: 6px 0;
    font-family: var(--sse-font-mono);
    font-size: 14px;
    overflow-wrap: anywhere;
  }
  .formula.small {
    margin: 0 0 0 10px;
    color: var(--sse-ink-muted);
    font-size: 12px;
  }
  .block {
    margin: 12px 0;
    padding: 12px 16px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
  }
  .block p {
    margin: 0 0 8px;
  }
  .block .doors {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    margin: 0;
  }
  .notice,
  .credit {
    font-size: 14px;
  }
  .libs {
    padding: 0;
    list-style: none;
  }
  .libs li {
    padding: 3px 0;
  }
  pre {
    max-height: 320px;
    overflow: auto;
    padding: 10px;
    background: var(--sse-ground-raised);
    font-family: var(--sse-font-mono);
    font-size: 12px;
    white-space: pre-wrap;
  }
</style>
