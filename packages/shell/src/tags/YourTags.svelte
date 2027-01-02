<!--
  Your tags (TG10), in the Workshop: the campaign's own tags with their colour, name, group and how many things carry
  each; automatic tags of the GM's own; and what the packs bring. A tag joins the list the first time it is typed on a
  card. Renaming or colouring one here changes it everywhere, because things carry its id and never its words.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import ConditionRows from "../../../views/flow-editor/src/ConditionRows.svelte";
  import TagLook from "../../../chart-grammar/src/TagLook.svelte";
  import TagGroups from "../../../chart-grammar/src/TagGroups.svelte";
  import TagShow from "../../../chart-grammar/src/TagShow.svelte";
  import TagMark from "../../../chart-grammar/src/TagMark.svelte";
  import { offerBytes } from "../campaign-store.ts";
  import { CAMPAIGN_TAGS, deskTries, groupAsk, groupOf, keepRule, litChoices, newTagId, ownRules, packName, removeTag, ruleWords, sameLit, sameTag, tagColour, tagCounts, tagImage, tagLabel, tagsAsPack, wholeRead, type OwnRule, type SystemScene, type TagDecl, type TagGroup, type ViewContext } from "../../../ui-contract/src/index.ts";
  import type { Json } from "../../../ui-contract/src/index.ts";

  let { ctx, scene }: { ctx: ViewContext; scene: SystemScene } = $props();
  const ws = $derived(ctx.workspace);
  const read = $derived(ws.tags ?? null);
  const counts = $derived(read ? tagCounts(read) : new Map<string, number>());
  const mine = $derived(read ? read.tags.filter((t) => t.pack === CAMPAIGN_TAGS && !t.gone).sort((a, b) => a.label.localeCompare(b.label)) : []);
  /** Your tags under their groups, those in none last. */
  const byGroup = $derived.by(() => {
    const by = new Map<string, { group: TagGroup | undefined; tags: TagDecl[] }>();
    for (const t of read ? mine : []) {
      const group = groupOf(read!, t.id);
      const k = group?.id ?? "";
      by.set(k, { group, tags: [...(by.get(k)?.tags ?? []), t] });
    }
    return [...by.values()].sort((a, b) => Number(!a.group) - Number(!b.group) || (a.group?.label ?? "").localeCompare(b.group?.label ?? ""));
  });
  const rules = $derived((void ws.revision, read, ownRules(ctx.session.stack().added as never)));
  const packs = $derived.by(() => {
    if (!read) return [];
    const by = new Map<string, TagDecl[]>();
    for (const t of read.tags) if (t.pack !== CAMPAIGN_TAGS && t.pack !== "campaign.yours") by.set(t.pack, [...(by.get(t.pack) ?? []), t]);
    return [...by].map(([id, tags]) => ({ id, name: packName(ctx.session.stack().base, id) ?? id, tags: tags.sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.label.localeCompare(b.label)) }));
  });
  const choices = $derived(read ? litChoices(read) : []);
  const edits = $derived(!deskTries(ws.desk));
  const uid = $props.id();

  let busy = $state(false);
  let why = $state<string | null>(null);
  async function run(f: () => Promise<string | null>): Promise<boolean> {
    if (busy) return false;
    busy = true;
    why = await f().catch((e: unknown) => String(e));
    busy = false;
    return why === null;
  }
  const edit = (t: Parameters<NonNullable<typeof ctx.session.editTag>>[0]) =>
    run(async () => {
      const r = await ctx.session.editTag!(t);
      return r.ok ? null : r.message;
    });
  function rename(t: TagDecl, el: HTMLInputElement) {
    const label = el.value.trim();
    if (!label || label === t.label) return void (el.value = t.label);
    if (sameTag(read!, label, groupOf(read!, t.id)?.id)) return void ((why = `There is a tag called ${label} already`), (el.value = t.label));
    void edit({ id: t.id, label }).then((ok) => !ok && (el.value = t.label));
  }
  function regroup(t: TagDecl, el: HTMLInputElement) {
    const now = groupOf(read!, t.id)?.label ?? "";
    if (el.value.trim() === now) return;
    void edit({ id: t.id, ...(groupAsk(read!, el.value) ?? { group: "" }) }).then((ok) => !ok && (el.value = now));
  }
  let sure = $state<string | null>(null);
  function remove(id: string) {
    if (sure !== id) return void (sure = id);
    sure = null;
    void run(() => removeTag(ctx.session, ws, read!, id));
  }

  // --- an automatic tag of your own -------------------------------------------------------------------------------
  const KINDS = [["body", "worlds and stars"], ["construct", "ships and stations"], ["sys", "whole systems"]] as const;
  interface Form { id: string | null; label: string; group: string; colour: string; on: string; when: unknown; bad: string | null; n: number }
  let form = $state<Form | null>(null);
  let forms = 0;
  const seen = $derived([...new Set(scene.subjects.flatMap((s) => s.facts.map((f) => f.kernel?.field ?? f.field)))]);
  function start(r?: OwnRule) {
    why = null;
    form = r
      ? { id: r.id, label: r.label, group: r.group?.label ?? "", colour: r.colour ?? "", on: r.applies_to?.[0] ?? "body", when: r.when, bad: null, n: ++forms }
      : { id: null, label: "", group: "", colour: "", on: "body", when: undefined, bad: null, n: ++forms };
  }
  function save() {
    const f = form;
    const r = read;
    if (!f || !r) return;
    const label = f.label.trim();
    if (!label) return void (why = "Give the tag a name first");
    if (f.bad) return void (why = f.bad);
    if (!f.when) return void (why = "Say what it looks at: add a condition");
    const g = groupAsk(r, f.group);
    const group = !g ? undefined : (() => {
      const have = wholeRead(r).groups.find((x) => x.id === g.group);
      if (!have) return { id: g.group, label: g.group_label! };
      const { pack: _, ...x } = have;
      return x;
    })();
    const was = f.id ? rules.find((x) => x.id === f.id) : undefined;
    const tag = was?.tag ?? newTagId(r, label, g?.group);
    const rule: OwnRule = { id: was?.id ?? `yours.${tag}`, tag, label, when: untrack(() => $state.snapshot(f.when)) as Json, applies_to: [f.on], ...(f.colour ? { colour: f.colour } : {}), ...(group ? { group } : {}) };
    void run(() => keepRule(ctx.session, ws, rule.id, rule)).then((ok) => ok && (form = null));
  }

  function share() {
    const p = tagsAsPack(read!, rules, `Tags of ${scene.title}`);
    offerBytes(new TextEncoder().encode(JSON.stringify(p, null, 1)), `${p.id}-${p.version}.json`, "application/json");
  }
</script>

<div class="page" data-your-tags>
  <h2>Your tags</h2>
  <p class="quiet">A tag is a label you put on a world, a ship or a station from its card. It joins this list the first time you type it. Things you make can look at tags, such as a flow of your own; the physics that ships never does.</p>
  {#if !read}<p>Reading the tags…</p>{:else}
    {#if !edits}<p>Changes are made on Edit or Play. {#if ctx.toEdit}{" "}<button type="button" class="link" onclick={() => ctx.toEdit!()}>Go to Edit ›</button>{/if}</p>{/if}
    {#if why}<p class="wrong" role="alert" data-tags-why>{why}</p>{/if}
    {#if choices.length && ctx.lightTags}
      <h3>See a group on the map</h3>
      <div class="row">
        {#each choices as c (c.group)}
          {@const on = sameLit(ws.litTags, { group: c.group })}
          <button type="button" aria-pressed={on} data-light-group={c.group} onclick={() => ctx.lightTags!(on ? null : { group: c.group })}>{c.label} <span class="n">{c.count}</span></button>
        {/each}
      </div>
      {#if ws.litTags}<p class="quiet">Lit until you turn it off. Go to a system or the map of systems to see it.</p>{/if}
    {/if}

    <h3>Groups in this world</h3>
    <p class="quiet">Untick one and it appears nowhere, here or on players' screens. Its tags stay where they are, and a flow that starts on one still runs.</p>
    <TagGroups {read} session={ctx.session} disabled={!edits} />

    <h3>Put on by hand</h3>
    {#if mine.length}
      <p class="quiet">A group's colour and image are what every tag in it wears, until you give a tag its own. Turn off its names, colours or images for a cleaner map and cleaner players' cards.</p>
      {#each byGroup as b (b.group?.id ?? "")}
        <section class="group" data-tag-group-block={b.group?.id ?? ""}>
          {#if b.group}<div class="row head"><b>{b.group.label}</b><TagLook {read} of={{ group: b.group.id }} session={ctx.session} disabled={!edits} /><TagShow group={b.group} session={ctx.session} disabled={!edits} /></div>{:else if byGroup.length > 1}<div class="row head"><b>In no group</b></div>{/if}
          <ul class="mine" class:in={b.group}>
            {#each b.tags as t (t.id)}
              {@const n = counts.get(t.id) ?? 0}
              <li class="row" data-my-tag={t.id}>
                <input type="text" value={t.label} maxlength="64" disabled={!edits} aria-label="Name of {t.label}" data-tag-name onchange={(e) => rename(t, e.currentTarget)} />
                <TagLook {read} of={{ tag: t.id }} session={ctx.session} disabled={!edits} />
                <label class="quiet">Group <input type="text" value={b.group?.label ?? ""} maxlength="64" disabled={!edits} placeholder="none" list="{uid}-groups" aria-label="Group of {t.label}" data-tag-group onchange={(e) => regroup(t, e.currentTarget)} /></label>
                <span>{#if n && ctx.find}<button type="button" class="link" onclick={() => ctx.find!(`#${t.label}`)} title="Find them">On {n}</button>{:else}<span class="quiet">On {n}</span>{/if}</span>
                {#if edits}<button type="button" disabled={busy} data-tag-remove onclick={() => remove(t.id)} onblur={() => sure === t.id && (sure = null)}>{sure === t.id ? (n ? `Take it off ${n}?` : "Sure?") : "Remove"}</button>{/if}
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    {:else}<p class="quiet">None{read.whole ? " to show" : " yet"}. Open a world's card on Edit and press Add a tag.</p>{/if}
    <datalist id="{uid}-groups">{#each read.groups as g (g.id)}<option value={g.label}></option>{/each}</datalist>

    <h3>Automatic, by your own rule</h3>
    {#if rules.length}
      <ul class="rules">
        {#each rules as r (r.id)}
          <li data-own-rule={r.tag}>
            <span class="chip auto" style:--c={tagColour(read, r.tag)}><TagMark colour={tagColour(read, r.tag)} picture={tagImage(read, r.tag)} />{r.label} <span class="n">{counts.get(r.tag) ?? 0}</span></span>
            <span>{KINDS.find(([k]) => k === r.applies_to?.[0])?.[1] ?? "anything"} where {ruleWords(r.when)}</span>
            {#if edits}<span class="row"><button type="button" disabled={busy} data-rule-edit onclick={() => start(r)}>Change</button><button type="button" disabled={busy} data-rule-remove onclick={() => void run(() => keepRule(ctx.session, ws, r.id, null))}>Remove</button></span>{/if}
          </li>
        {/each}
      </ul>
    {:else if !form}<p class="quiet">A tag that puts itself on every world that fits, such as "Cold" on all below 150 K. You can still put it on or hold it off by hand.</p>{/if}
    {#if edits && !form}<p><button type="button" data-rule-new onclick={() => start()}>New automatic tag</button></p>{/if}
    {#if form}
      {#key form.n}
        <form class="rule" data-rule-form onsubmit={(e) => (e.preventDefault(), save())}>
          <div class="row">
            <label>Tag <input type="text" bind:value={form.label} maxlength="64" data-rule-label /></label>
            <label>Group <input type="text" bind:value={form.group} maxlength="64" placeholder="none" list="{uid}-groups" data-rule-group /></label>
            <label>Colour <input type="color" value={form.colour || "#5b6b7a"} onchange={(e) => (form!.colour = e.currentTarget.value)} data-rule-colour /></label>
          </div>
          <label>Put it on <select bind:value={form.on} data-rule-on>{#each KINDS as [k, w] (k)}<option value={k}>{w}</option>{/each}</select></label>
          <ConditionRows when={form.when} {seen} id="own-tag-{form.n}" onwhen={(w, bad) => ((form!.when = w), (form!.bad = bad))} />
          <div class="row"><button type="submit" disabled={busy} data-rule-save>Save</button><button type="button" onclick={() => ((form = null), (why = null))}>Cancel</button></div>
        </form>
      {/key}
    {/if}

    {#if mine.length || rules.length}<p><button type="button" data-tags-share onclick={share}>Save my tags as a pack file</button> <span class="quiet">To use in another campaign, or to give away: add it under Packs.</span></p>{/if}

    {#each packs as p (p.id)}
      <h3>From {p.name}</h3>
      {#if edits}
        {#each read.groups.filter((g) => p.tags.some((t) => groupOf(read, t.id)?.id === g.id)) as g (g.id)}<div class="row"><span class="quiet">{g.label}</span><TagLook {read} of={{ group: g.id }} session={ctx.session} /><TagShow group={g} session={ctx.session} /></div>{/each}
      {/if}
      <div class="row" data-pack-tags={p.id}>
        {#each p.tags as t (t.id)}<span class="chip" class:auto={t.source === "derived"} style:--c={tagColour(read, t.id)} title={t.about}><TagMark colour={tagColour(read, t.id)} picture={tagImage(read, t.id)} />{tagLabel(read, t.id)} <span class="n">{counts.get(t.id) ?? 0}</span></span>{/each}
      </div>
    {/each}
  {/if}
</div>

<style>
  .page {
    box-sizing: border-box;
    height: 100%;
    overflow: auto;
    padding: 20px 24px 40px;
    color: var(--sse-ink);
    font-size: 14px;
    line-height: 1.5;
  }
  .page > :global(*) {
    max-width: 760px;
  }
  h2 {
    margin: 0 0 6px;
    font-family: var(--sse-font-display);
    font-size: 24px;
    font-weight: 400;
  }
  h3 {
    margin: 22px 0 8px;
    font-size: 11px;
    font-weight: 400;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  p {
    margin: 0 0 10px;
  }
  .quiet,
  .n {
    color: var(--sse-ink-muted);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
  }
  .group {
    margin-bottom: 14px;
  }
  .head {
    align-items: flex-start;
    margin-bottom: 4px;
  }
  .head b {
    line-height: 32px;
  }
  .mine {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .mine.in {
    padding-left: 14px;
    border-left: var(--sse-line) solid var(--sse-rule);
  }
  .mine [data-tag-name] {
    width: 13em;
  }
  .mine label input {
    width: 10em;
  }
  button,
  input,
  select {
    box-sizing: border-box;
    min-height: 34px;
    padding: 3px 10px;
    border: var(--sse-line) solid var(--sse-rule);
    background: transparent;
    font: inherit;
    font-size: 13px;
    color: var(--sse-ink);
  }
  input[type="color"] {
    width: 44px;
    padding: 3px;
  }
  button {
    cursor: pointer;
  }
  button:not(:disabled):hover {
    border-color: var(--sse-ink);
  }
  button[aria-pressed="true"] {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  button[aria-pressed="true"] .n {
    color: inherit;
  }
  .link {
    min-height: 0;
    padding: 0 4px;
    border: 0;
    color: var(--sse-accent-ink);
  }
  .link:hover {
    text-decoration: underline;
  }
  .rules {
    display: grid;
    gap: 8px;
    margin: 0 0 10px;
    padding: 0;
    list-style: none;
  }
  .rules li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
  }
  .rule {
    display: grid;
    justify-items: start;
    gap: 10px;
    margin-bottom: 14px;
    padding: 12px 14px;
    border: var(--sse-line) solid var(--sse-rule);
    background: var(--sse-ground-raised);
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 2px 10px;
    border: 1.5px solid color-mix(in srgb, var(--c) 80%, var(--sse-ink));
    border-radius: 999px;
    font-size: 13px;
  }
  .chip.auto {
    border-style: dashed;
  }
  .wrong {
    color: var(--sse-accent-ink);
  }
  @media (pointer: coarse) {
    button:not(.link),
    input,
    select {
      min-height: 44px;
    }
  }
</style>
