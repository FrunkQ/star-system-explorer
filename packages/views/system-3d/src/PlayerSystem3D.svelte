<!--
  System 3D for a player screen: the bodies the audience has a distance for,
  on rings about their parent; bodies known only to exist are named in the
  note, never placed by guess. Players are not given phases, so bodies are
  spread round their rings for display (said in the note).

  What was sent (PV, what players see design 4.1): the GM's view choice, resolved by the same `viewOptions` as the GM's
  chart (seen from, scale, HUD, framing, Wireframe's look), and the GM's exact camera (`pose`), aimed through the stage's
  one camera port whenever a send brings a new one. The record is carried whole, never copied field by field, so a field
  the camera or the lens gains reaches here with it. A pose about a world this screen cannot place (not known, or its
  size not known) is refused by the port and the screen keeps its own framing, saying why.

  Where the page has the system from its own kernel (PlayerContext `picture`), this part mounts the very piece the GM's
  chart does (SystemPicture): every world where it is at the campaign's date, the ships and the megastructures this
  audience knows of, and True. A page with no kernel (a sealed screen) keeps the plain picture below, and says which lens the GM sent.

  In the one frame (UF5) the player may choose their own view with the frame's chips where the dial gives them that
  (Adjust and above); it stands until the GM sends another, and the frame prints the words.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { drawnSmall, subjectName, viewOptions, type PlayerContext, type PlayerScene, type ViewChoice, type ViewControlsSpec, type ViewPort } from "../../../ui-contract/src/index.ts";
  import { SEAT_SYSTEM_CONTROLS, SYSTEM_CHART_CONTROLS } from "../../system-chart/src/controls.ts";
  import SystemPicture from "../../system-chart/src/SystemPicture.svelte";
  import { FormsFeed } from "../../system-chart/src/forms-feed.svelte.ts";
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
  const picture = $derived(ctx.picture?.() ?? null);
  // True is drawn where the page can draw it; a device on its lightest settings keeps the plain 3D picture.
  const noTrue = $derived(!picture ? "True is not drawn on this screen" : picture.light ? "True is too much for this device; 3D shows the same worlds and ships" : null);
  const controls = $derived<ViewControlsSpec>({ ...SEAT_SYSTEM_CONTROLS, styles: { ...SEAT_SYSTEM_CONTROLS.styles, true: noTrue ?? true } });
  const viewed = $derived(own ? viewOptions(controls, own) : sent?.view ? viewOptions(SYSTEM_CHART_CONTROLS, sent.view) : null);
  // Before anything is sent or chosen the stage is turned freely: the chips say so.
  const FREE: ViewChoice = { style: "3d", seen: "free", scale: "readable", hud: true };
  const spread = $derived(!picture || picture.scene.subjects.some((s) => s.orbit?.spread) ? "; positions round each ring are spread for display" : "");
  // True lights things by the star's own size, which this audience may not have been told.
  const lit = $derived.by(() => {
    const sun = viewed?.shown.style === "true" ? picture?.scene.subjects.find((s) => s.kind === "star" && !s.orbit) : undefined;
    return sun && !sun.facts.some((f) => f.field === "body.radius") ? "; its light is taken as the Sun's, as its size is not known to you" : "";
  });
  $effect(() => {
    ctx.frame?.({ words: `${star ? subjectName(star) : "The system"} in 3D, by the distances you know${spread}${lit}.`, controls, view: sent?.view ?? FREE });
  });
  const shownView = $derived(viewed?.shown ?? null);
  // A lens other than the eye's: only True draws it.
  const lensNote = $derived(noTrue && viewed && viewed.lensOn && viewed.lens.mode !== "symbols" && viewed.lens.mode !== "eye" ? `Sent seen through ${viewed.lens.name}; this screen draws what the eye sees.` : "");

  // MG1: the megastructures this audience has been shown.
  const built = new FormsFeed(() => picture && { ctx: picture.ctx, system: picture.scene.system, ground: shownView?.style === "true" });

  // The picture's own workspace carries this screen's view and selection.
  $effect(() => {
    const ws = picture?.ctx.workspace;
    if (!ws) return;
    const asked = own ?? sent?.view ?? FREE;
    const style = asked.style === "wireframe" || (asked.style === "true" && !noTrue) ? asked.style : "3d";
    ws.view = { ...asked, style };
  });
  $effect(() => {
    const ws = picture?.ctx.workspace;
    const id = ctx.selection();
    if (ws && untrack(() => ws.selection) !== id) ws.selection = id;
  });
  $effect(() => {
    const ws = picture?.ctx.workspace;
    if (!ws) return;
    const id = ws.selection;
    untrack(() => id !== ctx.selection() && ctx.select(id));
  });
  // A chosen ship near a world can be gone to, as from the game master's card (True draws it there).
  const near = $derived(picture && viewed?.shown.style === "true" ? (picture.ctx.ships?.()?.now.ships.find((s) => s.construct === ctx.selection() && s.near) ?? null) : null);
  const nameOf = (a: string) => {
    const s = scene.subjects.find((x) => x.address === a);
    return s ? subjectName(s) : "it";
  };
  let asks = 0;
  const goBeside = (id: string) => {
    if (picture) picture.ctx.workspace.frameAsk = { id, n: (asks += 1) };
  };
  const ids = $derived(picture ? picture.scene.subjects.map((s) => s.address) : bodies.map((b) => b.id));

  let marks = $state<Record<string, string | number | undefined>>({});
  let port = $state.raw<ViewPort | null>(null);
  let aimed = "";
  let poseNote = $state("");
  // Aim at each new sent camera. A refusal leaves the key clear, so the next change of bodies (the scene arriving) tries again.
  $effect(() => {
    const p = port;
    const pose = sent?.pose;
    const n = ids.length;
    if (!p || !pose || !n) return;
    const key = `${sent?.scope}|${JSON.stringify(pose)}`;
    untrack(() => {
      if (key === aimed) return;
      aimed = key;
      // The GM's primary star is the system itself on a players' screen (seat.ts `ShownPlace.star`).
      const here = !ids.includes(pose.about) && sent?.star === pose.about && ids.includes(scene.scope) ? { ...pose, about: scene.scope } : pose;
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

<div class="p3d" data-sent-pose={sent?.pose ? (poseNote ? "refused" : "taken") : ""} data-sent-lens={viewed?.lens.id ?? ""} {...marks}>
  {#if picture}
    <SystemPicture ctx={picture.ctx} scene={drawnSmall(picture.scene, picture.ctx.workspace.view ?? FREE, picture.ctx.workspace.selection)} forms={built.laid} faces={picture.faces} shipsHere={picture.ctx.ships?.() ?? null} names={ctx.params.labels !== false} onport={(p) => (port = p)} bind:marks />
  {:else}
  <System3D
    {bodies}
    selection={ctx.selection()}
    onselect={(id) => ctx.select(id)}
    title={star ? subjectName(star) : "the system"}
    tier={String(ctx.params.tier ?? "auto")}
    labels={ctx.params.labels !== false}
    distanceNote=", positions round each ring spread for display"
    onport={(p) => (port = p)}
    {...shownView ? { seen: shownView.seen, realScale: shownView.scale === "real", hud: shownView.hud, reframe: shownView.framed, long: shownView.exposure === "long", eyes: shownView.camera.mode === "eye", skyLight: shownView.skyLight, ev: shownView.ev, wire: shownView.style === "wireframe" ? shownView.wire : null } : {}}
  />
  {/if}
  <div class="over">
    {#if poseNote || lensNote}<p class="sent-note" data-sent-note>{[poseNote, lensNote].filter(Boolean).join(" ")}</p>{/if}
    {#if near}<button type="button" class="beside" data-go-beside onclick={() => goBeside(near.construct)}>Go beside {nameOf(near.construct)}</button>{/if}
  </div>
</div>

<style>
  .p3d {
    position: relative;
    height: 100%;
    width: 100%;
  }
  .over {
    position: absolute;
    left: 12px;
    /* Clear of the picture's own row of buttons. */
    bottom: 64px;
    max-width: 60%;
    display: grid;
    gap: 6px;
    justify-items: start;
    pointer-events: none;
  }
  .beside {
    min-height: 32px;
    padding: 4px 10px;
    font: inherit;
    font-size: 13px;
    color: var(--sse-ink);
    background: var(--sse-ground-raised);
    border: 1px solid var(--sse-ink-muted);
    border-radius: var(--sse-radius, 4px);
    pointer-events: auto;
    cursor: pointer;
  }
  .sent-note {
    margin: 0;
    padding: 4px 8px;
    font-size: 12px;
    color: var(--sse-ink-muted);
    background: var(--sse-ground-raised);
    border-radius: var(--sse-radius, 4px);
  }
</style>
