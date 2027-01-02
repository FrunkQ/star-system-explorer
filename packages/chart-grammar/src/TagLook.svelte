<!--
  What a tag or a group of tags wears (TG16; Alex, 1 Jan 2027): its colour and its picture, each one press away. A
  group's are what every tag in it wears until the tag is given its own, and "Use the group's" goes back to that.
-->
<script lang="ts">
  import { dressTag, groupOf, packLook, refPicture, tagColour, tagImage, tagLabel, CAMPAIGN_TAGS, TAG_IMAGE, type Dressed, type TagsRead, type ViewSession } from "../../ui-contract/src/index.ts";
  import type { PackDoc } from "../../ui-contract/src/index.ts";
  import LogoPicker from "./LogoPicker.svelte";
  import TagMark from "./TagMark.svelte";

  let { read, of, session, disabled = false }: { read: TagsRead; of: Dressed; session: ViewSession; disabled?: boolean } = $props();

  const tag = $derived("tag" in of ? of.tag : null);
  const group = $derived("group" in of ? read.groups.find((g) => g.id === of.group) : groupOf(read, of.tag));
  const self = $derived(tag === null ? group : read.tags.find((t) => t.id === tag));
  const name = $derived(tag === null ? (group?.label ?? "") : tagLabel(read, tag));
  /** What stands under the GM's choice: what the pack says of its own, else the group's. */
  const pack = $derived(self && self.pack !== CAMPAIGN_TAGS ? packLook(session.stack().base as PackDoc[], of) : {});
  const under = $derived(tag === null ? null : (group ?? null));
  const colour = $derived(tag === null ? group?.colour : tagColour(read, tag));
  const picture = $derived(tag === null ? refPicture(read, group?.carries?.[TAG_IMAGE]) : tagImage(read, tag));
  const mine = $derived(!!self?.colour && self.colour !== pack.colour);
  const back = $derived(!mine ? null : pack.colour ? "Use the pack's colour" : tag === null ? "No colour" : under?.colour ? `Use ${under.label}'s colour` : null);
  const bare = $derived(pack.carries?.[TAG_IMAGE] ? "The pack's own" : under?.carries?.[TAG_IMAGE] ? `${under.label}'s image` : "No image");

  let busy = $state(false);
  let why = $state<string | null>(null);
  let picking = $state(false);
  async function wear(look: { colour?: string; image?: string }) {
    if (busy) return;
    busy = true;
    why = await dressTag(session, of, look).catch((e: unknown) => String(e));
    busy = false;
  }
  function picked(ref: string) {
    if (ref !== (self?.carries?.[TAG_IMAGE] ?? "")) void wear({ image: ref });
  }
</script>

<span class="look" data-tag-look={tag ?? `group:${group?.id}`}>
  <input type="color" value={colour && colour.length === 7 ? colour : "#808080"} class:none={!colour} {disabled} aria-label="Colour of {name}" title={colour ? `Colour of ${name}` : `${name} has no colour: each tag has one of its own`} data-tag-colour onchange={(e) => void wear({ colour: e.currentTarget.value })} />
  <button type="button" {disabled} aria-expanded={picking} aria-label="{picture ? 'Change' : 'Add'} the image of {name}" data-tag-image onclick={() => (picking = !picking)}>{#if picture}<TagMark colour="" {picture} size={20} />{:else}+ Image{/if}</button>
  {#if back && !disabled}<button type="button" class="link" disabled={busy} data-tag-colour-back onclick={() => void wear({ colour: "" })}>{back}</button>{/if}
  {#if picking && !disabled}
    <span class="pick"><LogoPicker label="Image" none={bare} value={self?.carries?.[TAG_IMAGE] ? (refPicture(read, self.carries[TAG_IMAGE])?.src ?? "") : ""} naming={false} onpick={(l) => picked(l?.ref ?? "")} /></span>
  {/if}
  {#if why}<span class="wrong" role="alert">{why}</span>{/if}
</span>

<style>
  .look {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
  }
  input,
  button {
    box-sizing: border-box;
    min-height: 32px;
    padding: 3px 8px;
    border: var(--sse-line) solid var(--sse-rule);
    background: transparent;
    font: inherit;
    font-size: 13px;
    color: var(--sse-ink);
  }
  input {
    width: 44px;
    padding: 3px;
  }
  /* No colour given: the swatch says so rather than show a grey nobody chose. */
  input.none {
    opacity: 0.35;
  }
  button {
    display: inline-flex;
    align-items: center;
    cursor: pointer;
  }
  button:not(:disabled):hover,
  button[aria-expanded="true"] {
    border-color: var(--sse-ink);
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
  .pick,
  .wrong {
    flex-basis: 100%;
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
