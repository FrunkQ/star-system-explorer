<!--
  The face a flow gives (SF1). A flow that starts when a craft with a face is drawn says how the craft feels, so it is
  shown beside its own rules as the face those feelings give: the expression for the values on the bench, at once for
  the draft's too, so a person who turns one number sees what the rule does. The faces are the packs' own.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import { sayNumber, strongest, type FacesHere } from "../../../ui-contract/src/index.ts";
  import { CALM, FACE_IRIS, FACE_LID, FacePlay, facePicture, poseOf, type FaceStyle, type PoseData } from "../../../renderer/src/index.ts";

  let { faces, feelings, drafted }: {
    faces: FacesHere;
    /** What the flow in force says is felt, by kind, and what it says with the draft (null: no draft, or it changes nothing here). */
    feelings: Readonly<Record<string, number>>;
    drafted: Readonly<Record<string, number>> | null;
  } = $props();

  const W = 144;
  const H = 112;
  const linear = (hex: string) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  const wear = $derived((faces.wears["stock-lander"] ?? {}) as { style?: FaceStyle; iris?: string });
  const was = $derived(strongest(feelings, faces));
  const is = $derived(drafted ? strongest(drafted, faces) : was);
  const poses = $derived(new Map(Object.entries(faces.expressions).map(([k, v]) => [k, poseOf(v as PoseData)])));
  const label = (f: typeof was) => (f ? faces.expressions[f.face]!.label : "Calm");
  const why = (f: typeof was) => (f ? `${f.feeling.replace(/^[a-z]+\./, "")} ${sayNumber(f.level, 2)}, its strongest feeling` : "nothing is felt enough to show");
  const changed = $derived((was?.face ?? null) !== (is?.face ?? null));

  let canvas = $state<HTMLCanvasElement | null>(null);
  onMount(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const play = new FacePlay("flow");
    let on = 0;
    let shown = "";
    const turn = (ms: number) => {
      on = requestAnimationFrame(turn);
      const pose = play.at((is ? poses.get(is.face) : undefined) ?? CALM, ms / 1000, still);
      const key = JSON.stringify(pose);
      const x = canvas?.getContext("2d");
      if (!x || key === shown) return;
      shown = key;
      x.putImageData(new ImageData(facePicture(pose, wear.style ?? "between", { iris: linear(wear.iris ?? FACE_IRIS), lid: linear(FACE_LID) }, W, H), W, H), 0, 0);
    };
    on = requestAnimationFrame(turn);
    return () => cancelAnimationFrame(on);
  });
</script>

<figure class="face" data-flow-face={is?.face ?? "calm"} data-face-changed={changed || undefined}>
  <div class="hull" style="background: {FACE_LID}"><canvas bind:this={canvas} width={W} height={H} aria-hidden="true"></canvas></div>
  <figcaption aria-live="polite">
    <b>{label(is)}</b>
    <span>{why(is)}</span>
    {#if changed}<span class="was">Before your change: {label(was).toLowerCase()}</span>{/if}
  </figcaption>
</figure>

<style>
  .face {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 0;
  }
  .hull {
    padding: 2px 10px;
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: 48% 48% 14px 14px;
  }
  canvas {
    display: block;
  }
  figcaption {
    display: grid;
    gap: 2px;
    width: 17ch;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  b {
    font-family: var(--sse-font-display);
    font-size: 24px;
    font-weight: 400;
    line-height: 1.1;
    color: var(--sse-ink);
  }
  .was {
    color: var(--sse-accent-ink);
  }
</style>
