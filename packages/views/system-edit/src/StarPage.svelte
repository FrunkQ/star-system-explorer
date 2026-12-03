<!--
  The star on its own page (world histories design 2C and 2E, package WH10, first step). Pick it on an HR diagram:
  hotter to the left, brighter to the top, the steady stars' band across it. Pressing anywhere picks the nearest star
  that can really be there, a birth mass and an age, so a red giant at the end of its days is one press; ready-made
  picks sit above, and two sliders refine the mass and the age. Everything else (light, colour, size, stage) is read
  off the kernel's life line (describe_star), never typed: "age takes care of the rest". Keeping a pick writes the
  star's mass, size, light and temperature and the system's age as one change, one Undo; every world round it is then
  worked out again under the new light, with its orbit kept.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { birthMass, commitFields, sayNumber, starEdits, systemAgeYr, thermalColour, yearsToSeconds, type Json, type SceneSubject, type StarDescription, type ViewContext } from "../../../ui-contract/src/index.ts";
  import presetData from "./star-presets.json" with { type: "json" };

  let {
    ctx,
    star,
    starFacts,
    systemFacts,
    system,
    onadd,
  }: {
    ctx: ViewContext;
    star: SceneSubject;
    starFacts: Record<string, Json>;
    systemFacts: Record<string, Json>;
    system: string;
    onadd: () => void;
  } = $props();

  const ws = $derived(ctx.workspace);
  type Preset = { label: string; mass_msun: number; phase: string; at: number };
  const PRESETS = presetData.presets as Preset[];

  // The life line, read once per mass and age and kept for the page.
  const kept = new Map<string, Promise<StarDescription | null>>();
  function describe(m: number, age: number): Promise<StarDescription | null> {
    const k = `${m}|${age}`;
    let p = kept.get(k);
    if (!p) {
      p = ctx.session.describeStar ? ctx.session.describeStar(m, age).then((r) => (r.ok ? r.star : null)) : Promise.resolve(null);
      kept.set(k, p);
    }
    return p;
  }
  const lifeOf = async (m: number) => (await describe(m, 1))?.phases ?? [];
  // An age inside a phase of a mass's life: `at` 0 its start, 1 its end; a phase with no end (a remnant) runs `at` of
  // the time before it on past its start.
  async function ageIn(m: number, phase: string, at: number): Promise<number | null> {
    const d = await describe(m, 1);
    if (!d) return null;
    const p = d.phases.find((x) => x.phase === phase);
    if (p) return p.to_yr === null ? p.from_yr * (1 + at) : p.from_yr + (p.to_yr - p.from_yr) * at;
    if (d.remnant.phase === phase && d.remnant.from_yr !== null) return d.remnant.from_yr * (1 + at);
    return null;
  }

  // The star now: its birth mass and the system's age.
  const mass = $derived(birthMass(starFacts));
  // A system with no age kept has no star to place yet: 0 draws the diagram without a dot until a star is picked.
  const age = $derived(systemAgeYr(systemFacts) ?? 0);
  let now = $state.raw<StarDescription | null>(null);
  $effect(() => {
    const [m, a] = [mass, age];
    untrack(() => {
      if (!m || !(a > 0)) return void (now = null);
      void describe(m, a).then((d) => (now = d));
    });
  });

  // The diagram: hotter to the left, brighter to the top, on logs.
  const W = 340;
  const H = 260;
  const [T_HOT, T_COOL] = [Math.log10(45000), Math.log10(2000)];
  const [L_HI, L_LO] = [6.5, -5];
  const x = (t: number) => 28 + ((T_HOT - Math.log10(Math.max(t, 1))) / (T_HOT - T_COOL)) * (W - 40);
  const y = (lsun: number) => 12 + ((L_HI - Math.log10(Math.max(lsun, 1e-9))) / (L_HI - L_LO)) * (H - 36);
  type Pt = { m: number; age: number; t: number; l: number; phase: string };
  let grid = $state.raw<Pt[]>([]);
  let band = $state.raw<Pt[]>([]);
  let track = $state.raw<Pt[]>([]);
  const MASSES = Array.from({ length: 23 }, (_, i) => 0.1 * Math.pow(600, i / 22));
  async function samples(m: number, per: number): Promise<Pt[]> {
    const out: Pt[] = [];
    const phases = await lifeOf(m);
    for (const p of phases) {
      const ages = p.to_yr === null ? [p.from_yr * 1.05, p.from_yr * 2] : Array.from({ length: per }, (_, i) => p.from_yr + ((p.to_yr! - p.from_yr) * (i + 0.5)) / per);
      const ds = await Promise.all(ages.map((a) => describe(m, a)));
      ds.forEach((d, i) => {
        if (d && d.now.teff_k > 0 && d.now.luminosity_lsun > 0) out.push({ m, age: ages[i]!, t: d.now.teff_k, l: d.now.luminosity_lsun, phase: d.now.phase });
      });
    }
    return out;
  }
  $effect(() => {
    untrack(async () => {
      const all: Pt[] = [];
      const steady: Pt[] = [];
      // Every star's samples asked at once (the kernel answers them in turn), drawn as each star's arrive.
      const each = await Promise.all(MASSES.map((m) => samples(m, 3)));
      for (const s of each) {
        all.push(...s);
        const ms = s.filter((p) => p.phase === "main-sequence");
        if (ms.length) steady.push(ms[Math.floor(ms.length / 2)]!);
      }
      grid = all;
      band = steady;
    });
  });
  $effect(() => {
    const m = mass;
    untrack(() => {
      if (m) void samples(m, 12).then((s) => (track = s));
    });
  });

  let busy = $state(false);
  let problem = $state<string | null>(null);
  let said = $state<string | null>(null);
  async function choose(m: number, a: number, label?: string) {
    if (busy || !(m > 0) || !(a > 0)) return;
    busy = true;
    problem = null;
    try {
      const d = await describe(m, a);
      if (!d) return void (problem = "The life line has no star of that mass and age.");
      const edits = [
        ...starEdits(d, starFacts),
        { address: system, field: "system.age", value: Number(yearsToSeconds(a)), before: (systemFacts["system.age"] ?? null) as Json },
      ];
      const words = label ?? `${d.now.label}, ${sayNumber(m, 2)} Suns`;
      const r = await commitFields(ctx.session, ws, { address: star.address, edits, display: words, before_display: now ? `${now.now.label}, ${sayNumber(now.mass_msun, 2)} Suns` : "the star before" });
      if (r.status !== "applied") return void (problem = r.status === "pending" ? "Sent to the game master to approve." : r.status === "refused" ? r.reason : r.message);
      said = `Now ${words.charAt(0).toLowerCase()}${words.slice(1)}. Every world round it is worked out again under its light, with its orbit kept. Undo takes it back.`;
    } finally {
      busy = false;
    }
  }
  async function preset(p: Preset) {
    const a = await ageIn(p.mass_msun, p.phase, p.at);
    if (a) await choose(p.mass_msun, a, p.label);
  }
  function press(e: MouseEvent) {
    const svg = e.currentTarget as SVGSVGElement;
    const r = svg.getBoundingClientRect();
    const [px, py] = [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
    let best: Pt | null = null;
    let bd = Infinity;
    for (const p of grid) {
      const d = Math.hypot(x(p.t) - px, y(p.l) - py);
      if (d < bd) [best, bd] = [p, d];
    }
    if (best) void choose(best.m, best.age);
  }

  // Sliders: mass on a log scale from the diagram's lightest to heaviest; age as a share of the life to its remnant.
  const [M_LO, M_HI] = [MASSES[0]!, MASSES[MASSES.length - 1]!];
  const massPos = (m: number) => Math.log(m / M_LO) / Math.log(M_HI / M_LO);
  const massAt = (p: number) => M_LO * Math.pow(M_HI / M_LO, p);
  const lifeEnd = $derived(now ? Math.max(...now.phases.map((p) => p.to_yr ?? p.from_yr * 1.5)) : null);
  let heldMass = $state<number | null>(null);
  let heldAge = $state<number | null>(null);
  const yrWords = (a: number) => (a < 1e9 ? `${sayNumber(a / 1e6, 3)} million years old` : `${sayNumber(a / 1e9, 3)} billion years old`);
  const colour = $derived(now ? thermalColour(now.now.teff_k) : "var(--sse-ink)");
</script>

<h2 data-star-title>{star.label}</h2>
{#if now}
  <p class="lede" data-star-says><b>{now.now.class.code}</b>: {now.now.label.toLowerCase()}, {yrWords(age)}. {sayNumber(now.mass_msun, 3)} times the Sun's birth mass, {sayNumber(now.now.luminosity_lsun, 3)} times its light.</p>
{:else}
  <p class="muted">Reading the star's life line…</p>
{/if}

<p class="step"><span class="num">1</span> Pick a star: press the diagram, or take one ready-made</p>
<div class="chips">
  {#each PRESETS as p (p.label)}<button type="button" class="chip" disabled={busy} onclick={() => preset(p)} data-star-preset={p.label}>{p.label}</button>{/each}
</div>
<div class="hr-wrap">
  <!-- The sliders and ready-made stars below are the keyboard way to the same choice. -->
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
  <svg class="hr" viewBox="0 0 {W} {H}" role="img" aria-label="Star diagram: hotter to the left, brighter to the top. Press to pick the nearest star that can be there." onclick={press} data-hr data-hr-ready={grid.length ? "" : undefined}>
    <text x="8" y={H - 6}>hotter, bluer</text>
    <text x={W - 6} y={H - 6} text-anchor="end">cooler, redder</text>
    <text x="8" y="12">brighter</text>
    {#each grid as p (`${p.m}|${p.age}`)}<circle cx={x(p.t)} cy={y(p.l)} r="1.6" class="dot" />{/each}
    {#if band.length > 1}<polyline class="band" points={band.map((p) => `${x(p.t)},${y(p.l)}`).join(" ")} />{/if}
    {#if track.length > 1}<polyline class="track" points={track.map((p) => `${x(p.t)},${y(p.l)}`).join(" ")} />{/if}
    {#if now}<circle cx={x(now.now.teff_k)} cy={y(now.now.luminosity_lsun)} r="7" fill={colour} class="now" data-hr-now />{/if}
  </svg>
  <div class="sliders">
    {#if mass}
      <label>
        <span>Mass at birth</span>
        <input type="range" min="0" max="1" step="0.002" value={massPos(heldMass ?? mass)} disabled={busy} oninput={(e) => (heldMass = massAt(Number(e.currentTarget.value)))} onchange={() => heldMass && void choose(heldMass, age).then(() => (heldMass = null))} data-star-mass />
        <b>{sayNumber(heldMass ?? mass, 3)} Suns</b>
      </label>
    {/if}
    {#if lifeEnd}
      <label>
        <span>Age · the star moves along the dashed line</span>
        <input type="range" min="0" max="1" step="0.001" value={Math.min(1, (heldAge ?? age) / lifeEnd)} disabled={busy} oninput={(e) => (heldAge = Math.max(1e5, Number(e.currentTarget.value) * lifeEnd))} onchange={() => heldAge && mass && void choose(mass, heldAge).then(() => (heldAge = null))} data-star-age />
        <b>{yrWords(heldAge ?? age)}</b>
      </label>
    {/if}
    <p class="muted small">A star's age is the system's: every world round it ages with it. Change the star and every world is worked out again under the new light; their orbits stay.</p>
  </div>
</div>
{#if said}<p class="note" role="status" data-star-said>{said}</p>{/if}
{#if problem}<p role="alert">{problem}</p>{/if}

<p class="step"><span class="num">2</span> One star, or more</p>
<p class="muted small">Single star. Pairs (close pairs, wide pairs, pairs of pairs, only arrangements that last) come once the system generator grows paired stars.</p>
<p><button type="button" class="primary" onclick={onadd}>Add a world round it</button></p>

<style>
  h2 {
    margin: 0 0 6px;
    font-family: var(--sse-font-display);
  }
  .lede {
    margin: 0 0 8px;
  }
  .step {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 16px 0 6px;
    font-weight: 600;
  }
  .num {
    display: inline-grid;
    place-items: center;
    width: 1.5em;
    height: 1.5em;
    border-radius: 50%;
    background: var(--sse-ink);
    color: var(--sse-on-ink);
    font-size: 0.8em;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 6px 0 10px;
  }
  .chip {
    padding: 4px 12px;
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: 999px;
    background: none;
    color: inherit;
    font: inherit;
    font-size: 13px;
    cursor: pointer;
  }
  .chip:hover {
    border-color: var(--sse-ink);
  }
  .hr-wrap {
    display: grid;
    grid-template-columns: minmax(0, 360px) minmax(0, 1fr);
    gap: 16px 24px;
    align-items: start;
  }
  .hr {
    width: 100%;
    height: auto;
    display: block;
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: 10px;
    cursor: crosshair;
  }
  .hr text {
    font-size: 10px;
    fill: var(--sse-ink-muted);
  }
  .dot {
    fill: var(--sse-ink-faint);
  }
  .band {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 5;
    stroke-linecap: round;
    opacity: 0.15;
  }
  .track {
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 1.5;
    stroke-dasharray: 3 3;
  }
  .now {
    stroke: var(--sse-ink);
    stroke-width: 1.5;
  }
  .sliders label {
    display: grid;
    gap: 4px;
    margin: 0 0 14px;
  }
  .sliders input {
    width: 100%;
    accent-color: var(--sse-accent);
  }
  .sliders b {
    font-variant-numeric: tabular-nums;
  }
  .note {
    margin: 8px 0;
    padding: 8px 10px;
    border-left: 3px solid var(--sse-accent);
    background: var(--sse-ground-raised);
  }
  .primary {
    height: 36px;
    padding: 0 14px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ink);
    color: var(--sse-on-ink);
    font: inherit;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .muted {
    color: var(--sse-ink-muted);
  }
  .small {
    font-size: 13px;
  }
  @media (max-width: 640px) {
    .hr-wrap {
      grid-template-columns: 1fr;
    }
  }
</style>
