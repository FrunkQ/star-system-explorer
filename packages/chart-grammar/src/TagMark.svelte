<!-- A tag's mark wherever its name stands: its picture (a flag, a company's symbol) where it has one, else a dot in its colour. -->
<script lang="ts">
  import type { TagPicture } from "../../ui-contract/src/index.ts";

  let { colour, picture, size = 14 }: {
    colour: string;
    picture?: TagPicture | undefined;
    /** How tall a picture is, in pixels. */
    size?: number;
  } = $props();
</script>

{#if picture?.mono}<span class="ink" style:--p="url('{picture.src}')" style:height="{size}px" style:width="{Math.round(size * 1.6)}px" aria-hidden="true" data-tag-picture></span>
{:else if picture}<img src={picture.src} alt="" style:height="{size}px" style:max-width="{size * 2}px" data-tag-picture />
{:else}<i style:background={colour} aria-hidden="true"></i>{/if}

<style>
  i {
    flex: none;
    display: inline-block;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    /* So a white one shows on paper and a black one at night. */
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--sse-ink) 35%, transparent);
  }
  img {
    flex: none;
    width: auto;
    object-fit: contain;
  }
  /* A light mark, drawn in the page's ink, as the letterhead draws it. */
  .ink {
    flex: none;
    display: inline-block;
    background: currentColor;
    mask: var(--p) center / contain no-repeat luminance;
  }
</style>
