<!-- The camera bar (CB1; Alex 10 to 11 Dec 2026, the mock-up "Camera controls with shutter", Desk A): one bar and one
     shutter on every view, at every level from galactic filament to ground rocks, in True, Wireframe and Chart ("this
     same system is used from galactic filament to ground rocks on true wireframe and chart"). The round shutter takes a
     postcard, the only way to keep a view; the bar itself is never on the picture.
     - True is a camera: Human eye, Auto or Manual; click-stop dials for the shutter, compensation (Manual: what the
       meter says) and the lens in mm; the plate (f-number, ISO, mm, degrees across); the sensor, stepped along the
       spectrum from X-ray to Radio, its name opening the sensor panel. Auto opens small, the shutter and a line of what
       it would take, with More and Less.
     - Small is quiet (Alex 15 Dec 2026: "a bit big and prominent on every page - a bit more subtle"): a slim, faint pill
       that comes up to full strength under the pointer or the keyboard, the line of what it would take shown only then,
       above the pill, so nothing moves.
     - Wireframe and 3D are drawings: no exposure to set, so the lens, the HUD list and the shutter.
     - A Chart is a diagram centred on its level: the shutter alone, a postcard of it being the way back.
     - When the picture is brighter than an eye would see it, a note says by how much, with "See as the eye".
     - A seat's screen may leave any part off (`seat.parts`); a seat with no sensors never sees the sensor.
     Every number comes from ui-contract camera.ts and camera-bar.ts; presentation only, kept in the view (and so in a
     postcard). -->
<script lang="ts">
  import Segmented from "./Segmented.svelte";
  import ClickDial from "./ClickDial.svelte";
  import SensorPanel from "./SensorPanel.svelte";
  import HudFields from "./HudFields.svelte";
  import { opensFrom } from "./motion.ts";
  import { CAMERA_FILTERS, FILTER_AMOUNTS, CONTRAST_STEPS, contrastWords, CAMERA_F, CAMERA_ISO, CAMERA_MODES, CAMERA_MODE_WORDS, COMP_STEPS, HUMAN_EYE, LENS_STOPS_MM, SHUTTER_STEPS, barKind, barOpens, barWord, compWords, drawingSays, exposureRows, fWords, focalForFov, isoWords, lensStops, longNote, multiNote, nearestShutter, nearestStop, partsFor, pupilFor, longTimeWords, sensorName, sensorStep, settingsFor, shutterInUse, shutterStops, shutterWords, stopsOverEye, viewOptions, withLens, type BandLimits, type BarSize, type CameraMetered, type CameraPart, type DialStop, type Level, hudBoxOffered, lensBand, type ViewChoice, type ViewControlsSpec } from "../../ui-contract/src/index.ts";

  let {
    spec,
    choice,
    onchange,
    metered = null,
    limits = {},
    seat = null,
    zoom = null,
    onzoom,
    ontake,
    onblend,
    opens = "up",
    hud = true,
    level = null,
  }: {
    spec: ViewControlsSpec;
    choice: ViewChoice;
    onchange: (c: ViewChoice) => void;
    /** What the view's camera meter last read (camera.ts), so the dials show the values in use. */
    metered?: CameraMetered | null;
    limits?: BandLimits;
    /** A player's seat: the parts its screen shows and how many sensors it carries. Null: the GM's screen, every part. */
    seat?: { parts?: readonly CameraPart[]; sensors?: number } | null;
    /** The focal length the view draws at, mm, where it has a zoom; with `onzoom`, the lens dial turns it. */
    zoom?: { mm: number } | null;
    onzoom?: (mm: number) => void;
    /** Take a postcard of the view as it is. Left out: no shutter (a postcard's own controls). */
    ontake?: () => string | null | void;
    /** Open the Workshop's Sensors maker (CB3): a new blend from a lens, or a blend of the viewer's own to edit. Left
     * out, or on a player's seat: the sensor panel offers no maker. */
    onblend?: (ask: { from: string; edit: boolean }) => void;
    /** Which way its boxes open: up from a bar at the foot of the view, down from one at its head. */
    opens?: "up" | "down";
    /** Whether the bar carries the HUD box. The one frame puts the HUD on its own chip (design 19.2.3), so it says false. */
    hud?: boolean;
    /** The level in view, whose elements the HUD box lists (hud.ts). */
    level?: Level | null;
  } = $props();

  const o = $derived(viewOptions(spec, choice, limits));
  const kind = $derived(barKind(o.shown.style));
  const parts = $derived(partsFor(kind, seat));
  // The HUD list shows where it has something to switch: the HUD, the view's own elements, the field or the sky.
  const hudOffered = $derived(hud && hudBoxOffered(spec, o));
  const has = (p: CameraPart) => parts.has(p) && (p !== "shutter" || !!ontake) && (p !== "hud" || hudOffered);
  const set = $derived(o.shown.camera);
  // A bar with nothing to offer here (a ship's plans in a drawing, no zoom, no HUD, no shutter) is not drawn at all.
  const shows = $derived(has("shutter") || has("hud") || kind === "camera" || (kind === "drawing" && has("lens") && (zoom?.mm ?? metered?.fov_deg) != null));
  // Small in Auto, every dial once the viewer sets the camera by hand; More and Less change it for this view.
  let sized = $state<BarSize | null>(null);
  const size = $derived(kind === "chart" ? "small" : (sized ?? barOpens(set.mode)));

  // ---- The camera's numbers (as CameraControls had them, LT6 and LT2) ----
  const auto_s = $derived(metered?.auto_s ?? null);
  const inUse = $derived(shutterInUse(set, auto_s, metered?.eye_scale));
  const shutterAt = $derived(SHUTTER_STEPS.indexOf(nearestShutter(inUse ?? 1 / 125)));
  const compAt = $derived(Math.max(0, COMP_STEPS.findIndex((x) => Math.abs(x - set.comp_ev) < 1e-6)));
  const off = $derived(set.mode === "manual" && auto_s ? Math.log2(set.shutter_s / auto_s) : null);
  // What the camera is set to for that time: past 30 s the sensitivity rises, under 1/8000 s the iris closes (LT2).
  const said = $derived(set.mode === "manual" ? { shutter_s: set.shutter_s, f: CAMERA_F, iso: CAMERA_ISO } : settingsFor(inUse ?? SHUTTER_STEPS[shutterAt]!));
  const pupil = $derived(metered?.La_cd ? pupilFor(metered.La_cd, HUMAN_EYE) : null);
  const mm = $derived(zoom?.mm ?? (metered?.fov_deg ? Math.round(focalForFov(metered.fov_deg)) : null));
  const plate = $derived(set.mode === "eye" ? `${HUMAN_EYE.name}${pupil ? ` · pupil ${Math.round(pupil)} mm · f/${Math.round(HUMAN_EYE.focal_mm / pupil)}` : ""}` : `${fWords(said.f)} · ${isoWords(said.iso)}${mm ? ` · ${mm} mm` : ""}${off !== null ? ` · meter ${compWords(Math.round(off * 3) / 3)}` : ""}`);
  const SHUTTERS = shutterStops(shutterWords);
  const COMPS: DialStop<number>[] = COMP_STEPS.map((ev) => ({ value: ev, label: compWords(ev).replace(/ EV$/, "") }));
  const LENSES = lensStops();
  // Manual's compensation dial reads the meter: how far the chosen time is from what Auto would pick.
  const meterAt = $derived(off === null ? 18 : Math.max(0, Math.min(COMP_STEPS.length - 1, Math.round(off * 3) + 18)));

  const modes = $derived([...CAMERA_MODES, ...(spec.multi ? (["multi"] as const) : [])].map((m) => ({ value: m, label: CAMERA_MODE_WORDS[m] })));
  const pickMode = (m: string) => {
    const { camera: _c, shutter_s: _s, ...rest } = choice;
    sized = null;
    if (m === "auto") onchange(rest);
    else if (m === "eye" || m === "multi") onchange({ ...rest, camera: m });
    else onchange({ ...rest, camera: "manual", shutter_s: SHUTTER_STEPS[shutterAt]! });
  };
  const pickShutter = (i: number) => ((sized = "more"), onchange({ ...choice, camera: "manual", shutter_s: SHUTTER_STEPS[i]! }));
  const pickComp = (i: number) => {
    const ev = COMP_STEPS[i]!;
    const { ev: _e, ...rest } = choice;
    onchange(ev === 0 ? rest : { ...rest, ev });
  };
  // The contrast wheel: an enhancement the viewer turns by hand (camera-filters.ts), Natural until then.
  const CONTRASTS: DialStop<number>[] = CONTRAST_STEPS.map((x) => ({ value: x, label: contrastWords(x) }));
  const pickContrast = (i: number) => {
    const { contrast: _c, ...rest } = choice;
    onchange(CONTRAST_STEPS[i] ? { ...rest, contrast: CONTRAST_STEPS[i]! } : rest);
  };
  // The filters: looks for the finished picture, one tap each, and how strongly the one in use is laid on.
  const pickFilter = (id: string | null) => {
    const { filter: _f, filterAmount: _a, ...rest } = choice;
    onchange(id ? { ...rest, filter: id } : rest);
  };
  const pickAmount = (x: number) => {
    const { filterAmount: _a, ...rest } = choice;
    onchange(x === 1 ? rest : { ...rest, filterAmount: x });
  };
  const toEye = () => {
    const { camera: _c, shutter_s: _s, ...rest } = choice;
    onchange({ ...rest, camera: "eye" });
  };
  const over = $derived(kind === "camera" ? stopsOverEye(set, metered) : null);
  // A composite says what it is before how bright it is.
  const long = $derived(multiNote(set, metered, choice.hidden) ?? longNote(over));
  const exposures = $derived(exposureRows(set, metered));
  const shownIn = (id: string) => !choice.hidden?.includes(id);
  const flip = (id: string) => {
    const { hidden: was = [], ...rest } = choice;
    const now = was.includes(id) ? was.filter((x) => x !== id) : [...was, id];
    onchange(now.length ? { ...rest, hidden: now } : rest);
  };

  // ---- The sensor: one stepper along the spectrum, its name opening the panel ----
  const prev = $derived(set.mode === "eye" ? null : sensorStep(o.lens, -1, o.lensOk));
  const next = $derived(set.mode === "eye" ? null : sensorStep(o.lens, 1, o.lensOk));
  const stepTo = (id: string | null) => id && onchange(withLens(choice, id, undefined, lensBand(o.lens) === "visible" ? spec : undefined));
  const sensorWord = $derived(o.fieldOn ? "Magnetic field" : sensorName(o.lens));

  // ---- What the postcard would carry, said in one line ----
  const shot = $derived(kind === "chart" ? "Chart, centred as shown" : kind === "drawing" ? `${mm ? `${mm} mm · ` : ""}${barWord(kind, o.shown.style, set.mode)}` : [shutterWords(said.shutter_s), set.mode === "eye" ? HUMAN_EYE.name : `${fWords(said.f)} · ${isoWords(said.iso)}`, mm ? `${mm} mm` : null, o.lens.id === "eye" ? null : sensorWord, o.enhanced].filter(Boolean).join(" · "));

  // ---- Boxes that open from the bar: the sensor panel, the HUD list. A choice of band closes the panel, as a menu does;
  // a press off a box or Escape closes it. ----
  let box = $state<"sensor" | "hud" | "exposures" | "filter" | null>(null);
  let barEl = $state<HTMLDivElement | null>(null);
  let opener = $state<HTMLButtonElement | null>(null);
  // A box opens the way the caller asked. One asked to open up goes down instead when there is too little room above
  // and more below (a phone puts the Stage's bar at the top of the screen). Down stays down: a bar inside a card or a
  // panel scrolls with it, and up would open behind what sits above it.
  const BOX_ROOM_PX = 320;
  let way = $state<"up" | "down" | null>(null);
  const toggle = (b: "sensor" | "hud" | "exposures" | "filter", e: MouseEvent) => {
    opener = e.currentTarget as HTMLButtonElement;
    const r = barEl?.getBoundingClientRect();
    const room = r ? { up: r.top, down: window.innerHeight - r.bottom } : null;
    way = opens === "up" && room && room.up < BOX_ROOM_PX && room.down > room.up ? "down" : opens;
    box = box === b ? null : b;
  };
  $effect(() => {
    if (!box) return;
    const away = (e: PointerEvent) => {
      if (barEl && !barEl.contains(e.target as Node)) box = null;
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      box = null;
      opener?.focus();
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc, true);
    };
  });

  // ---- The shutter ----
  let flash = $state<{ shot: string; why: string | null } | null>(null);
  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  function take() {
    const why = ontake?.() ?? null;
    flash = { shot, why: why || null };
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => (flash = null), why ? 4000 : 2200);
  }
  $effect(() => () => clearTimeout(flashTimer));
</script>

{#if shows}
<div class="cbar" class:down={(way ?? opens) === "down"} bind:this={barEl} data-camera-bar={kind} data-bar-size={size} data-camera={set.mode} data-shutter={inUse ?? ""} data-comp={set.comp_ev} data-sensor={o.lens.id}>
  {#if long && has("exposure")}
    <div class="long" role="status" data-long-note data-over-eye={Math.round(over ?? 0)}>
      <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" stroke-width="1.5" /><circle cx="10" cy="10" r={Math.min(7.5, 2 + (over ?? 0) / 3)} fill="currentColor" opacity="0.4" /></svg>
      <span>{long}</span>
      {#if exposures.length}
        <button type="button" aria-expanded={box === "exposures"} title="Each exposure in this picture, and what it was for" onclick={(e) => toggle("exposures", e)} data-exposures-open>Exposures ▾</button>
      {/if}
      <button type="button" onclick={toEye} title="See the picture as a human eye would, adapted to this light" data-see-as-eye>See as the eye</button>
    </div>
  {/if}
  {#if flash}
    <div class="flash" role="status" data-postcard-taken><b>{flash.why ? "No postcard" : "Postcard kept"}</b><span>{flash.why ?? flash.shot}</span></div>
  {/if}
  {#if box === "sensor"}
    <div class="pop" use:opensFrom={() => opener} data-sensor-box>
      <SensorPanel {spec} {choice} {onchange} {limits} lens={o.lens} onpicked={(b) => b !== "composite" && (box = null)} onblend={onblend && !seat ? (a) => ((box = null), onblend(a)) : undefined} />
      {#if o.reliefOn}
        <div class="relief">
          <span class="k">Relief</span>
          <Segmented label="Relief" value={String(o.shown.relief)} options={o.reliefs} onchange={(v: string) => onchange({ ...choice, relief: Number(v) })} />
        </div>
      {/if}
    </div>
  {:else if box === "hud"}
    <div class="pop hud" use:opensFrom={() => opener}>
      <p class="pk">On the postcard</p>
      <HudFields {spec} {choice} {onchange} {limits} {level} />
    </div>
  {:else if box === "filter" && o.gradeOn}
    <div class="pop filters" use:opensFrom={() => opener} data-filter-box>
      <p class="pk">Filters</p>
      <div class="looks" role="group" aria-label="Filter">
        <button type="button" aria-pressed={!o.filter} title="The picture as the light is" onclick={() => pickFilter(null)} data-filter="none">None</button>
        {#each CAMERA_FILTERS as f (f.id)}
          <button type="button" aria-pressed={o.filter?.id === f.id} title={f.says} onclick={() => pickFilter(f.id)} data-filter={f.id}>{f.name}</button>
        {/each}
      </div>
      <div class="amount">
        <p class="why" data-filter-says>{o.filter ? `${o.filter.says}.` : "A filter changes the finished picture, and its postcard says so. For real light, band by band, use the Sensor."}</p>
        {#if o.filter}<Segmented label="Filter strength" value={String(o.filterAmount)} options={FILTER_AMOUNTS.map((x) => ({ value: String(x), label: `${Math.round(x * 100)}%` }))} onchange={(v: string) => pickAmount(Number(v))} />{/if}
      </div>
    </div>
  {:else if box === "exposures" && exposures.length}
    <div class="pop exposures" use:opensFrom={() => opener} data-exposures-box>
      <p class="pk">Exposures in this picture</p>
      {#each exposures as x (x.id)}
        <button type="button" class="exp" role="switch" aria-checked={shownIn(x.id)} title={shownIn(x.id) ? "Press to leave it out of the picture" : "Press to put it back"} onclick={() => flip(x.id)} data-exposure={x.id}>
          <strong>{x.what}<i>{shownIn(x.id) ? "On" : "Off"}</i></strong>
          <span class="set">{longTimeWords(x.shutter_s)} · {fWords(x.f)} · {isoWords(x.iso)}</span>
          <span>{x.says.charAt(0).toUpperCase() + x.says.slice(1)}</span>
          <span data-exposure-telescope>{x.telescope}</span>
        </button>
      {/each}
      <p class="why">Press one to turn it off or on. Laid into one picture, which no one photograph could do. The telescope is the least that would catch it in one night, were it 30 million light years from us.</p>
    </div>
  {/if}

  <div class="body" class:quiet={size === "small"} class:held={!!box} role="group" aria-label="Camera">
    {#if kind !== "chart"}
      {#if size === "small"}
        <div class="small">
          <button type="button" class="mode" onclick={() => (sized = "more")} title="Show every dial" aria-label="{barWord(kind, o.shown.style, set.mode)}: show every camera control" data-bar-more>{barWord(kind, o.shown.style, set.mode)}</button>
          {#if o.enhanced && kind === "camera"}<span class="enhanced" role="status" title={o.enhanced} data-enhanced-note>Enhanced</span>{/if}
          <span class="shot" data-bar-shot>{shot}</span>
        </div>
      {:else}
        <div class="full">
          <div class="row">
            {#if kind === "camera" && has("mode")}
              <Segmented label="Camera" value={set.mode} options={modes} onchange={pickMode} />
            {/if}
            {#if kind === "camera" && has("exposure")}<span class="plate" data-camera-plate>{plate}</span>{/if}
            {#if kind === "camera" && has("sensor")}
              <div class="sensor" data-sensor-stepper>
                <button type="button" class="step" aria-label="Shorter waves" disabled={!prev} onclick={() => stepTo(prev)} data-sensor-prev>‹</button>
                <button type="button" class="name" aria-expanded={box === "sensor"} title={set.mode === "eye" ? "Human eye sees visible light. Open the sensor panel" : "Open the sensor panel: the whole spectrum, single bands and blends"} onclick={(e) => toggle("sensor", e)} data-sensor-open><small>Sensor ▾</small>{sensorWord}</button>
                <button type="button" class="step" aria-label="Longer waves" disabled={!next} onclick={() => stepTo(next)} data-sensor-next>›</button>
              </div>
            {/if}
            {#if kind === "camera" && has("exposure") && spec.grade}
              <div class="sensor">
                <button type="button" class="name filter" aria-expanded={box === "filter"} disabled={!o.gradeOn} title={o.gradeOn ? "Looks for the finished picture: an enhancement" : "Not with this picture"} onclick={(e) => toggle("filter", e)} data-filter-open><small>Filter ▾</small>{o.filter?.name ?? "None"}</button>
              </div>
            {/if}
            {#if kind === "drawing"}<span class="says">{drawingSays(o.shown.style)}</span>{/if}
          </div>
          <div class="row">
            {#if kind === "camera" && has("exposure")}
              <ClickDial label="Shutter" note={set.mode === "auto" || set.mode === "multi" ? "A · the meter picks" : set.mode === "eye" ? "what a camera would need" : "yours"} stops={SHUTTERS} at={shutterAt} quiet={set.mode !== "manual"} onpick={pickShutter} hook="shutter" />
              {#if set.mode === "manual"}
                <ClickDial label="Meter says" stops={COMPS} at={meterAt} disabled onpick={() => {}} hook="meter" span={1} />
              {:else}
                <ClickDial label="Compensation" stops={COMPS} at={compAt} disabled={set.mode === "eye"} onpick={pickComp} hook="comp" span={1} />
              {/if}
              {#if spec.grade}
                <ClickDial label="Contrast" note={o.contrast ? "Back to natural" : "an enhancement"} onnote={o.contrast ? () => pickContrast(0) : undefined} stops={CONTRASTS} at={CONTRAST_STEPS.indexOf(o.contrast)} quiet={!o.contrast} disabled={!o.gradeOn} onpick={pickContrast} hook="contrast" span={1} />
              {/if}
            {/if}
            {#if has("lens") && mm !== null}
              <ClickDial label="Lens, mm" note={LENS_STOPS_MM.includes(mm) ? "" : `${mm} mm`} stops={LENSES} at={nearestStop(LENS_STOPS_MM, mm)} disabled={!onzoom} onpick={(i) => onzoom?.(LENS_STOPS_MM[i]!)} hook="lens" span={1} />
            {/if}
          </div>
        </div>
      {/if}
      <div class="sides" class:stack={size !== "small"}>
        {#if has("hud")}<button type="button" class="side" aria-expanded={box === "hud"} title="What is drawn over the picture, and so on the postcard" onclick={(e) => toggle("hud", e)} data-bar-hud>HUD ▾</button>{/if}
        <button type="button" class="side" aria-label={size === "small" ? "More camera controls" : "Fewer camera controls"} onclick={() => ((sized = size === "small" ? "more" : "small"), (box = null))} data-bar-size-toggle>{size === "small" ? "More" : "Less"}</button>
      </div>
    {/if}
    {#if kind === "chart" && has("hud")}<button type="button" class="side" aria-expanded={box === "hud"} title="What is drawn over the chart, and so on the postcard" onclick={(e) => toggle("hud", e)} data-bar-hud>HUD ▾</button>{/if}
    {#if has("shutter")}
      <button type="button" class="shutter" aria-label="Take a postcard" title="Take a postcard of this view: where, how, when and in what light. Controls are never on it." onclick={take} data-shutter-button>
        <span><svg aria-hidden="true" width={size === "small" ? 18 : 22} height={size === "small" ? 18 : 22} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="9.5" /><path d="M12 2.5l4.6 8M21.3 10.2h-9.2M19.4 18l-4.6-8M12 21.5l-4.6-8M2.7 13.8h9.2M4.6 6l4.6 8" /></svg></span>
      </button>
    {/if}
  </div>
</div>
{/if}

<style>
  .cbar {
    --cb-ground: rgba(24, 23, 21, 0.86);
    --cb-ink: #f4f1e8;
    --cb-muted: #b9b4a6;
    --cb-rule: #4a473f;
    --cb-well: rgba(0, 0, 0, 0.35);
    --cb-accent: #ff8a63;
    --cb-beyond: #f0b24a;
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    font-family: var(--sse-font-body);
    color: var(--cb-ink);
  }
  .cbar.down {
    flex-direction: column-reverse;
  }
  .body {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px;
    background: var(--cb-ground);
    border: 1px solid var(--cb-rule);
    border-radius: 10px;
    backdrop-filter: blur(4px);
    transition: opacity 160ms ease-out;
  }
  /* Small is the quiet bar: a slim pill, faint over the picture until the pointer or the keyboard comes to it. */
  .body.quiet {
    gap: 4px;
    padding: 3px 3px 3px 4px;
    background: rgba(24, 23, 21, 0.55);
    border-color: rgba(244, 241, 232, 0.12);
    border-radius: 999px;
    opacity: 0.62;
  }
  .body.quiet:hover,
  .body.quiet:focus-within,
  .body.quiet.held {
    opacity: 1;
  }
  .small {
    display: flex;
    align-items: center;
  }
  .mode {
    height: 26px;
    padding: 0 10px;
    border: 0;
    border-radius: 999px;
    background: none;
    color: var(--cb-ink);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .mode:hover {
    background: rgba(244, 241, 232, 0.1);
  }
  /* What the postcard would carry: said above the pill while the pointer is on it, so the bar keeps its size. */
  .quiet .shot {
    position: absolute;
    /* From the pill's right edge: the pill stands at the page's own edge (UF7), and words centred on it ran past that
       edge, where a focus could slide the whole page across after them. */
    right: 0;
    bottom: calc(100% + 6px);
    padding: 3px 8px;
    border-radius: 4px;
    background: var(--cb-ground);
    color: var(--cb-muted);
    font-size: 11px;
    white-space: nowrap;
    opacity: 0;
    transform: translateY(2px);
    transition: opacity 160ms ease-out, transform 160ms ease-out;
    pointer-events: none;
  }
  .quiet:hover .shot,
  .quiet:focus-within .shot {
    opacity: 1;
    transform: translateY(0);
  }
  .down .quiet .shot {
    bottom: auto;
    top: calc(100% + 6px);
  }
  /* With the long-exposure note beside the pill, the postcard's words go past it rather than over it (the note is
     32 px tall, 8 px from the pill). */
  .cbar:has(> .long) .quiet .shot {
    bottom: calc(100% + 46px);
  }
  .cbar.down:has(> .long) .quiet .shot {
    bottom: auto;
    top: calc(100% + 46px);
  }
  .shot,
  .plate {
    font-family: var(--sse-font-mono, monospace);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .full {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  .row :global(.seg) {
    background: transparent;
    border-color: var(--cb-rule);
  }
  .row :global(.seg button) {
    height: 28px;
    padding: 0 10px;
    font-size: 12px;
    color: var(--cb-muted);
  }
  .row :global(.seg button[aria-pressed="true"]) {
    background: var(--cb-ink);
    color: #1c1b19;
  }
  .row :global(.seg button + button) {
    border-left-color: var(--cb-rule);
  }
  .says {
    font-size: 12.5px;
    color: var(--cb-muted);
  }
  .sensor {
    display: flex;
    align-items: center;
    border: 1px solid var(--cb-rule);
    border-radius: 4px;
  }
  .step {
    width: 26px;
    height: 32px;
    border: 0;
    background: none;
    color: var(--cb-ink);
    font-size: 15px;
    cursor: pointer;
  }
  .step:disabled {
    opacity: 0.3;
    cursor: default;
  }
  .name {
    min-width: 104px;
    border: 0;
    background: none;
    color: var(--cb-ink);
    font: inherit;
    font-size: 12.5px;
    line-height: 1.15;
    cursor: pointer;
  }
  .name.filter {
    min-width: 96px;
    height: 32px;
  }
  .name:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .name small {
    display: block;
    font-size: 9px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--cb-muted);
  }
  .sides {
    display: flex;
    gap: 6px;
  }
  .sides.stack {
    flex-direction: column;
  }
  .sides.stack .side {
    height: 28px;
  }
  .side {
    height: 34px;
    padding: 0 10px;
    border: 1px solid var(--cb-rule);
    border-radius: 4px;
    background: none;
    color: var(--cb-ink);
    font: inherit;
    font-size: 12.5px;
    white-space: nowrap;
    cursor: pointer;
  }
  .side[aria-expanded="true"] {
    background: var(--cb-ink);
    color: #1c1b19;
  }
  .quiet .side {
    height: 26px;
    padding: 0 8px;
    border: 0;
    border-radius: 999px;
    color: var(--cb-muted);
    font-size: 11.5px;
  }
  .quiet .side:hover {
    background: rgba(244, 241, 232, 0.1);
    color: var(--cb-ink);
  }
  .shutter {
    width: 44px;
    height: 44px;
    flex: none;
    padding: 3px;
    border-radius: 50%;
    border: 2px solid var(--cb-ink);
    background: transparent;
    display: flex;
    cursor: pointer;
  }
  .shutter > span {
    flex: 1;
    border-radius: 50%;
    background: var(--cb-ink);
    color: #1c1b19;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .quiet .shutter {
    width: 32px;
    height: 32px;
    padding: 2px;
    border-width: 1.5px;
  }
  .shutter:hover > span {
    background: #fff;
  }
  .shutter:active > span {
    transform: scale(0.94);
  }
  .enhanced {
    padding-right: 6px;
    font-size: 12px;
    color: var(--cb-beyond);
  }
  .long {
    display: flex;
    align-items: center;
    box-sizing: border-box;
    height: 32px;
    gap: 8px;
    padding-left: 10px;
    background: var(--cb-ground);
    border: 1px solid var(--cb-beyond);
    border-radius: 4px;
    font-size: 12.5px;
    color: var(--cb-beyond);
  }
  .long button {
    height: 30px;
    white-space: nowrap;
    padding: 0 10px;
    border: 0;
    border-left: 1px solid var(--cb-beyond);
    background: none;
    color: var(--cb-ink);
    font: inherit;
    font-size: 12.5px;
    cursor: pointer;
  }
  .flash {
    display: flex;
    flex-direction: column;
    padding: 6px 12px;
    background: var(--sse-ground);
    color: var(--sse-ink);
    border: var(--sse-line) solid var(--sse-ink);
    font-size: 12.5px;
  }
  .flash span {
    font-family: var(--sse-font-mono, monospace);
    font-size: 11.5px;
  }
  .pop {
    position: absolute;
    bottom: calc(100% + 8px);
    z-index: 7;
    color: var(--sse-ink);
  }
  /* Down from a bar inside a card or a panel, a box starts at the bar's left edge: the quiet bar is narrower than its
     boxes, and one centred on it would hang off the card's left side. */
  .down .pop {
    bottom: auto;
    top: calc(100% + 8px);
    left: 0;
  }
  .pop.hud {
    width: 260px;
    padding: 12px 14px;
    background: var(--sse-ground);
    border: var(--sse-line) solid var(--sse-ink);
    box-shadow: 4px 4px 0 var(--sse-ink);
  }
  /* Wide and low, so the picture it changes stays in sight above it. */
  .pop.filters {
    width: 600px;
    max-width: calc(100vw - 32px);
    box-sizing: border-box;
    padding: 12px 14px;
    background: var(--sse-ground);
    border: var(--sse-line) solid var(--sse-ink);
    box-shadow: 4px 4px 0 var(--sse-ink);
    font-size: 13px;
  }
  .looks {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
    gap: 6px;
  }
  .amount {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 40px;
    margin-top: 8px;
  }
  .looks button {
    min-height: 34px;
    border: 1px solid var(--sse-ink);
    background: none;
    color: var(--sse-ink);
    font: inherit;
    cursor: pointer;
  }
  .looks button[aria-pressed="true"] {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .pop.exposures {
    width: 290px;
    max-width: calc(100vw - 32px);
    box-sizing: border-box;
    padding: 12px 14px;
    background: var(--sse-ground);
    border: var(--sse-line) solid var(--sse-ink);
    box-shadow: 4px 4px 0 var(--sse-ink);
    font-size: 13px;
  }
  /* Up from the bar, the box clears the note it opened from. */
  .cbar:not(.down) .pop.exposures {
    bottom: calc(100% + 46px);
  }
  .down .pop.exposures {
    top: calc(100% + 46px);
  }
  .exp {
    display: flex;
    flex-direction: column;
    width: 100%;
    min-height: 44px;
    margin: 0 0 6px;
    padding: 6px 8px;
    border: 1px solid var(--sse-ink);
    background: none;
    color: var(--sse-ink);
    font: inherit;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }
  .exp:focus-visible {
    outline: 2px solid var(--sse-accent);
    outline-offset: 1px;
  }
  .exp strong {
    display: flex;
    justify-content: space-between;
    font-size: 13px;
  }
  .exp i {
    font-style: normal;
    font-weight: 400;
  }
  .exp[aria-checked="false"] {
    border-style: dashed;
    color: var(--sse-ink-muted);
  }
  .exp .set {
    font-family: var(--sse-font-mono, monospace);
    font-variant-numeric: tabular-nums;
  }
  .exposures .why,
  .filters .why {
    margin: 0;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .pk,
  .k {
    margin: 0 0 6px;
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .relief {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 6px;
    padding: 8px 14px;
    background: var(--sse-ground);
    border: var(--sse-line) solid var(--sse-ink);
  }
  .relief .k {
    margin: 0;
  }
  /* With no pointer to come to it (a phone, a tablet), the quiet bar stays at full strength. */
  @media (hover: none) {
    .body.quiet {
      opacity: 1;
    }
  }
  @media (max-width: 760px) {
    .body {
      flex-wrap: wrap;
      justify-content: center;
    }
    .shot {
      white-space: normal;
    }
    /* A narrow bar: the note's words over its buttons, and the exposures laid over the dials, so the picture shows. */
    .long {
      flex-wrap: wrap;
      height: auto;
      min-height: 32px;
      padding: 4px 0 0 10px;
      gap: 4px 8px;
    }
    .cbar:not(.down) .pop.exposures {
      bottom: 0;
    }
  }
</style>
