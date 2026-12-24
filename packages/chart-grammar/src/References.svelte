<!-- A block's references: a DOI or URL is a link (new tab), anything else plain text. Given the block's id, a last line opens
     the acknowledgements page at that block, which says whether each paper has been checked. -->
<script lang="ts">
  import { showReference, type ReferenceIn } from "../../ui-contract/src/index.ts";
  let { refs, inline = false, block }: { refs: readonly ReferenceIn[]; inline?: boolean; block?: string | undefined } = $props();
  const shown = $derived(refs.map(showReference));
</script>

{#if inline}
  <p class="refs">{#each shown as r, i (i)}{#if i}{" · "}{/if}{#if r.href}<a href={r.href} target="_blank" rel="noopener noreferrer">{r.text}</a>{:else}{r.text}{/if}{/each}</p>
{:else}
  <ul class="refs">{#each shown as r, i (i)}<li>{#if r.href}<a href={r.href} target="_blank" rel="noopener noreferrer">{r.text}</a>{:else}{r.text}{/if}</li>{/each}</ul>
{/if}
{#if block}<p class="refs"><a href="./acknowledgements.html?block={encodeURIComponent(block)}" target="_blank" rel="noopener" data-ack-link>Which of these have been checked?</a></p>{/if}

<style>
  .refs {
    margin: 6px 0 0;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  ul.refs {
    padding-left: 16px;
  }
  a {
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;
    overflow-wrap: anywhere;
  }
</style>
