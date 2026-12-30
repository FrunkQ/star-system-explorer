<!-- What is drawn over the picture, and so what goes on a postcard (camera bar, CB1; Alex 10 Dec 2026: "HUD means the
     elements the GM selected... a pop-open box picks which go on the postcard"): the HUD's quick choices (Off, Names,
     Names and lines), the one list of elements ticked one by one (hud.ts, one render engine design 19), the magnetic field (a field, not light, so a
     switch of its own) and the sky behind. The camera bar's HUD box and a postcard's own controls both use this, so
     there is one list. -->
<script lang="ts">
  import Segmented from "./Segmented.svelte";
  import { BEHIND_COLOURS, HUD_PRESET_WORDS, hudList, hudPresetOf, hudPresets, hudTicked, viewOptions, withField, withHudPreset, withHudTick, type BandLimits, type HudPreset, type Level, type ViewChoice, type ViewControlsSpec } from "../../ui-contract/src/index.ts";

  let { spec, choice, onchange, limits = {}, onpicked, level = null }: { spec: ViewControlsSpec; choice: ViewChoice; onchange: (c: ViewChoice) => void; limits?: BandLimits; onpicked?: () => void; level?: Level | null } = $props();
  const o = $derived(viewOptions(spec, choice, limits));
  // A plain colour behind (US3), offered once the Sky is off. "Own" starts on a colour no other choice has.
  const OWN_BEHIND = "#ff00ff";
  const BEHINDS = [...BEHIND_COLOURS.map((c) => ({ value: c.id as string, label: c.label })), { value: "own", label: "Own" }];
  const behindPick = $derived(BEHIND_COLOURS.find((c) => c.hex === (o.shown.behind ?? "#000000"))?.id ?? "own");
  const skyOffered = $derived(o.skies.some((x) => !x.unavailable));
  // The one HUD (one render engine design 19): the level's elements in the one order, quiet where this view does not
  // draw them one by one yet; then the quick choices over them (Off, Names, Names and lines; Off and On where it draws
  // no names or lines). A view with no HUD of its own keeps its labels, every choice quiet with the reason.
  const list = $derived(hudList(spec, level));
  const hudWhy = $derived(o.huds.find((x) => x.unavailable)?.unavailable);
  const presets = $derived(hudPresets(list).map((p) => ({ value: p, label: HUD_PRESET_WORDS[p], ...(hudWhy ? { unavailable: hudWhy } : {}) })));
  // A mix of the viewer's own shows no quick choice pressed.
  const preset = $derived(hudPresetOf(choice, o.shown.hud, list) ?? ("" as HudPreset));
</script>

<div class="hud-fields" data-hud-fields data-hud-level={level ?? undefined}>
  <div class="field">
    <span class="k" aria-hidden="true">HUD</span>
    <Segmented label="HUD" value={preset} options={presets} onchange={(v: HudPreset) => (onpicked?.(), onchange(withHudPreset(choice, v, list)))} />
  </div>
  {#if list.length}
    <!-- The pick-list: HUD on shows the ticked ones; the ticks are kept while it is off. -->
    <fieldset class="ticks" data-hud-elements class:dim={!o.shown.hud}>
      <legend class="k">HUD shows</legend>
      {#each list as e (e.id)}
        {@const can = e.can ?? true}
        <label class:quiet={can !== true} title={can === true ? e.says : `${e.says}. ${can}`}>
          <input type="checkbox" data-hud-element={e.id} disabled={can !== true} checked={can === true && hudTicked(e, choice)} onchange={(ev) => onchange(withHudTick(choice, e.id, (ev.currentTarget as HTMLInputElement).checked, e.startsOff))} />
          {e.label}
        </label>
      {/each}
    </fieldset>
  {/if}
  {#if o.fields.some((f) => !f.unavailable && f.value === "on")}
    <div class="field" title="Each world's magnetic field drawn round it: a field, not light">
      <span class="k" aria-hidden="true">Magnetic field</span>
      <Segmented label="Field" value={o.fieldOn ? "on" : "off"} options={o.fields} onchange={(v: "off" | "on") => (onpicked?.(), onchange(withField(choice, v === "on")))} />
    </div>
  {/if}
  {#if skyOffered}
    <div class="field" title="The background stars and the galaxy's glow behind the picture">
      <span class="k" aria-hidden="true">Sky</span>
      <Segmented label="Sky" value={o.shown.sky ? "on" : "off"} options={o.skies} onchange={(v: "off" | "on") => (onpicked?.(), onchange({ ...choice, sky: v === "on" }))} />
    </div>
    {#if !o.shown.sky}
      <div class="field" title="What stands behind the picture: black, or a plain colour that video software can take out" data-behind={o.shown.behind ?? "#000000"}>
        <span class="k" aria-hidden="true">Behind</span>
        <Segmented label="Behind" value={behindPick} options={BEHINDS} onchange={(v: string) => (onpicked?.(), onchange({ ...choice, behind: BEHIND_COLOURS.find((c) => c.id === v)?.hex ?? OWN_BEHIND }))} />
        {#if behindPick === "own"}<input type="color" aria-label="Colour behind" data-behind-own value={o.shown.behind} oninput={(e) => onchange({ ...choice, behind: e.currentTarget.value })} />{/if}
      </div>
    {/if}
  {/if}
  <p class="never">Dials, guides and buttons are never on a postcard.</p>
</div>

<style>
  .hud-fields {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 3px;
    align-items: flex-start;
  }
  .k {
    font-family: var(--sse-font-body);
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .field :global(.seg) {
    background: var(--sse-ground-raised);
  }
  .field :global(.seg button) {
    height: 28px;
    padding: 0 10px;
    font-size: 12.5px;
  }
  .ticks {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .ticks legend {
    margin-bottom: 2px;
  }
  .ticks label {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    min-height: 26px;
    cursor: pointer;
  }
  .ticks label.quiet {
    opacity: 0.5;
    cursor: default;
  }
  .ticks.dim label {
    opacity: 0.6;
  }
  .never {
    margin: 0;
    font-size: 11.5px;
    color: var(--sse-ink-muted);
  }
</style>
