<!--
  The giant lab (SSE3 parity audit P4, row A7): rows that sweep one dial at a time (temperature, methane, depth,
  chemistry, age) across giants made from nothing but a gas mix and that dial, each drawn by the kernel's weather and
  the True door every giant uses. A test rig as much as a gallery: if a row looks wrong, the physics is wrong. Press a
  giant to see what formed and why; Copy air keeps its mix to paste onto any world's Air.
-->
<script lang="ts">
  import { formulaOf, keepAirClip, LAB_ROWS, say, sayNumber, type ViewSession } from "../../../ui-contract/src/index.ts";
  import { lab, openLab, LAB_PX, type LabCell } from "./lab.svelte.ts";

  let { session }: { session: ViewSession } = $props();

  $effect(() => openLab(session));

  let open = $state<string | null>(null);
  let said = $state("");
  const cellsOf = (row: string) => lab.cells.filter((c) => c.row === row);
  const opened = $derived(lab.cells.find((c) => c.key === open) ?? null);
  const drawn = $derived(Object.values(lab.pictures).filter((p) => p.state !== "drawing").length);

  const k = (t: number) => say(t, "temperature").text;
  const bar = (p_bar: number) => say(p_bar * 1e5, "pressure").text;
  function decksWords(c: LabCell): string {
    const d = c.giant?.decks ?? [];
    if (!d.length) return "No cloud deck: nothing in its air condenses.";
    const table = d.some((x) => !x.from_mix) ? " These are the weather's fallback table by temperature, not condensed from this air: nothing in it condenses by itself." : "";
    return `Decks, deepest first: ${d.map((x) => `${x.condensate} from ${bar(x.base_bar)}`).join(", ")}.${table}`;
  }
  function mixWords(c: LabCell): string {
    const g = (c.giant?.conditions as { gases?: Record<string, number> } | null)?.gases ?? {};
    return Object.entries(g)
      .filter(([id]) => id !== "h2" && id !== "he")
      .map(([id, x]) => `${formulaOf(id)} ${say(x, "share").text}`)
      .join(", ");
  }
  // TC1: what colours it beyond its gases and clouds, and why the rest do not form.
  function colourWords(c: LabCell): string {
    const t = c.giant?.colourants ?? [];
    if (!t.length) return "Nothing in its air makes haze or colour.";
    return `Colour from its trace gases: ${t.map((x) => `${x.name.toLowerCase()}, optical depth ${sayNumber(x.optical_depth, 2)} at ${Math.round(x.at_nm)} nm`).join("; ")}.`;
  }
  function copy(c: LabCell) {
    if (!c.clip) return;
    keepAirClip(c.clip);
    said = `Copied the ${c.label} giant's air (${mixWords(c) || "hydrogen and helium"}, at ${c.giant ? k(c.giant.t_k) : "?"} at 1 bar). Open any world's Air and press Paste air.`;
  }
</script>

<div class="lab" data-giant-lab={lab.cells.length} data-drawn={drawn}>
  <p class="note">Giants made from nothing but a gas mix and one dial, on Jupiter's size and spin, lit by a Sun-like star, each with a small heat of its own like Neptune's (the age row starts from Jupiter's). Which clouds form, how high and what colour the planet ends up are the simulation's own answers, so a row that looks wrong is physics that is wrong. Each is drawn as the system view draws a giant{lab.made && drawn < lab.cells.length ? `, one at a time (${drawn} of ${lab.cells.length})` : ""}. Press one to see what formed and why.</p>
  {#if lab.failed}<p class="note" data-lab-failed>The lab's giants could not be made: {lab.failed}</p>{/if}
  {#each LAB_ROWS as row (row.id)}
    <section class="row" data-lab-row={row.id} aria-label={row.title}>
      <h3>{row.title}</h3>
      <p class="blurb">{row.blurb}</p>
      <ul>
        {#each cellsOf(row.id) as c (c.key)}
          {@const p = lab.pictures[c.key]}
          <li>
            <button type="button" class="giant" aria-pressed={open === c.key} data-lab-cell={c.key} data-state={p?.state ?? "waiting"} title={p?.state === "none" ? `Not drawn: ${p.why}` : c.label} onclick={() => ((open = open === c.key ? null : c.key), (said = ""))}>
              {#if p?.state === "drawn"}<img src={p.src} width={LAB_PX} height={LAB_PX} alt={`${c.label} giant`} />{:else}<span class="blank" style:width={`${LAB_PX}px`} style:height={`${LAB_PX}px`}>{p?.state === "none" ? "not drawn" : ""}</span>{/if}
              <span class="label">{c.label}</span>
            </button>
          </li>
        {/each}
      </ul>
      {#if opened && opened.row === row.id}
        <div class="card" data-lab-card={opened.key}>
          <h4>{opened.label}</h4>
          {#if opened.giant}
            <p>{k(opened.giant.t_k)} at 1 bar, sending out heat like a black body at {k(opened.giant.teff_k)}. Trace gases: {mixWords(opened) || "none"}.</p>
            <p>{decksWords(opened)}</p>
            <p data-lab-colourants>{colourWords(opened)}</p>
            {#each opened.giant.colour_why_not ?? [] as n (n.id)}<p class="why" data-lab-colour-not={n.id}>{n.id === "metal_poor" ? "" : `No ${n.name.toLowerCase()}: `}{n.why}</p>{/each}
            {#each opened.giant.said as s}<p class="why">{s}</p>{/each}
            {#if lab.pictures[opened.key]?.state === "none"}<p class="why">Not drawn: {(lab.pictures[opened.key] as { why: string }).why}.</p>{/if}
            <button type="button" class="chip" data-lab-copy disabled={!opened.clip} title="Keep this giant's air, to paste onto any world's Air" onclick={() => copy(opened!)}>Copy air</button>
            {#if said}<p class="said" role="status">{said}</p>{/if}
          {:else}
            <p class="why">No giant was made: {opened.why}.</p>
          {/if}
        </div>
      {/if}
    </section>
  {/each}
</div>

<style>
  .lab {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .row h3 {
    margin: 10px 0 2px;
    font-size: 13px;
    font-weight: 600;
  }
  .blurb,
  .note,
  .why,
  .said {
    margin: 2px 0 6px;
    font-size: 12px;
    max-width: 72ch;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .giant {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 4px;
    border: var(--sse-line, 1px) solid transparent;
    /* Each globe on black space, as True draws it; its label light on it. */
    background: black;
    color: white;
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }
  .giant[aria-pressed="true"] {
    border-color: var(--sse-ink);
  }
  .blank {
    display: grid;
    place-items: center;
    opacity: 0.6;
  }
  .label {
    max-width: 128px;
    text-align: center;
  }
  .card {
    margin-top: 6px;
    padding: 8px 12px;
    border: var(--sse-line, 1px) solid var(--sse-rule, var(--sse-ink));
    max-width: 72ch;
  }
  .card h4 {
    margin: 0 0 4px;
    font-size: 13px;
  }
  .card p {
    margin: 2px 0;
    font-size: 12px;
  }
  .chip {
    margin-top: 6px;
    min-height: 32px;
    padding: 0 10px;
    border: var(--sse-line, 1px) solid var(--sse-ink);
    background: transparent;
    color: var(--sse-ink);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
  }
  @media (max-width: 480px) {
    ul {
      gap: 4px;
    }
  }
</style>
