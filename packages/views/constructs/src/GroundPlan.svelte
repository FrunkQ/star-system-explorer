<!--
  The ground on a structure people live on (MG16): a map of a stretch of it, what is on it, how warm it is from the
  middle to the edge, and how many it feeds. All of it is the kernel's (`built_ground`); the map is a plan, repeated all
  the way round.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { canHaveGround, groundPicture, type GroundPicture } from "../../../renderer/src/index.ts";
  import { systemOfPlace, type BuiltForm, type BuiltGround, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";
  import { sayGround, sayKinds } from "./put-form.ts";

  let { session, workspace, form, thing }: { session: ViewSession; workspace: Workspace; form: BuiltForm; thing?: string } = $props();
  const CHAINS: { id: string; name: string; only?: BuiltGround["lie"] }[] = [
    { id: "sse.base.built-ground", name: "Its warmth and its air" },
    { id: "sse.base.built-strip", name: "How far up its sides people live", only: "strip" },
    { id: "sse.base.built-farm", name: "Who its farms feed" },
  ];

  let ground = $state.raw<BuiltGround | null>(null);
  let picture = $state.raw<GroundPicture | null>(null);
  let problem = $state<string | null>(null);
  let asks = 0;
  // Asked again only when a figure changes, and the last asked wins.
  const key = $derived(canHaveGround(form.settings) ? JSON.stringify([form.host, form.type, form.settings]) : "");
  $effect(() => {
    const k = key;
    const n = ++asks;
    if (!k) return void ((ground = null), (picture = null));
    const f = untrack(() => form);
    void session.builtGround(systemOfPlace(f.host) ?? f.host, { at: f.host, form: { type: f.type, settings: { ...f.settings } } }, untrack(() => workspace.time?.view_s)).then((r) => {
      if (n !== asks) return;
      problem = r.ok ? null : r.message;
      ground = (r.ok && r.of?.ground) || null;
      picture = r.ok && r.of ? groundPicture(r.of.ground, r.of.map, k) : null;
    });
  });

  let canvas = $state<HTMLCanvasElement | null>(null);
  $effect(() => {
    const p = picture;
    if (!canvas || !p) return;
    canvas.width = p.long;
    canvas.height = p.wide;
    const px = new Uint8ClampedArray(p.rgba);
    for (let i = 3; i < px.length; i += 4) px[i] = 255;
    canvas.getContext("2d")?.putImageData(new ImageData(px, p.long, p.wide), 0, 0);
  });
</script>

{#if ground && picture}
  <figure data-form-ground={ground.lie}>
    <canvas bind:this={canvas} aria-label="Map of its ground, edge to edge" data-form-ground-map></canvas>
    <figcaption class="muted">{ground.lie === "ball" ? "All of it, pole to pole." : `One stretch of its ground, edge to edge${ground.stretches > 1 ? ", repeated all the way round" : ""}.`}</figcaption>
  </figure>
  {#each ground.says as s}<p class="why" data-form-ground-says>{s}</p>{/each}
  <dl data-form-ground-figures>{#each sayGround(ground) as f}<dt>{f.name}</dt><dd>{f.words}</dd>{/each}</dl>
  <p class="muted" data-form-ground-kinds>{sayKinds(ground)}</p>
  <p class="muted" data-form-ground-chains>Its ground is worked out by {#each CHAINS.filter((c) => c.only === undefined || c.only === ground?.lie) as c, i (c.id)}{i ? ", " : ""}<button type="button" onclick={() => workspace.openFlow(c.id, thing ? { thing, label: form.name } : {})} title="Open this chain's blocks">{c.name}</button>{/each}.</p>
{:else if problem}<p class="why" role="alert">{problem}</p>{/if}

<style>
  figure {
    display: grid;
    gap: 4px;
    margin: 0;
  }
  canvas {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 3px;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 2px 12px;
    margin: 0;
  }
  dt,
  .muted {
    color: var(--sse-ink-muted);
  }
  dd,
  p {
    margin: 0;
  }
  button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--sse-accent);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
  .why {
    color: var(--sse-accent);
  }
</style>
