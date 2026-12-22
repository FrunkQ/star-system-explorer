<!--
  System 3D for a player screen: the bodies the audience has a distance for,
  on rings about their parent; bodies known only to exist are named in the
  note, never placed by guess. Players are not given phases, so bodies are
  spread round their rings for display (said in the note).

  What was sent (PV, what players see design 4.1): the GM's view choice, resolved by the same `viewOptions` as the GM's
  chart (seen from, scale, HUD, framing, Wireframe's look), and the GM's exact camera (`pose`), aimed through the stage's
  one camera port whenever a send brings a new one. The record is carried whole, never copied field by field, so a field
  the camera or the lens gains reaches here with it. A pose about a world this screen cannot place (not known, or its
  size not known) is refused by the port and the screen keeps its own framing, saying why. The lens is drawn only by
  True, which this screen does not draw yet: it says which lens the GM sent.

  In the one frame (UF5) the player may choose their own view with the frame's chips where the dial gives them that
  (Adjust and above); it stands until the GM sends another, and the frame prints the words.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { subjectName, viewOptions, type PlayerContext, type PlayerScene, type ViewChoice, type ViewPort } from "../../../ui-contract/src/index.ts";
  import { SEAT_SYSTEM_CONTROLS, SYSTEM_CHART_CONTROLS } from "../../system-chart/src/controls.ts";
  import System3D from "./System3D.svelte";
  import { fromPlayerScene } from "./bodies.ts";

  let { ctx, scene }: { ctx: PlayerContext; scene: PlayerScene } = $props();
  const bodies = $derived(fromPlayerScene(scene, String(ctx.params.distance_field ?? "orbit.semi_major_axis"), ctx.mark));
  const star = $derived(scene.subjects.find((s) => s.address === scene.scope));

  const sent = $derived.by(() => {
    const s = ctx.shown?.();
    return s && "scope" in s ? s : null;
  });
  // The sent view choice as the GM's chart resolves it; nothing sent, the stage's own defaults.
  const own = $derived(ctx.view?.() ?? null);
  const viewed = $derived(own ? viewOptions(SEAT_SYSTEM_CONTROLS, own) : sent?.view ? viewOptions(SYSTEM_CHART_CONTROLS, sent.view) : null);
  // Before anything is sent or chosen the stage is turned freely: the chips say so.
  const FREE: ViewChoice = { style: "3d", seen: "free", scale: "readable", hud: true };
  const SPREAD = "positions round each ring are spread for display";
  $effect(() => {
    ctx.frame?.({ words: `${star ? subjectName(star) : "The system"} in 3D, by the distances you know; ${SPREAD}.`, controls: SEAT_SYSTEM_CONTROLS, view: sent?.view ?? FREE });
  });
  const shownView = $derived(viewed?.shown ?? null);
  // A lens other than the eye's: True draws it, and this screen draws no True yet.
  const lensNote = $derived(viewed && viewed.lensOn && viewed.lens.mode !== "symbols" && viewed.lens.mode !== "eye" ? `Sent seen through ${viewed.lens.name}; this screen draws what the eye sees.` : "");

  let port = $state.raw<ViewPort | null>(null);
  let aimed = "";
  let poseNote = $state("");
  // Aim at each new sent camera. A refusal leaves the key clear, so the next change of bodies (the scene arriving) tries again.
  $effect(() => {
    const p = port;
    const pose = sent?.pose;
    const n = bodies.length;
    if (!p || !pose || !n) return;
    const key = `${sent?.scope}|${JSON.stringify(pose)}`;
    untrack(() => {
      if (key === aimed) return;
      aimed = key;
      // The GM's primary star is the system itself on a players' screen (seat.ts `ShownPlace.star`).
      const here = !bodies.some((b) => b.id === pose.about) && sent?.star === pose.about && bodies.some((b) => b.id === scene.scope) ? { ...pose, about: scene.scope } : pose;
      void p.aim(here).then((r) => {
        if (aimed !== key) return;
        poseNote = r.ok ? "" : `The game master's camera could not be taken here (${r.why}); this screen keeps its own framing.`;
        if (!r.ok) aimed = "";
      });
    });
  });
  $effect(() => {
    if (!sent?.pose) poseNote = "";
  });
</script>

<div class="p3d" data-sent-pose={sent?.pose ? (poseNote ? "refused" : "taken") : ""} data-sent-lens={viewed?.lens.id ?? ""}>
  <System3D
    {bodies}
    selection={ctx.selection()}
    onselect={(id) => ctx.select(id)}
    title={star ? subjectName(star) : "the system"}
    tier={String(ctx.params.tier ?? "auto")}
    labels={ctx.params.labels !== false}
    distanceNote=", positions round each ring spread for display"
    onport={(p) => (port = p)}
    {...shownView ? { seen: shownView.seen, realScale: shownView.scale === "real", hud: shownView.hud, reframe: shownView.framed, long: shownView.exposure === "long", skyLight: shownView.skyLight, ev: shownView.ev, wire: shownView.style === "wireframe" ? shownView.wire : null } : {}}
  />
  {#if poseNote || lensNote}<p class="sent-note" data-sent-note>{[poseNote, lensNote].filter(Boolean).join(" ")}</p>{/if}
</div>

<style>
  .p3d {
    position: relative;
    height: 100%;
    width: 100%;
  }
  .sent-note {
    position: absolute;
    left: 8px;
    bottom: 8px;
    margin: 0;
    max-width: 60%;
    padding: 4px 8px;
    font-size: 12px;
    color: var(--sse-ink-muted);
    background: var(--sse-ground-raised);
    border-radius: var(--sse-radius, 4px);
    pointer-events: none;
  }
</style>
