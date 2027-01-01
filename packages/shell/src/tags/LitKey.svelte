<!--
  Tags, or a resource (RF1), lit on the map (TG10; Alex, 30 Dec 2026: highlight a tag category, such as ownership, and see it on the map in
  each tag's colour, as SSE3 did). It marks whatever is drawn for each thing (a world, a ship, a station, a whole system
  on the map of systems) wherever a view says which thing it is, and shows the key. Presentation only: nothing here is
  sent or kept, and players' screens never have it.
-->
<script lang="ts">
  import { badgesOfSystems, groupOf, litMarks, litSystems, type LitBadge, type LitMarks, type LitTags, type TagsRead, type ViewSession } from "../../../ui-contract/src/index.ts";

  import TagMark from "../../../chart-grammar/src/TagMark.svelte";
  import TagShow from "../../../chart-grammar/src/TagShow.svelte";

  let { marks, tags, lit, session, edits = false, systems, onoff }: { /** What is lit, when it is no tag (resources, refuelling); else it is read from `tags` and `lit`. */ marks?: LitMarks; tags?: TagsRead; lit?: LitTags; session?: ViewSession; edits?: boolean; systems: readonly string[]; onoff: () => void } = $props();

  const m = $derived(marks ?? litMarks(tags!, lit!));
  /** The category lit, or the one the lit tag is in: it says what shows. */
  const group = $derived(!tags || !lit ? undefined : "group" in lit ? tags.groups.find((g) => g.id === lit.group) : groupOf(tags, lit.tag));
  const brightness = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const css = $derived.by(() => {
    const q = (a: string) => `"${CSS.escape(a)}"`;
    // A drawn mark is outlined in the colour and glows; a pin in 3D, which draws nothing itself, is ringed. Two tags of one group: a ring each.
    // A very pale or very dark colour has a line of ink round it, so white shows on paper and black at night.
    const faint = (c: readonly string[]) => c.slice(0, 3).some((x) => brightness(x) > 0.72 || brightness(x) < 0.06);
    const glow = (c: readonly string[]) => `filter: ${c.slice(0, 3).map((x, i) => `${`drop-shadow(0 0 1.5px ${x}) `.repeat(3)}drop-shadow(0 0 3px ${x})`).join(" ")}${faint(c) ? " drop-shadow(0 0 0.8px var(--sse-ink)) drop-shadow(0 0 0.8px var(--sse-ink))" : ""};`;
    const ring = (c: readonly string[]) => `border-radius: 50%; box-shadow: ${c.slice(0, 3).map((x, i) => `0 0 0 ${3 * (i + 1)}px ${x}`).join(", ")}${faint(c) ? `, 0 0 0 ${3 * Math.min(c.length, 3) + 1}px var(--sse-ink)` : ""};`;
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
  // Beside each mark, its tag's picture and name, less what the category mutes (TG16). They sit over the map and follow the marks, because a
  // mark is drawn by whichever view is in front: SVG on a chart, a pin over a 3D picture.
  const MOST = 200;
  /** A mark's box may be the wide circle that takes its press: a flag stands no further above its middle than this, in pixels. */
  const CLEAR = 12;
  const flags = $derived.by(() => {
    const out: { key: string; where: string; badges: LitBadge[] }[] = [];
    for (const [a, b] of m.badges) {
      const k = `"${CSS.escape(a)}"`;
      out.push({ key: a, where: `svg [data-address=${k}], svg [data-ship=${k}], .pin[data-address=${k}] .dot, .ship-pin[data-ship=${k}]`, badges: b.slice(0, 2) });
    }
    for (const [s, b] of badgesOfSystems(m, systems)) out.push({ key: `in:${s}`, where: `svg [data-system="${CSS.escape(s)}"] > :not(text, .stalk)`, badges: b.slice(0, 3) });
    return out.slice(0, MOST);
  });
  let layer = $state<HTMLElement | undefined>();
  $effect(() => {
    const over = layer;
    if (!over || !flags.length) return;
    const wanted = flags;
    let marks: (Element | null)[] = [];
    let looked = -Infinity;
    let frame = 0;
    const place = (now: number) => {
      frame = requestAnimationFrame(place);
      // Views come and go under it, so the marks are looked for again now and then; where they are, every frame.
      if (now - looked > 400) {
        looked = now;
        marks = wanted.map((f) => [...document.querySelectorAll(f.where)].find((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) ?? null);
      }
      const at = over.getBoundingClientRect();
      const boxes = marks.map((e) => {
        // A group's box takes in its name too: the mark itself is the first thing drawn in it.
        const r = (e instanceof SVGGElement ? (e.querySelector(":scope > circle, :scope > use, :scope > path, :scope > g") ?? e) : e)?.getBoundingClientRect();
        return r && (r.width || r.height) ? r : null;
      });
      [...over.children].forEach((el, i) => {
        const r = boxes[i];
        (el as HTMLElement).style.display = r ? "" : "none";
        if (r) (el as HTMLElement).style.transform = `translate(${(r.left + r.width / 2 - at.left)}px, ${(r.top + r.height / 2 - Math.min(r.height / 2, CLEAR) - 3 - at.top)}px) translate(-50%, -100%)`;
      });
    };
    frame = requestAnimationFrame(place);
    return () => cancelAnimationFrame(frame);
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

{#if flags.length}
  <div class="flags" bind:this={layer} aria-hidden="true" data-lit-flags>
    {#each flags as f (f.key)}<span style:display="none" data-lit-flag={f.key}>{#each f.badges as b (b.tag)}<b class:named={b.name}>{b.name ?? ""}{#if b.picture}<TagMark colour="" picture={b.picture} size={14} />{/if}</b>{/each}</span>{/each}
  </div>
{/if}
<aside class="key" aria-label="{m.title} lit on the map" data-lit-key>
  <p><b>{m.title}</b><button type="button" onclick={onoff} aria-label="Turn off {m.title}" title="Turn it off" data-lit-off>×</button></p>
  <ul>
    {#each m.key as k (k.tag)}<li data-lit-tag-key={k.tag}>{#if k.picture}<i style:background={k.colour} aria-hidden="true"></i>{/if}<TagMark colour={k.colour} picture={k.picture} />{k.label}<span class="n">{k.count}</span></li>
    {:else}<li>Nothing carries it now.</li>{/each}
  </ul>
  {#if group && session}<TagShow {group} {session} disabled={!edits} />{/if}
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
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--sse-ink) 35%, transparent);
  }
  .flags {
    position: absolute;
    z-index: 4;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .flags span {
    position: absolute;
    left: 0;
    top: 0;
    display: flex;
    gap: 2px 6px;
    color: var(--sse-ink);
  }
  .flags b {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    gap: 2px;
    font-size: 11px;
    font-weight: 400;
    line-height: 14px;
    white-space: nowrap;
    /* Readable over rings and pictures. */
    text-shadow: 0 0 2px var(--sse-ground), 0 0 3px var(--sse-ground), 0 0 4px var(--sse-ground);
  }
  /* A name stands where it would over a flag, flag or none: clear of the world's own name, which is beside its mark. */
  .flags .named {
    justify-content: flex-start;
    min-height: 32px;
  }
  .n {
    margin-left: auto;
    padding-left: 10px;
    color: var(--sse-ink-muted);
  }
</style>
