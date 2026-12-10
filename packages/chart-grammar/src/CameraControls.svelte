<!-- The camera (ui-contract camera.ts; Alex, 9 Dec 2026: "make them LOOK like camera controls", "we see the sliders
     adjust to show the best view"; "human eye... auto... manual"). Human eye, Auto or Manual; the shutter time on a camera's own steps; compensation in thirds of
     a stop; the iris and sensitivity, held, said as a camera's top plate says them; the focal length where the view
     knows its field. Human eye draws as the eye's numbers say (camera.ts HUMAN_EYE); its plate gives the pupil and the
     dial the time a camera would need for the same picture. In Auto and Human eye the shutter moves by itself to what the meter picked (the view's `metered`), and touching
     it takes the camera to Manual at that time; compensation is Auto's. Presentation only, kept in the view (and so in a
     postcard). -->
<script lang="ts">
  import Segmented from "./Segmented.svelte";
  import { CAMERA_F, CAMERA_ISO, CAMERA_MODES, CAMERA_MODE_WORDS, COMP_STEPS, HUMAN_EYE, SHUTTER_STEPS, compWords, fWords, focalForFov, isoWords, nearestShutter, pupilFor, settingsFor, shutterInUse, shutterWords, type CameraMetered, type CameraSetting, type ViewChoice } from "../../ui-contract/src/index.ts";

  let { choice, set, metered = null, onchange }: { choice: ViewChoice; set: CameraSetting; metered?: CameraMetered | null; onchange: (c: ViewChoice) => void } = $props();

  const auto_s = $derived(metered?.auto_s ?? null);
  // The time the frame is drawn at, on the nearest step: Auto's (metered, then compensated) or Manual's own.
  const inUse = $derived(shutterInUse(set, auto_s, metered?.eye_scale));
  const shutterAt = $derived(inUse ? SHUTTER_STEPS.indexOf(nearestShutter(inUse)) : SHUTTER_STEPS.indexOf(nearestShutter(1 / 125)));
  const compAt = $derived(Math.max(0, COMP_STEPS.findIndex((x) => Math.abs(x - set.comp_ev) < 1e-6)));
  // Manual against the meter: how far the chosen time is from what Auto would pick (a camera's meter needle).
  const off = $derived(set.mode === "manual" && auto_s ? Math.log2(set.shutter_s / auto_s) : null);
  const focal = $derived(metered?.fov_deg ? Math.round(focalForFov(metered.fov_deg)) : null);
  const modes = CAMERA_MODES.map((m) => ({ value: m, label: CAMERA_MODE_WORDS[m] }));
  const pickMode = (m: string) => {
    const { camera: _c, shutter_s: _s, ...rest } = choice;
    if (m === "auto") onchange(rest);
    else if (m === "eye") onchange({ ...rest, camera: "eye" });
    else onchange({ ...rest, camera: "manual", shutter_s: SHUTTER_STEPS[shutterAt]! });
  };
  // What the camera is set to for that time (the magical camera's honest numbers: past 30 s the sensitivity rises,
  // under 1/8000 s the iris closes; Manual is a real camera's shutter at f/8, ISO 100).
  const said = $derived(set.mode === "manual" ? { shutter_s: set.shutter_s, f: CAMERA_F, iso: CAMERA_ISO } : settingsFor(inUse ?? SHUTTER_STEPS[shutterAt]!));
  // The eye's pupil for the scene the meter read, and the f-number it makes with the eye's focal length.
  const pupil = $derived(metered?.La_cd ? pupilFor(metered.La_cd, HUMAN_EYE) : null);
  const pickShutter = (i: number) => onchange({ ...choice, camera: "manual", shutter_s: SHUTTER_STEPS[i]! });
  const pickComp = (i: number) => {
    const ev = COMP_STEPS[i]!;
    const { ev: _e, ...rest } = choice;
    onchange(ev === 0 ? rest : { ...rest, ev });
  };
</script>

<fieldset class="camera" data-camera={set.mode} data-shutter={inUse ?? ""} data-comp={set.comp_ev}>
  <legend class="k">Camera</legend>
  <Segmented label="Camera" value={set.mode} options={modes} onchange={pickMode} />
  <label class="dial" class:auto={set.mode !== "manual"} title={set.mode === "manual" ? "The shutter time you chose" : set.mode === "eye" ? "The shutter time a camera would need for what the eye sees. Move it to take the camera to Manual." : "The shutter time the meter picked. Move it to take the camera to Manual."}>
    <span class="k">Shutter</span>
    <input type="range" min="0" max={SHUTTER_STEPS.length - 1} step="1" value={shutterAt} aria-label="Shutter time" aria-valuetext={shutterWords(SHUTTER_STEPS[shutterAt])} data-shutter-dial oninput={(e) => pickShutter(Number((e.currentTarget as HTMLInputElement).value))} />
    <output data-shutter-said>{shutterWords(said.shutter_s)}</output>
  </label>
  <label class="dial" class:quiet={set.mode !== "auto"} title={set.mode !== "auto" ? "Compensation moves Auto's choice; the eye and Manual set their own" : "Brighter or darker than the meter's choice, in thirds of a stop"}>
    <span class="k">Comp</span>
    <input type="range" min="0" max={COMP_STEPS.length - 1} step="1" value={compAt} aria-label="Exposure compensation" aria-valuetext={compWords(set.comp_ev)} data-comp-dial disabled={set.mode !== "auto"} oninput={(e) => pickComp(Number((e.currentTarget as HTMLInputElement).value))} />
    <output>{compWords(set.comp_ev)}</output>
  </label>
  <p class="plate" data-camera-plate>
    {#if set.mode === "eye"}{HUMAN_EYE.name}{pupil ? ` · pupil ${Math.round(pupil)} mm · f/${Math.round(HUMAN_EYE.focal_mm / pupil)}` : ""}{:else}{fWords(said.f)} · {isoWords(said.iso)}{focal ? ` · ${focal} mm` : ""}{off !== null ? ` · meter ${compWords(Math.round(off * 3) / 3)}` : ""}{/if}
  </p>
</fieldset>

<style>
  .camera {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 10px;
    align-items: center;
    margin: 0;
    padding: 6px 0 0;
    border: 0;
    border-top: var(--sse-line) solid var(--sse-rule, var(--sse-ink-muted));
    min-width: 230px;
  }
  .camera > legend {
    padding: 0;
  }
  .camera > :global(.seg) {
    grid-column: 1 / -1;
    justify-self: start;
    background: var(--sse-ground-raised);
  }
  .camera > :global(.seg button) {
    height: 26px;
    padding: 0 10px;
    font-size: 12px;
  }
  .k {
    font-family: var(--sse-font-body);
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .dial {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: 52px 1fr 64px;
    align-items: center;
    gap: 8px;
  }
  .dial input {
    width: 100%;
    accent-color: var(--sse-ink);
  }
  .dial output {
    font-family: var(--sse-font-mono, monospace);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  /* Auto's dial is the meter's: it moves by itself, drawn lighter until a hand takes it. */
  .dial.auto input {
    opacity: 0.7;
  }
  .dial.quiet {
    opacity: 0.55;
  }
  .plate {
    grid-column: 1 / -1;
    margin: 0;
    font-family: var(--sse-font-mono, monospace);
    font-size: 11px;
    color: var(--sse-ink-muted);
  }
</style>
