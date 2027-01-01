<!--
  Holding a craft over a world with a line let down into its air (HL1; Alex, 31 Dec 2026: the Hail Mary's sampling chain):
  offered on a craft's card where the state it stands in lets something down on a long line and it goes round a world.
  How she leans, what she carries and what the line is are asked here; how low and how fast that is, and whether her
  engines or the line can bear it, are the kernel's (`hang_line`). It says what will not hold; it never refuses.
-->
<script lang="ts">
  import { constant, DESIGN_FIELD, designById, designRefOf, factOf, readPartsFile, sayNumber, sayText, stackPalette, worldRadiusM, type HeldThere, type LineHangs, type PlayerSubject, type SceneSubject, type ShipNow, type ShipState, type ViewSession } from "../../../ui-contract/src/index.ts";
  import { airHull, partsLetDown, letsDown, surfacePressureOf, type BuildRecipe } from "../../../renderer/src/index.ts";
  import { cablesOf, secondsNow, USUAL_CABLE, type Cable } from "./join.ts";

  let { session, system, construct, ship, standing, subjects }: { session: ViewSession; system: string; construct: PlayerSubject; ship: ShipNow; /** The state it stands in. */ standing: string | null; subjects: readonly SceneSubject[] } = $props();

  const world = $derived(ship.aloft ? ship.with : ship.held ? undefined : (ship.near?.with ?? ship.with));
  const host = $derived(world && world !== "star" ? subjects.find((x) => x.address === world) : undefined);
  const ref = $derived(designRefOf(factOf(construct, DESIGN_FIELD)));
  let made = $state.raw<{ build: BuildRecipe; states: ShipState[] } | null>(null);
  let cables = $state.raw<Cable[]>([]);
  $effect(() => {
    const id = ref;
    let on = true;
    made = null;
    if (id)
      void Promise.all([designById(session, id), cablesOf(session)]).then(([d, all]) => {
        if (!on || !d || !("build" in d.design.made)) return;
        made = { build: d.design.made.build as BuildRecipe, states: d.design.states ?? [] };
        cables = all;
        // The strongest a pack brings, for a line that has kilometres of itself to bear; else the usual one.
        const best = [...all].sort((a, b) => b.strength_j_kg - a.strength_j_kg)[0];
        of = (best?.mark.includes("fiction") ? best.id : undefined) ?? all.find((c) => c.id === USUAL_CABLE)?.id ?? best?.id ?? "";
      });
    return () => (on = false);
  });
  const stands = $derived(made?.states.find((s) => s.id === standing) ?? null);
  const down = $derived(letsDown(stands));

  const id = $props.id();
  let lean = $state(30);
  let heading = $state(90);
  let lat = $state(10);
  let fuel = $state(20);
  let of = $state("");
  let thick_mm = $state<number | null>(null);
  /** Left empty: thicker the longer it is, since a longer line has more of itself to carry. */
  const usual_mm = $derived(down ? Math.min(40, Math.max(4, Math.round(40 * (down.length_m / 1e4) ** 2))) : 40);
  let end_kg = $state(300);
  let end_bar = $state<number | null>(null);
  /** Where nothing lives in the air: a bar down, or half way to the ground's air where it has less. */
  const usual_bar = $derived.by(() => {
    const pa = surfacePressureOf(Object.fromEntries((host?.facts ?? []).map((f) => [f.field, f.value])));
    return pa > 0 ? Math.min(1, pa / 2e5) : 1;
  });
  /** What a strong fibre weighs, kg/m3: near enough for every one the list names. */
  const LINE_KG_M3 = 2000;

  let busy = $state(false);
  let note = $state<string | null>(null);
  async function hold() {
    if (!made || !down || !ref || !host || !session.changeFlight) return;
    busy = true;
    note = null;
    const [m, long_m, design, at] = [made, down.length_m, ref, host];
    // A person pressed for it: ahead of the reads the page makes for itself.
    const go = (s: ViewSession) => held(s, m, long_m, design, at);
    note = await (session.urgently ? session.urgently(go) : go(session)).catch((e) => String(e instanceof Error ? e.message : e));
    busy = false;
  }
  async function held(session: ViewSession, m: NonNullable<typeof made>, length_m: number, design: string, at: SceneSubject): Promise<string> {
    const [file, sums, now] = await Promise.all([readPartsFile(), session.shipSums({ design, ...(stands ? { state: stands.id } : {}) }), session.campaignNow()]);
    const palette = file ? stackPalette(file.palette, session.stack().base) : null;
    const parts = palette ? partsLetDown(m.build, palette, stands) : null;
    const cable = cables.find((c) => c.id === of);
    if (!now.ok) return now.message;
    if (!sums.ok) return sums.message;
    if (!palette || !parts || !sums.sums.totals || !cable) return "Its build could not be measured.";
    const end = parts.end?.bounds;
    const ask = {
      design,
      ...(stands ? { state: stands.id } : {}),
      hull: airHull(parts, m.build, palette, stands, sums.sums.totals, fuel),
      line: { length_m, radius_m: (thick_mm || usual_mm) / 2000, density_kg_m3: LINE_KG_M3, strength_j_kg: cable.strength_j_kg, end_mass_kg: end_kg, end_radius_m: end ? (end[1][1] - end[0][1]) / 2 : 0 },
      lean_deg: lean,
    };
    const hang = (p: { end_bar?: number }) => session.hangLine({ world: at.address, lat, sun_height_deg: 45, ...p, aboard: { propellant_t: fuel }, ...ask });
    let r = await hang(end_bar ? { end_bar } : {});
    if (!r.ok && r.code === "bad_value" && !end_bar) r = await hang({ end_bar: usual_bar });
    if (!r.ok) return r.message;
    const h: LineHangs = r.hang;
    const east = h.ship.speed_m_s * Math.sin((heading * Math.PI) / 180);
    const there: HeldThere = { ...ask, heading_deg: heading, propellant_t: fuel, end_bar: h.end.p_bar };
    delete (there as { design?: string }).design;
    const at_s = secondsNow(now.at_s);
    const to = { kind: "aloft", body: at.address, lat_deg: lat, lon_deg: 0, epoch_s: at_s, p_bar: h.ship.p_bar, z_m: h.ship.z_m, drift_deg_day: ((east * constant("day")) / (worldRadiusM(at) * Math.cos((lat * Math.PI) / 180))) * (180 / Math.PI), held: there };
    const w = await session.changeFlight!({ construct: construct.address, change: "move", when_s: at_s, at_s, to: JSON.parse(JSON.stringify(to)), system });
    if (!w.ok) return w.message;
    const can = !h.ship.can ? " Her engines cannot hold that." : h.line.share > 1 ? ` The line would break: the pull is ${sayNumber(h.line.share, 2)} times what it can take.` : h.ship.hull_load > 1 ? " Her hull would not bear it." : "";
    return `Held at ${sayNumber(h.ship.p_bar, 2)} bar, the line's end at ${sayNumber(h.end.p_bar, 2)} bar.${can}`;
  }
</script>

{#if down && host && ref && session.changeFlight}
  <section class="hold" aria-label="Hold it over {host.label} on its engines" data-hold={ship.aloft?.held ? "held" : ""}>
    <p>{ship.aloft?.held ? "Held" : "Hold it"} over {host.label} on its engines, {sayText(down.length_m, "length", { class: "construct" })} of line let down</p>
    <p>
      <label>Leaning <input type="number" min="0" max="80" step="any" bind:value={lean} data-hold-lean />°</label>
      <label>flying toward <input type="number" min="0" max="360" step="any" bind:value={heading} data-hold-heading />°</label>
      <label>at latitude <input type="number" min="-85" max="85" step="any" bind:value={lat} data-hold-lat />°</label>
    </p>
    <p>
      <label>Propellant aboard <input type="number" min="0" step="any" bind:value={fuel} data-hold-fuel /> t</label>
      <label>End of the line at <input type="number" min="0" step="any" bind:value={end_bar} placeholder="best" title="Left empty: the deepest layer of living things in the air, or {sayNumber(usual_bar, 2)} bar where the air has none" data-hold-end /> bar</label>
    </p>
    <details>
      <summary>The line</summary>
      <p>
        <label for="{id}-of">Of</label>
        <select id="{id}-of" bind:value={of} data-hold-of>{#each cables as c (c.id)}<option value={c.id}>{c.name}{c.mark}</option>{/each}</select>
        <label><input type="number" min="1" step="any" bind:value={thick_mm} placeholder={String(usual_mm)} aria-label="How thick, millimetres" data-hold-thick /> mm thick</label>
        <label><input type="number" min="0" step="any" bind:value={end_kg} aria-label="What hangs on its end, kilograms" data-hold-end-kg /> kg on its end</label>
      </p>
    </details>
    <p><button type="button" disabled={busy} onclick={hold} data-hold-go>{busy ? "Working it out…" : ship.aloft?.held ? "Hold it so" : "Hold it there"}</button></p>
    {#if note}<p class="muted" aria-live="polite" data-hold-note>{note}</p>{/if}
  </section>
{/if}

<style>
  .hold { display: grid; gap: 6px; margin: 8px 0; }
  p { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  label { display: inline-flex; align-items: center; gap: 6px; }
  .muted, summary { color: var(--sse-ink-muted); font-size: 12px; }
  summary { cursor: pointer; }
  input { width: 64px; }
  select, input { font: inherit; font-size: 13px; color: inherit; background: transparent; border: 1px solid var(--sse-rule); border-radius: 6px; padding: 4px 6px; max-width: 100%; }
  button { font: inherit; font-size: 13px; color: inherit; background: none; border: 1px solid var(--sse-rule); border-radius: 999px; padding: 5px 12px; cursor: pointer; }
  button:hover:not(:disabled) { border-color: var(--sse-accent); }
  button:disabled { opacity: 0.5; }
</style>
