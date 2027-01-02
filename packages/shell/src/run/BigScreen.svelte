<!--
  The big screen from anywhere (CN1; Alex, 1 Jan 2027: most tables are "the GM using this to change what people see on the
  big screen behind him. So this screen needs to be accessible from anywhere quickly"). S, or the button in the top bar:
  a small panel over the view the GM is in, which stays where it is. Show this view, hide the screen, take the last thing
  back, and the open Playbook page's presets on keys 1 to 9. Roles and consoles are on the Switchboard, a press away.
-->
<script lang="ts">
  import { addCard, addPreset, emptyPlaybook, findPage, holdAll, isUp, presetsInView, releaseAll, resolve, send, wordsOnly, type Preset, type TablePort, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";
  import { opensFrom } from "../../../chart-grammar/src/index.ts";
  import { noteSent } from "./fired.svelte.ts";
  import { firePreset } from "./fire.ts";
  import { kept, openKept } from "./displays.svelte.ts";

  let { table, ws, session, open = $bindable(false), prepare, onswitchboard }: { table: TablePort; ws: Workspace; session: ViewSession; open?: boolean; prepare?: () => Promise<void>; onswitchboard: () => void } = $props();

  const st = $derived(table.state);
  const now = $derived(resolve(st.board, ""));
  const showing = $derived(!st.link ? "No screen open yet" : now.held ? "Hidden" : "off" in now.shown ? "Dark" : (now.shown.title ?? "The opening place"));
  const pb = $derived(ws.playbook ?? emptyPlaybook());
  const pref = (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  };
  // The page and folds the Switchboard has open, read as the panel opens.
  const page = $derived(open ? findPage(pb, pref("sse4.playbook.page"))?.page : undefined);
  const presets = $derived(page ? presetsInView(page, new Set(JSON.parse(pref("sse4.playbook.folded") ?? "[]") as string[])).filter((p) => !wordsOnly(p)).slice(0, 9) : []);
  let root = $state<HTMLElement | null>(null);
  let said = $state<string | null>(null);

  async function show() {
    await prepare?.();
    if (!st.link) return void (await openScreen());
    const h = table.live();
    noteSent(h, "everyone");
    table.act((b) => send(releaseAll(b), "everyone", h, "live"));
  }
  /** A screen for the table: the displays kept from last time, else a window to drag across. */
  async function openScreen() {
    const link = st.link ?? table.start();
    if (kept.length) said = await openKept((r) => table.links(r)[0]?.href, (id) => st.roles.find((r) => r.id === id)?.label);
    else window.open(link, "_blank", "noopener");
  }
  async function press(p: Preset) {
    said = await firePreset(table, ws, session, p, (d) => (d === "everyone" ? "the table" : "them"));
  }
  function keep() {
    if (!ws.markHere || !page) return;
    const b = ws.markHere();
    ws.bookmarks = addCard(ws.bookmarks ?? [], b);
    ws.playbook = addPreset(pb, page.sections[0]?.id ?? "", { title: b.name, to: "everyone", steps: [{ show: { bookmark: b.id } }] }).pb;
  }
  // Enter is "Show this view" from the moment it opens.
  const front = (b: HTMLElement) => {
    b.focus();
    requestAnimationFrame(() => b.focus());
  };
  const hide = () => table.act((b) => (b.all ? releaseAll(b) : holdAll(b, "plain")));
  function key(e: KeyboardEvent) {
    if (!open || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest("input, textarea, select")) return;
    const p = /^[1-9]$/.test(e.key) ? presets[Number(e.key) - 1] : undefined;
    if (p) void press(p);
    else if (e.key === "h" || e.key === "H") hide();
    else if (e.key === "Escape") open = false;
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  function away(e: PointerEvent) {
    if (open && root && !root.contains(e.target as Node)) open = false;
  }
</script>

<svelte:window onkeydowncapture={key} onpointerdowncapture={away} />

<div class="big" bind:this={root}>
  <button type="button" class="opener" aria-expanded={open} data-big-screen onclick={() => (open = !open)} title="Change what the big screen shows, from wherever you are (S)"
    ><svg viewBox="0 0 20 16" width="20" height="16" aria-hidden="true"><path d="M1.5 1.5h17v10h-17zM7 14.5h6M10 11.5v3" fill="none" stroke="currentColor" stroke-width="1.5" /></svg><span>Big screen</span></button
  >
  {#if open}
    <section class="panel" aria-label="Big screen" data-big-screen-panel use:opensFrom={() => root?.querySelector(".opener") ?? null}>
      <p class="now"><span class="sub">On the big screen</span> <b data-big-screen-shows>{showing}</b></p>
      <button type="button" class="pri" data-big-screen-show use:front onclick={show}>{st.link ? "Show this view" : "Show this on a screen"}</button>
      {#if st.link}
        <div class="two">
          <button type="button" data-big-screen-hide aria-pressed={!!st.board.all} onclick={hide} title="Every screen waits on a plain card (H)">{st.board.all ? "Bring it back" : "Hide it"}</button>
          <button type="button" data-big-screen-undo disabled={!st.can_undo} onclick={() => table.undo()} title="What it showed before">Go back one</button>
        </div>
      {/if}
      {#if presets.length}
        <ol>
          {#each presets as p, i (p.id)}
            {@const up = isUp(st.board, p)}
            <li><button type="button" class:up aria-pressed={up} data-big-screen-preset={p.id} onclick={() => press(p)}><span class="num">{i + 1}</span>{p.title}</button></li>
          {/each}
        </ol>
      {/if}
      {#if said}<p class="sub" role="status">{said}</p>{/if}
      <p class="foot">
        {#if ws.markHere && page && presets.length < 9}<button type="button" class="link" data-big-screen-keep onclick={keep} title="A button here for the view you are on">+ Keep this view</button>{/if}
        {#if st.link && !st.players}<button type="button" class="link" data-big-screen-open onclick={openScreen}>Open a screen</button>{/if}
        <button type="button" class="link" data-big-screen-all onclick={() => ((open = false), onswitchboard())}>Players and consoles</button>
      </p>
    </section>
  {/if}
</div>

<style>
  .big {
    position: relative;
    flex: none;
  }
  button {
    font: inherit;
    font-size: 13px;
    color: var(--sse-ink);
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    cursor: pointer;
    min-height: 32px;
    padding: 0 12px;
    white-space: nowrap;
  }
  .opener svg {
    display: none;
    vertical-align: middle;
  }
  /* In a narrower bar it is a picture of a screen, its words kept for those who hear them. */
  @media (max-width: 1299px) {
    .opener {
      padding: 0 6px;
    }
    .opener svg {
      display: inline-block;
    }
    .opener span {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  }
  .opener[aria-expanded="true"],
  button[aria-pressed="true"] {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .panel {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    z-index: 60;
    box-sizing: border-box;
    width: min(300px, calc(100vw - 24px));
    max-height: calc(100dvh - 80px);
    overflow: auto;
    padding: 12px;
    display: grid;
    gap: 8px;
    background: var(--sse-ground);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    box-shadow: var(--sse-card-shadow);
  }
  .panel button {
    min-height: 40px;
  }
  p {
    margin: 0;
  }
  .now b {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sub {
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  .pri {
    background: var(--sse-accent);
    border-color: var(--sse-accent);
    color: var(--sse-on-ink);
    font-size: 15px;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  li button {
    width: 100%;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    border-color: var(--sse-rule);
  }
  .num {
    display: inline-block;
    width: 1.4em;
    opacity: 0.6;
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    gap: 0 14px;
  }
  .panel .link {
    min-height: 32px;
    border: 0;
    padding: 0;
    background: transparent;
    color: var(--sse-ink-muted);
    text-decoration: underline;
  }
  /* On a phone the button can sit at the left of the bar: the panel takes the width instead of hanging from it. */
  @media (max-width: 640px) {
    .panel {
      position: fixed;
      top: 56px;
      left: 12px;
      right: 12px;
      width: auto;
    }
  }
</style>
