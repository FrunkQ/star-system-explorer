<!--
  Which tag groups this world uses (TG16; Alex, 1 Jan 2027: "part of world config is unticking the tag categories you are
  not interested in... can be just turned off and never appear anywhere"). Unticked is out of sight only: the tags stay on
  things, and a flow that starts on one still runs.
-->
<script lang="ts">
  import { groupOff, packName, turnGroup, wholeRead, type PackDoc, type TagGroup, type TagsRead, type ViewSession } from "../../ui-contract/src/index.ts";

  let { read, session, disabled = false }: { read: TagsRead; session: ViewSession; disabled?: boolean } = $props();

  const all = $derived(wholeRead(read));
  const rows = $derived.by(() => {
    const of = new Map(all.tags.map((t) => [t.id, t.group ?? t.id.split(".")[0]!]));
    const n = new Map<string, number>();
    for (const t of Object.values(all.things)) for (const g of new Set(t.on.map((x) => of.get(x.tag)))) if (g) n.set(g, (n.get(g) ?? 0) + 1);
    return [...all.groups].sort((a, b) => a.label.localeCompare(b.label)).map((group) => ({ group, n: n.get(group.id) ?? 0, from: packName(session.stack().base as PackDoc[], group.pack) }));
  });
  let why = $state<string | null>(null);
  async function turn(g: TagGroup, el: HTMLInputElement) {
    why = await turnGroup(session, g, el.checked).catch((e: unknown) => String(e));
    if (why) el.checked = !groupOff(g);
  }
</script>

<ul data-tag-groups>
  {#each rows as { group, n, from } (group.id)}
    <li><label title={group.about}><input type="checkbox" checked={!groupOff(group)} {disabled} data-tag-group-on={group.id} onchange={(e) => void turn(group, e.currentTarget)} /> {group.label} <small>{from ?? "yours"}, on {n}</small></label></li>
  {:else}<li>No tag groups yet.</li>{/each}
</ul>
{#if why}<p class="wrong" role="alert">{why}</p>{/if}

<style>
  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 2px 16px;
    margin: 0 0 10px;
    padding: 0;
    list-style: none;
  }
  label {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 32px;
    cursor: pointer;
  }
  input {
    width: 18px;
    height: 18px;
    min-height: 0;
    margin: 0;
    accent-color: var(--sse-ink);
  }
  small {
    color: var(--sse-ink-muted);
  }
  .wrong {
    color: var(--sse-accent-ink);
  }
  @media (pointer: coarse) {
    label {
      min-height: 44px;
    }
  }
</style>
