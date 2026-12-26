<!--
  The mark on a journey's destination (GZM1): a circle of one size on the page with a line to its name, over the place
  the destination is in the picture, so the eye knows what it is falling towards while it is still a speck. The
  circle goes as the destination starts to fill it (journey-play.ts `markShows`); the line and the name stay. On the way in
  it names the galaxy, then the star, then the world, each name staying until the next takes over (`markGoalAt`).
-->
<script lang="ts">
  import { MARK_PX } from "../../../ui-contract/src/index.ts";
  let { x, y, ring, label, name, within = "", flip = false }: { /** Where, in the page pixels of what holds it. */ x: number; y: number; /** How much of the circle shows, and of the name with its line (both stay when its place has outgrown the circle, until the next takes over). */ ring: number; label: number; name: string; /** What it lies in, a smaller line. */ within?: string; /** The label on the left, where the right has no room. */ flip?: boolean } = $props();
  const R = MARK_PX / 2;
  /** Where the line leaves the circle, and how far out and up the label stands. */
  const D = R * Math.SQRT1_2;
  const OUT = 30;
</script>

{#if ring > 0 || label > 0}
  <div class="mark" class:flip style:transform="translate({x}px, {y}px)" data-journey-mark={name} data-mark-x={Math.round(x)} data-mark-y={Math.round(y)}>
    <svg width={2 * MARK_PX} height={2 * MARK_PX} viewBox="{-MARK_PX} {-MARK_PX} {2 * MARK_PX} {2 * MARK_PX}" style:opacity={label} aria-hidden="true">
      <circle r={R} style:opacity={ring} />
      <line x1={flip ? -D : D} y1={-D} x2={flip ? -OUT : OUT} y2={-OUT} />
    </svg>
    <p style:--out="{OUT + 4}px" style:opacity={label}><b>{name}</b>{#if within}<span>{within}</span>{/if}</p>
  </div>
{/if}

<style>
  .mark {
    position: absolute;
    left: 0;
    top: 0;
    width: 0;
    height: 0;
    z-index: 10;
    pointer-events: none;
    color: #e8e8e8;
  }
  svg {
    position: absolute;
    transform: translate(-50%, -50%);
    overflow: visible;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    filter: drop-shadow(0 0 2px #000);
  }
  p {
    position: absolute;
    left: var(--out);
    bottom: calc(var(--out) - 14px);
    margin: 0;
    display: flex;
    flex-direction: column;
    font-size: 14px;
    line-height: 1.25;
    white-space: nowrap;
    text-shadow:
      0 0 3px #000,
      0 0 3px #000;
  }
  /* On a phone the smaller line folds rather than runs off the picture. */
  @media (max-width: 600px) {
    p {
      width: max-content;
      max-width: 130px;
      white-space: normal;
    }
  }
  .flip p {
    left: auto;
    right: var(--out);
    text-align: right;
  }
  span {
    font-size: 12px;
    opacity: 0.8;
  }
</style>
