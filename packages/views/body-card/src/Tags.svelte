<!--
  Tags on the card (TG10): the labels a thing carries, what put each one there and who knows it. A solid outline is one
  the GM put on, a dashed one is a pack's, worked out from the thing's own facts. Pressing one says why and changes it;
  tags are put on and taken off on the Edit and Play desks, where a change is kept.
-->
<script lang="ts">
  import { dateWords, defaultCalendarAt, fromPackCalendar } from "../../../chart-grammar/src/index.ts";
  import { deskTries, groupOf, packName, knownWords, litMarks, offers, plainTag, sameLit, setTag, setTagKnown, tagColour, tagCounts, tagLabel, typeTag, tagRoles, tagImage, tagWhyWords, tellRole, declOf, type TagKnown, type TagOn, type TagRole, type ViewContext, ageYears, PRESENT_S } from "../../../ui-contract/src/index.ts";

  import TagLook from "../../../chart-grammar/src/TagLook.svelte";
  import TagMark from "../../../chart-grammar/src/TagMark.svelte";

  let { ctx, address, label, cls = "" }: { ctx: ViewContext; address: string; label: string; cls?: string } = $props();

  const uid = $props.id();
  const ws = $derived(ctx.workspace);
  const read = $derived(ws.tags ?? null);
  const here = $derived(read?.things[address]);
  const on = $derived(here?.on ?? []);
  const held = $derived(here?.held ?? []);
  // Where a change is kept: Explore tries things out (three desks TM4), so it shows them and leaves them be.
  const edits = $derived(!deskTries(ws.desk) && ctx.session.seat.authority === "gm");
  let open = $state<string | null>(null);
  const front = $derived(on.find((t) => t.tag === open) ?? null);
  // The roles at the table and which of them see the open tag, read again after every change to it.
  let roles = $state.raw<TagRole[]>([]);
  $effect(() => {
    const t = front;
    void ws.shared;
    if (!t || !edits) return void (roles = []);
    let live = true;
    void tagRoles(ctx.session, ws, address, t).then((r) => live && (roles = r));
    return () => (live = false);
  });
  const some = (t: TagOn) => Object.values(t.told ?? {}).includes(true);
  let adding = $state(false);
  let typed = $state("");
  let group = $state("");
  let busy = $state(false);
  let why = $state<string | null>(null);
  let box = $state<HTMLInputElement | null>(null);
  const list = $derived(read && adding ? offers(read, address, typed) : []);
  const fresh = $derived(!!typed.trim() && !!read && !read.tags.some((t) => t.label.toLowerCase() === typed.trim().replace(/^#+/, "").trim().toLowerCase()));

  async function run(f: () => Promise<string | null>): Promise<boolean> {
    if (busy) return false;
    busy = true;
    why = await f().catch((e: unknown) => String(e));
    busy = false;
    return why === null;
  }
  async function put(words: string, id?: string) {
    if (!read) return;
    const r = read;
    if (await run(() => (id ? setTag(ctx.session, ws, r, address, id, true) : typeTag(ctx.session, ws, r, address, words, group)))) {
      typed = "";
      box?.focus();
    }
  }
  // The row is one stop on the way down the card, however many tags it holds: the arrows go along it.
  let stop = $state(0);
  const last = $derived(on.length - (edits ? 0 : 1));
  function along(e: KeyboardEvent) {
    const all = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("button")];
    const i = all.indexOf(e.target as HTMLElement);
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : -1;
    if (i < 0 || !all[to]) return;
    e.preventDefault();
    stop = to;
    all[to]!.focus();
  }
  const off = (t: TagOn) => run(() => setTag(ctx.session, ws, read!, address, t.tag, t.by === "gm" ? null : false)).then((ok) => ok && (open = null));
  const know = (t: TagOn, k: TagKnown) => run(() => setTagKnown(ctx.session, ws, read!, address, t, k));
  const knownAs = (t: TagOn): TagKnown => (!t.set_tier ? "pack" : t.tier === read!.tiers[0] ? "all" : "gm");
  const flowName = (id: string) => id.replace(/^(?:sse\.base|local)\./, "").replace(/[-_]/g, " ");
  const calendar = $derived(ws.pack_calendar ? fromPackCalendar(ws.pack_calendar, ws.birth_s ?? null) : ws.time ? defaultCalendarAt(ws.time.epoch_s, ws.birth_s ?? null) : null);
  /** Everything else that carries the open tag, those of this system first. */
  const sysOf = (a: string) => a.split("/").slice(0, 2).join("/");
  const MOST = 12;
  const kin = $derived.by(() => {
    if (!read || !front) return [];
    const here = sysOf(address);
    const all = Object.entries(read.things).filter(([a, t]) => a !== address && t.on.some((x) => x.tag === front.tag));
    return all.map(([a, t]) => ({ a, name: t.name ?? plainTag(a.slice(a.lastIndexOf(":") + 1).replace(/^@/, "")), near: sysOf(a) === here })).sort((x, y) => Number(y.near) - Number(x.near) || x.name.localeCompare(y.name));
  });
  const go = (k: { a: string; near: boolean }) => (k.near || !ctx.goPlace ? ws.select(k.a) : ctx.goPlace({ scale: "system", system: sysOf(k.a) }));
  const pack = (t: TagOn) => {
    const d = declOf(read!, t.tag)?.pack;
    return d === "campaign.yours" ? "an automatic tag of yours" : packName(ctx.session.stack().base, d) ?? "a pack";
  };
</script>

{#if read && (on.length || held.length || edits)}
  <section class="tags" aria-label="Tags" data-tags={address}>
    <h3>Tags</h3>
    <div class="chips" role="toolbar" tabindex="-1" aria-label="Tags on {label}" onkeydown={along}>
      {#each on as t, i (t.tag)}
        <button type="button" class="chip" tabindex={i === Math.min(stop, last) ? 0 : -1} onfocus={() => (stop = i)} class:auto={t.by !== "gm"} aria-expanded={open === t.tag} aria-controls="{uid}-slip" style:--c={tagColour(read, t.tag)} data-tag={t.tag} data-by={t.by} onclick={() => ((open = open === t.tag ? null : t.tag), (why = null))}>
          <TagMark colour={tagColour(read, t.tag)} picture={tagImage(read, t.tag)} />{tagLabel(read, t.tag)}{#if knownWords(read, t) === "only you"}{" "}<span class="quiet">{some(t) ? "some players" : "only you"}</span>{/if}
        </button>
      {/each}
      {#if edits}<button type="button" class="chip add" tabindex={stop >= last ? 0 : -1} onfocus={() => (stop = on.length)} aria-label={adding ? "Done adding tags" : "Add a tag"} aria-expanded={adding} data-tag-add onclick={() => ((adding = !adding), (why = null), adding && queueMicrotask(() => box?.focus()))}>{adding ? "Done" : on.length ? "+" : "+ Add a tag"}</button>{/if}
    </div>
    {#if front}
      {@const g = groupOf(read, front.tag)}
      {@const d = declOf(read, front.tag)}
      {@const n = tagCounts(read).get(front.tag) ?? 0}
      <div class="slip" id="{uid}-slip" data-tag-slip={front.tag}>
        {#if tagImage(read, front.tag)}<p class="flag"><TagMark colour="" picture={tagImage(read, front.tag)} size={56} /></p>{/if}
        <p><b>{tagLabel(read, front.tag)}</b>{#if g}{" "}<span class="quiet">{g.label}</span>{/if}</p>
        {#if d?.about}<p>{d.about}</p>{/if}
        {#if front.by === "rule"}
          <p class="quiet" data-tag-why>{pack(front) === "an automatic tag of yours" ? "An automatic tag of yours" : `From ${pack(front)}`}{d?.why ? `: ${d.why}` : ""}.{#if tagWhyWords(front.why, cls)}{" "}Here, {tagWhyWords(front.why, cls)}.{/if}</p>
        {:else if front.by === "flow"}
          <p class="quiet" data-tag-why>Found by the flow {flowName(front.flow!)}{front.at_s !== undefined && calendar ? `, for ${dateWords(ageYears(BigInt(Math.trunc(front.at_s)), ws.birth_s ?? PRESENT_S), calendar)}` : ""}.{#if tagWhyWords(front.why, cls, front.dim)}{" "}Here, {tagWhyWords(front.why, cls, front.dim)}.{/if}{#if edits}{" "}<button type="button" class="link" data-tag-flow={front.flow} onclick={() => ws.openFlow(front!.flow!, { thing: address, label })}>Open the flow</button>{/if}</p>
        {:else}<p class="quiet" data-tag-why>You put this on.</p>{/if}
        {#if edits}{#key front.tag}<TagLook {read} of={{ tag: front.tag }} session={ctx.session} disabled={busy} />{/key}{/if}
        {#if edits}
          <div class="row" role="group" aria-label="Who knows {label} is tagged {tagLabel(read, front.tag)}">
            <span class="quiet">Who knows</span>
            <button type="button" aria-pressed={!front.told && (knownAs(front) === "gm" || (knownAs(front) === "pack" && knownWords(read, front) === "only you"))} disabled={busy} data-tag-known="gm" onclick={() => know(front, "gm")}>Only you</button>
            <button type="button" aria-pressed={!front.told && knownWords(read, front) === "everyone"} disabled={busy} data-tag-known="all" onclick={() => know(front, "all")}>Everyone</button>
            {#if front.by !== "gm"}<button type="button" aria-pressed={!front.told && !front.set_tier} disabled={busy} data-tag-known="pack" onclick={() => know(front, "pack")}>As the pack says</button>{/if}
          </div>
          {#if roles.length}
            <div class="row" role="group" aria-label="Or by role">
              <span class="quiet">Or by role</span>
              {#each roles as r (r.audience)}<button type="button" aria-pressed={r.told ?? r.sees} disabled={busy} data-tag-role={r.audience} onclick={() => run(() => tellRole(ctx.session, ws, address, front, r))}>{r.label}</button>{/each}
            </div>
            {#each roles.filter((r) => r.told && !r.sees) as r (r.audience)}<p class="quiet">{r.label} will see it once they know of {label}.</p>{/each}
          {/if}
          {#if knownAs(front) === "pack" && !["only you", "everyone"].includes(knownWords(read, front))}<p class="quiet">Known to {knownWords(read, front)}.</p>{/if}
        {:else}<p class="quiet">Known to {knownWords(read, front)}.</p>{/if}
        {#if kin.length}
          <details data-tag-things>
            <summary>On {kin.length + 1} things</summary>
            <ul>{#each kin.slice(0, MOST) as k (k.a)}<li><button type="button" class="link" data-tag-thing={k.a} onclick={() => go(k)}>{k.name}</button>{#if !k.near}{" "}<span class="quiet">in another system</span>{/if}</li>{/each}</ul>
          </details>
        {/if}
        <div class="row">
          {#if edits}<button type="button" disabled={busy} data-tag-off onclick={() => off(front)}>{front.by === "gm" ? "Take it off" : "Hold it off here"}</button>{/if}
          {#if ctx.find && n > 1}<button type="button" data-tag-find onclick={() => ctx.find!(`#${tagLabel(read!, front.tag)}`)}>Find others ({n - 1})</button>{/if}
          {#if ctx.lightTags}
            <button type="button" aria-pressed={sameLit(ws.litTags, { tag: front.tag })} data-tag-light onclick={() => ctx.lightTags!(sameLit(ws.litTags, { tag: front.tag }) ? null : { tag: front.tag })}>Light it up</button>
            {#if g && litMarks(read, { group: g.id }).key.length > 1}<button type="button" aria-pressed={sameLit(ws.litTags, { group: g.id })} data-tag-light-group onclick={() => ctx.lightTags!(sameLit(ws.litTags, { group: g.id }) ? null : { group: g.id })}>Light up all {g.label}</button>{/if}
          {/if}
        </div>
      </div>
    {/if}
    {#if edits && held.length}
      <p class="held">{#each held as t (t)}<span>{tagLabel(read, t)} is held off here. <button type="button" class="link" disabled={busy} data-tag-back={t} onclick={() => run(() => setTag(ctx.session, ws, read!, address, t, null))}>Put it back</button></span>{/each}</p>
    {/if}
    {#if edits && adding}
      <form onsubmit={(e) => (e.preventDefault(), void put(typed))}>
        <div class="row">
          <input type="text" bind:this={box} bind:value={typed} maxlength="64" placeholder="Type a tag, or pick one" aria-label="Tag for {label}" autocomplete="off" spellcheck="false" data-tag-new />
          <button type="submit" disabled={busy || !typed.trim()} data-tag-put>Add</button>
        </div>
        {#if fresh}
          <label class="row"><span class="quiet">In group</span><input type="text" bind:value={group} maxlength="64" list="{uid}-groups" placeholder="none, or one like Owner" autocomplete="off" data-tag-group /></label>
          <datalist id="{uid}-groups">{#each read.groups as g (g.id)}<option value={g.label}></option>{/each}</datalist>
        {/if}
      </form>
      {#if list.length}
        <div class="chips" aria-label="Tags you can put on">{#each list as t (t.id)}<button type="button" class="chip offer" style:--c={t.colour} disabled={busy} data-tag-offer={t.id} title={t.group} onclick={() => put(t.label, t.id)}><TagMark colour={t.colour} picture={tagImage(read, t.id)} />{t.label}</button>{/each}</div>
      {/if}
      <p class="quiet">A new tag starts as known to only you.</p>
    {/if}
    {#if !edits && open && ctx.toEdit && ctx.session.seat.authority === "gm"}<p><button type="button" class="link" onclick={() => ctx.toEdit!()}>Change its tags on Edit ›</button></p>{/if}
    {#if why}<p class="wrong" role="alert">{why}</p>{/if}
  </section>
{/if}

<style>
  .tags {
    display: grid;
    gap: 8px;
    padding: 8px 18px 12px;
    border-bottom: var(--sse-line) solid var(--sse-rule);
    font-size: 13px;
    line-height: 1.45;
  }
  h3 {
    margin: 0;
    font-size: 11px;
    font-weight: 400;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  p {
    margin: 0;
  }
  .chips,
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  button,
  input {
    box-sizing: border-box;
    min-height: 32px;
    padding: 3px 10px;
    border: var(--sse-line) solid var(--sse-rule);
    background: transparent;
    font: inherit;
    color: var(--sse-ink);
  }
  button {
    cursor: pointer;
  }
  button:disabled {
    cursor: default;
    opacity: 0.6;
  }
  button:not(:disabled):hover,
  button[aria-pressed="true"],
  .chip[aria-expanded="true"] {
    border-color: var(--sse-ink);
  }
  .row button[aria-pressed="true"] {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    /* A little ink in it, so a white tag has an edge on paper. */
    border: 1.5px solid color-mix(in srgb, var(--c, var(--sse-rule)) 80%, var(--sse-ink));
    border-radius: 999px;
  }
  .chip.auto {
    border-style: dashed;
  }
  .chip.add {
    border: 1px solid var(--sse-rule);
  }
  .flag {
    line-height: 0;
  }
  details ul {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
  }
  summary {
    cursor: pointer;
    color: var(--sse-ink-muted);
  }
  .slip {
    display: grid;
    gap: 6px;
    padding: 10px 12px;
    background: var(--sse-ground);
  }
  .held,
  form {
    display: grid;
    gap: 6px;
  }
  input {
    flex: 1 1 9em;
    min-width: 0;
    background: var(--sse-ground-raised);
  }
  .quiet {
    color: var(--sse-ink-muted);
  }
  .link {
    min-height: 0;
    padding: 0;
    border: 0;
    color: var(--sse-accent-ink);
  }
  .link:hover {
    text-decoration: underline;
  }
  .wrong {
    color: var(--sse-accent-ink);
  }
  @media (pointer: coarse) {
    button:not(.link),
    input {
      min-height: 44px;
    }
  }
</style>
