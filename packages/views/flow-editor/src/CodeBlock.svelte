<!--
  A block kept in Rust, as its page (RB4): locked, and described well enough to understand and to wire. Everything here
  is the kernel's own answer (op `atoms`): why it is locked, what it does, what each port carries, its settings and
  its sources. Nothing on this page can be changed.
-->
<script lang="ts">
  import type { AtomInfo } from "../../../ui-contract/src/index.ts";
  import { Lenses, Padlock, References } from "../../../chart-grammar/src/index.ts";

  let { atom }: { atom: AtomInfo } = $props();
  let lens = $state<"curious" | "science" | "engine">("science");
  const short = $derived(atom.id.split(".").slice(-1)[0]!.replace(/_/g, " "));
  const unit = (d: string) => (d === "1" ? "" : d.replace(/\^(-?\d+)/g, (_, n: string) => [...n].map((c) => "⁻⁰¹²³⁴⁵⁶⁷⁸⁹"["-0123456789".indexOf(c)]).join("")));
  const sides = $derived([
    ["Takes", atom.inputs],
    ["Gives", atom.outputs],
  ] as const);
</script>

<article class="code" aria-label="Code block {short}">
  <span class="corner"><Padlock size={18} /></span>
  <div class="k">Code block · locked</div>
  <h2>{short}</h2>
  <div class="id">{atom.id} · v{atom.version}</div>
  {#if atom.note}<p class="note">{atom.note}</p>{/if}
  <Lenses text={{ ...atom.explain, engine: `${atom.id}@${atom.version}, ${atom.cost_class} to run` }} bind:lens />
  {#if atom.explain.formula}<p class="formula">{atom.explain.formula}</p>{/if}
  {#each sides as [head, ports] (head)}
    <h3>{head}</h3>
    <dl>
      {#each ports as p (p.name)}
        <dt>{p.name.replace(/_/g, " ")}{#if unit(p.dim)} <span class="unit">{unit(p.dim)}</span>{/if}</dt>
        <dd>{p.says ?? p.kind}</dd>
      {/each}
    </dl>
  {/each}
  {#if atom.params.length}
    <h3>Settings</h3>
    <dl>
      {#each atom.params as p (p.name)}
        <dt>{p.name.replace(/_/g, " ")} <span class="unit">{p.default}{unit(p.dim) ? ` ${unit(p.dim)}` : ""}</span></dt>
        <dd>{p.description}</dd>
      {/each}
    </dl>
  {/if}
  <h3>Sources</h3>
  <References refs={atom.references} block={atom.id} />
</article>

<style>
  .code {
    position: relative;
    max-width: 720px;
    padding: 16px 20px 18px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    font-size: 13px;
    line-height: 1.5;
  }
  .corner {
    position: absolute;
    top: 14px;
    right: 16px;
  }
  .k,
  h3 {
    font-size: 11px;
    font-weight: 400;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  h2 {
    margin: 2px 32px 0 0;
    font-family: var(--sse-font-display);
    font-size: 24px;
    font-weight: 400;
  }
  h3 {
    margin: 16px 0 4px;
  }
  .id,
  .unit {
    font-family: var(--sse-font-mono);
    font-size: 11px;
    color: var(--sse-ink-muted);
  }
  .unit {
    margin-left: 6px;
  }
  .note {
    margin: 10px 0 12px;
    padding-left: 10px;
    border-left: var(--sse-line-heavy) solid var(--sse-ink-muted);
  }
  .formula {
    margin: 8px 0 0;
    font-family: var(--sse-font-display);
    font-size: 17px;
    overflow-wrap: anywhere;
  }
  dl {
    display: grid;
    grid-template-columns: minmax(120px, 180px) 1fr;
    gap: 4px 14px;
    margin: 0;
  }
  dd {
    margin: 0;
    color: var(--sse-ink-muted);
  }
  @media (max-width: 560px) {
    dl {
      grid-template-columns: 1fr;
    }
    dd {
      margin-bottom: 6px;
    }
  }
</style>
