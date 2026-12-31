<!--
  Tags lit on the map (TG10; Alex, 30 Dec 2026: highlight a tag category, such as ownership, and see it on the map in
  each tag's colour, as SSE3 did). It marks whatever is drawn for each thing (a world, a ship, a station, a whole system
  on the map of systems) wherever a view says which thing it is, and shows the key. Presentation only: nothing here is
  sent or kept, and players' screens never have it.
-->
<script lang="ts">
  import { litMarks, litSystems, type LitTags, type TagsRead } from "../../../ui-contract/src/index.ts";

  let { tags, lit, systems, onoff }: { tags: TagsRead; lit: LitTags; systems: readonly string[]; onoff: () => void } = $props();

  const m = $derived(litMarks(tags, lit));
  const css = $derived.by(() => {
    const q = (a: string) => `"${CSS.escape(a)}"`;
    // A drawn mark is outlined in the colour and glows; a pin in 3D, which draws nothing itself, is ringed. Two tags of one group: a ring each.
    const glow = (c: readonly string[]) => `filter: ${c.slice(0, 3).map((x, i) => `${`drop-shadow(0 0 1.5px ${x}) `.repeat(3)}drop-shadow(0 0 3px ${x})`).join(" ")};`;
    const ring = (c: readonly string[]) => `border-radius: 50%; box-shadow: ${c.slice(0, 3).map((x, i) => `0 0 0 ${3 * (i + 1)}px ${x}`).join(", ")};`;
    const out: string[] = [];
    for (const [a, c] of m.marks) {
      const k = q(a);
      out.push(`svg [data-address=${k}], svg [data-ship=${k}], svg [data-chart-form=${k}] { ${glow(c)} }`);
      out.push(`.pin[data-address=${k}] .dot, .ship-pin[data-ship=${k}], .form-pin[data-form=${k}] { ${ring(c)} }`);
    }
    const lits = litSystems(m, systems);
    for (const [s, c] of lits) out.push(`svg [data-system=${q(s)}] > :not(text, .stalk) { ${glow(c)} }`);
    return out.join("\n");
  });
  // Set as text, never as markup: some of it comes from packs.
  $effect(() => {
    const el = document.createElement("style");
    el.dataset.litTags = "";
    el.textContent = css;
    document.head.append(el);
    return () => el.remove();
  });
</script>

<aside class="key" aria-label="Tags lit on the map" data-lit-key>
  <p><b>{m.title}</b><button type="button" onclick={onoff} aria-label="Turn off {m.title}" title="Turn it off" data-lit-off>×</button></p>
  <ul>
    {#each m.key as k (k.tag)}<li data-lit-tag-key={k.tag}><i style:background={k.colour} aria-hidden="true"></i>{k.label}<span>{k.count}</span></li>
    {:else}<li>Nothing carries it now.</li>{/each}
  </ul>
</aside>

<style>
  .key {
    position: absolute;
    z-index: 5;
    /* Clear of the tool rail and of "About this picture" below it. */
    left: 72px;
    bottom: calc(var(--sse-ruler-h, 0px) + 132px);
    max-width: 220px;
    max-height: 40%;
    overflow: auto;
    padding: 6px 12px 8px;
    border: var(--sse-line) solid var(--sse-rule);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font-size: 13px;
  }
  @media (max-width: 720px) {
    .key {
      position: fixed;
      left: 8px;
      bottom: calc(var(--sse-ruler-h, 0px) + 8px);
      max-height: 25%;
    }
  }
  p {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin: 0;
  }
  button {
    min-width: 32px;
    min-height: 32px;
    margin-right: -10px;
    border: 0;
    background: none;
    color: var(--sse-ink-muted);
    font: inherit;
    font-size: 16px;
    cursor: pointer;
  }
  button:hover {
    color: var(--sse-ink);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 2px 0;
  }
  i {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  span {
    margin-left: auto;
    padding-left: 10px;
    color: var(--sse-ink-muted);
  }
</style>
