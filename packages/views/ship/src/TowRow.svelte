<!--
  Towing with a craft (HL1; Alex, 31 Dec 2026: "could be fun for towing aniother ship - very high mass", "dont stopor it
  overtakes"): offered on the card of any craft in space with engines. What it tows is another craft here or a stated
  mass; how the slack snatches, what each feels, and what comes on after her once she stops are the kernel's (`tow_line`).
  It shows a trial of it, to scale, and changes nothing in the campaign. It says what would part or strike; it never refuses.
-->
<script lang="ts">
  import { DESIGN_FIELD, designRefOf, factOf, readPartsFile, sayNumber, sayText, stackPalette, towAt, towThickEnough, type LineTows, type PlayerSubject, type ShipNow, type ViewSession } from "../../../ui-contract/src/index.ts";
  import { builtModel } from "../../../renderer/src/index.ts";
  import { CraftModels } from "../../system-chart/src/crafts-here.ts";
  import { cablesOf, secondsNow, USUAL_CABLE, type Cable } from "./join.ts";

  let { session, system, construct, ship, ships, standing }: { session: ViewSession; system: string; construct: PlayerSubject; ship: ShipNow; ships: readonly ShipNow[]; /** The state it stands in. */ standing: string | null } = $props();

  const ref = $derived(designRefOf(factOf(construct, DESIGN_FIELD)));
  const inSpace = $derived(!ship.aloft && !ship.ground && !ship.held && !ship.broken);
  const others = $derived(ships.filter((s) => s.construct !== ship.construct && s.source === "record" && !s.broken));
  let cables = $state.raw<Cable[]>([]);
  const usual = (all: readonly Cable[]) => all.find((c) => c.id === USUAL_CABLE) ?? all[0];
  $effect(() => {
    let on = true;
    void cablesOf(session).then((all) => on && ((cables = all), (of ||= usual(all)?.id ?? "")));
    return () => (on = false);
  });

  const id = $props.id();
  let to = $state("");
  let mass_t = $state(10000);
  let long_m = $state(1000);
  let of = $state("");
  /** Left empty, the line is made thick enough for the job. */
  let thick_mm = $state<number | null>(null);
  let slack_m = $state(20);
  let throttle = $state(100);
  let burn_s = $state(60);
  let brakes_kn = $state(0);
  const LINE_KG_M3 = 1500;
  /** A lump of stated mass is drawn as a ball of this, kg/m3. */
  const LUMP_KG_M3 = 1000;
  /** How long the coast after her burn is followed, s. */
  const COAST_S = 1800;

  type Outline = { path: string; back_m: number; nose_m: number; half_m: number };
  let busy = $state(false);
  /** What it is doing while it works. */
  let doing = $state("");
  const models = new CraftModels();
  let why = $state<string | null>(null);
  let flown = $state.raw<{ tow: LineTows; thick_mm: number; ship: Outline; load: Outline; burn_s: number; name: string } | null>(null);
  $effect(() => {
    if (to && !others.some((s) => s.construct === to)) to = "";
  });

  /** A craft from the side, nose to the right: every face of its model laid flat. */
  function outline(m: ReturnType<typeof builtModel>): Outline | null {
    if (!m) return null;
    const { positions: p, indices: q, bounds: b } = m;
    const at = (i: number) => [p[3 * i]!, -p[3 * i + 2]!] as const;
    const cm = (v: readonly [number, number]) => v.map((x) => Math.round(x * 10) / 10).join(" ");
    let path = "";
    for (let i = 0; i < q.length; i += 3) {
      const [a, c, d] = [at(q[i]!), at(q[i + 1]!), at(q[i + 2]!)];
      const area = (c[0] - a[0]) * (d[1] - a[1]) - (c[1] - a[1]) * (d[0] - a[0]);
      if (Math.abs(area) < 0.02) continue;
      const [e, f] = area > 0 ? [c, d] : [d, c];
      path += `M${cm(a)}L${cm(e)} ${cm(f)}Z`;
    }
    return { path, back_m: b[0][0], nose_m: b[1][0], half_m: Math.max(b[1][2], -b[0][2]) };
  }
  function ball(kg: number): Outline {
    const r = Math.cbrt((3 * kg) / (4 * Math.PI * LUMP_KG_M3));
    return { path: `M${-r} 0A${r} ${r} 0 1 1 ${r} 0A${r} ${r} 0 1 1 ${-r} 0Z`, back_m: -r, nose_m: r, half_m: r };
  }

  async function fly() {
    busy = true;
    why = null;
    doing = to ? "Weighing both craft…" : "Weighing her…";
    try {
      // A person pressed for it: ahead of the reads the page makes for itself.
      const r = await (session.urgently ? session.urgently(tried) : tried(session));
      if (typeof r === "string") why = r;
      else {
        flown = r;
        t_s = 0;
        playing = !reduced;
      }
    } catch (e) {
      why = String(e instanceof Error ? e.message : e);
    }
    busy = false;
  }
  async function tried(session: ViewSession): Promise<NonNullable<typeof flown> | string> {
    // What the lines are made of is asked for again: a press can come before the list beside it has.
    const [file, now, ropes] = await Promise.all([readPartsFile(), session.campaignNow(), cablesOf(session)]);
    const cable = ropes.find((c) => c.id === of) ?? usual(ropes);
    if (!now.ok) return now.message;
    if (!file || !cable || !ref) return "Its build could not be measured.";
    const palette = stackPalette(file.palette, session.stack().base);
    const all = await models.of(session, system, [ship.construct, ...(to ? [to] : [])], secondsNow(now.at_s));
    const drawn = (c: string) => {
      const m = all.get(c);
      const build = m ? models.recipeOf(m) : null;
      const o = build ? outline(builtModel(build, palette)) : null;
      return build && o ? { build, o } : null;
    };
    const mine = drawn(ship.construct);
    if (!mine) return "Its build could not be measured.";
    let load: Outline = ball(mass_t * 1000);
    let heavy_t = mass_t;
    if (to) {
      const its = drawn(to);
      if (!its) return "The build of what it would tow could not be measured.";
      const sums = await session.shipSums({ build: its.build });
      if (!sums.ok) return sums.message;
      heavy_t = sums.sums.record.wet_t ?? NaN;
      load = its.o;
    }
    const run = (radius_m: number) => ((doing = `Trying a line ${thickWords(radius_m * 2000)} thick…`), session.towLine({
      design: ref,
      ...(standing ? { state: standing } : {}),
      load: { mass_t: heavy_t },
      line: { length_m: long_m, radius_m, density_kg_m3: LINE_KG_M3, strength_j_kg: cable.strength_j_kg, end_mass_kg: 0 },
      throttle: throttle / 100,
      burn_s,
      slack_m,
      brakes_n: brakes_kn * 1000,
      run_s: Math.min(3600, burn_s + COAST_S),
    }));
    const { r, radius_m } = thick_mm ? { r: await run(thick_mm / 2000), radius_m: thick_mm / 2000 } : await towThickEnough(run, { density_kg_m3: LINE_KG_M3, strength_j_kg: cable.strength_j_kg });
    if (!r.ok) return r.message;
    return { tow: r.tow, thick_mm: radius_m * 2000, ship: mine.o, load, burn_s, name: to ? others.find((s) => s.construct === to)?.name || "it" : `${sayNumber(heavy_t, 3)} t` };
  }

  // ── Watching it ─
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let t_s = $state(0);
  let playing = $state(false);
  /** The end of what is worth watching: soon after the line parts, or a little after they meet. */
  const ends_s = $derived.by(() => {
    if (!flown) return 0;
    const { parted_s, met_s, moments } = flown.tow.run;
    const over = parted_s ?? met_s;
    return Math.min(moments.at(-1)!.after_s, over === null ? Infinity : 1.2 * over + 2);
  });
  /** Fast enough to be over in half a minute, by a round figure. */
  const fast = $derived([1, 2, 5, 10, 20, 50, 100].find((n) => ends_s / n <= 30) ?? 200);
  $effect(() => {
    if (!playing || !flown) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      t_s = Math.min(ends_s, t_s + (Math.max(0, now - last) / 1000) * fast);
      last = now;
      if (t_s >= ends_s) playing = false;
      else frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  });
  const now = $derived.by(() => {
    if (!flown) return null;
    const { i, k } = towAt(flown.tow, t_s);
    const { moments: m, shapes: s } = flown.tow.run;
    const [a, b] = [s[i]!, s[i + 1] ?? s[i]!];
    const line = a.map((p, j) => [p[0] + k * (b[j]![0] - p[0]), p[1] + k * (b[j]![1] - p[1])] as [number, number]);
    return { m: m[i]!, line };
  });
  /** The picture keeps both in it, at one scale for the whole run. */
  const frame = $derived.by(() => {
    if (!flown || !now) return null;
    const { ship: a, load: b, tow } = flown;
    const w = 1.06 * (Math.max(...tow.run.moments.filter((m) => tow.run.parted_s === null || m.after_s <= tow.run.parted_s).map((m) => m.apart_m)) + (a.nose_m - a.back_m) + (b.nose_m - b.back_m));
    const h = Math.max(w / 7, 2.6 * Math.max(a.half_m, b.half_m));
    const [p, q] = [now.line[0]![0] + a.nose_m - a.back_m, now.line.at(-1)![0] - (b.nose_m - b.back_m)];
    return { w, h, left: (p + q) / 2 - w / 2 };
  });
  const pulls = $derived(flown ? flown.tow.run.moments.filter((m) => m.after_s <= ends_s).map((m) => `${(100 * m.after_s) / ends_s},${30 - (28 * Math.min(m.pull_n, flown!.tow.run.pull_most_n)) / flown!.tow.run.pull_most_n}`).join(" ") : "");
  const time = (s: number) => (s < 90 ? `${sayNumber(s, 2)} s` : s >= 5400 ? `${sayNumber(s / 3600, 2)} h` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
  const force = (n: number) => (n < 1 ? "no pull" : n >= 1e6 ? `${sayNumber(n / 1e6, 3)} MN` : `${sayNumber(n / 1000, 3)} kN`);
  const thickWords = (mm: number) => (mm >= 1000 ? `${sayNumber(mm / 1000, 2)} m` : `${sayNumber(mm, 2)} mm`);
  const words = $derived.by(() => {
    if (!flown) return [];
    const { run: r, ship: a, load: b } = flown.tow;
    const she = ship.name || "her";
    const thick = thickWords(flown.thick_mm);
    const over = (x: typeof a) => (x.g_limit && x.felt_most_g > x.g_limit ? `, more than the ${sayNumber(x.g_limit, 2)} g it is built for` : "");
    const jerk = `The jerk is ${sayNumber(a.felt_most_g, 2)} g aboard ${she}${over(a)}, and ${sayNumber(b.felt_most_g, 2)} g on ${flown.name}${over(b)}.`;
    if (r.parted_s !== null) return [`The line is ${thick} thick. It breaks ${time(r.parted_s)} in, at ${force(r.parts_at_n)}, and ${flown.name} is left behind.`, jerk];
    const out = [`The line is ${thick} thick. It jerks tight at ${force(r.pull_most_n)}, and holds: it would break at ${force(r.parts_at_n)}.`, jerk, `After that the pull settles toward ${force(r.steady_n)}.`];
    if (r.met_s !== null) out.push(`The engines stop at ${time(flown.burn_s)} and the line goes slack. ${flown.name} keeps coming, and hits ${she} at ${sayNumber(r.met_m_s!, 2)} m/s, ${time(r.met_s)} from the start.`);
    else {
      const end = r.moments.at(-1)!;
      const comes = end.closing_m_s > 0.005 ? `${flown.name} keeps coming at ${sayNumber(end.closing_m_s, 2)} m/s, and would reach ${she} ${time(end.after_s + end.apart_m / end.closing_m_s)} from the start` : "They stay apart for as long as this was followed";
      out.push(`The engines stop at ${time(flown.burn_s)}${r.loose_s === null ? "" : " and the line goes slack"}. ${comes}.`);
    }
    return out;
  });
</script>

{#if inSpace && ref}
  <details class="tow" data-tow>
    <summary>Tow something</summary>
    <p>
      <label for="{id}-to">With a line to</label>
      <select id="{id}-to" bind:value={to} data-tow-to><option value="">a mass</option>{#each others as s (s.construct)}<option value={s.construct}>{s.name || s.construct}</option>{/each}</select>
      {#if !to}<label>of <input type="number" min="0.001" step="any" bind:value={mass_t} data-tow-mass /> t</label>{/if}
    </p>
    <p>
      <label>Engines at <input type="number" min="0" max="100" step="any" bind:value={throttle} data-tow-throttle />%</label>
      <label>for <input type="number" min="0" max="1800" step="any" bind:value={burn_s} data-tow-burn /> s</label>
      <label>after <input type="number" min="0" step="any" bind:value={slack_m} data-tow-slack /> m of slack</label>
    </p>
    <details>
      <summary>The line</summary>
      <p>
        <label><input type="number" min="10" step="any" bind:value={long_m} aria-label="How long, metres" data-tow-long /> m long,</label>
        <label><input type="number" min="1" step="any" bind:value={thick_mm} placeholder={flown ? sayNumber(flown.thick_mm, 3) : "enough"} title="Left empty, it is made thick enough for the job" aria-label="How thick, millimetres" data-tow-thick /> mm thick, of</label>
        <select bind:value={of} aria-label="What it is made of" data-tow-of>{#each cables as c (c.id)}<option value={c.id}>{c.name}{c.mark}</option>{/each}</select>
      </p>
      <p><label title="Once she stops, what she tows pushes back this hard, so it does not come on after her">What is towed holds back with <input type="number" min="0" step="any" bind:value={brakes_kn} data-tow-brakes /> kN once she stops</label></p>
    </details>
    <p><button type="button" disabled={busy} onclick={fly} data-tow-go>{busy ? "Working it out…" : "Try it"}</button></p>
    {#if busy}<p class="muted" aria-live="polite" data-tow-doing>{doing}</p>{/if}
    {#if why}<p class="muted" aria-live="polite" data-tow-why>{why}</p>{/if}
    {#if flown && now && frame}
      <svg viewBox="{frame.left} {-frame.h / 2} {frame.w} {frame.h}" role="img" aria-label="Both craft and the line between them from the side, to scale" data-tow-picture>
        <polyline points={now.line.map((p) => `${p[0]},${-p[1]}`).join(" ")} />
        {#if t_s < flown.burn_s}<path class="burns" d="M{now.line[0]![0]} {-0.5 * flown.ship.half_m}l{-0.09 * frame.w} {0.5 * flown.ship.half_m}l{0.09 * frame.w} {0.5 * flown.ship.half_m}Z" />{/if}
        <path d={flown.ship.path} transform="translate({now.line[0]![0] - flown.ship.back_m} {-now.line[0]![1]})" />
        <path d={flown.load.path} transform="translate({now.line.at(-1)![0] - flown.load.nose_m} {-now.line.at(-1)![1]})" />
      </svg>
      <svg viewBox="0 0 100 31" preserveAspectRatio="none" class="pull" role="img" aria-label="How hard the line pulls on her over the time followed">
        <polyline points={pulls} />
        <line x1={(100 * t_s) / ends_s} x2={(100 * t_s) / ends_s} y1="0" y2="31" class="now" />
      </svg>
      <p>
        <button type="button" onclick={() => (t_s >= ends_s && (t_s = 0), (playing = !playing))} data-tow-play>{playing ? "Pause" : "Play"}</button>
        <input type="range" min="0" max={ends_s} step="any" bind:value={t_s} aria-label="Time from the start" data-tow-time />
      </p>
      <p class="muted" data-tow-now>{time(t_s)}{playing && fast > 1 ? `, shown ${fast} times as fast` : ""}: {force(now.m.pull_n)} on her, {sayText(now.m.apart_m, "length", { class: "construct" })} apart, {Math.abs(now.m.closing_m_s) < 0.005 ? "keeping pace" : `${now.m.closing_m_s > 0 ? "closing" : "opening"} at ${sayNumber(Math.abs(now.m.closing_m_s), 2)} m/s`}</p>
      {#each words as w, i (i)}<p data-tow-said>{w}</p>{/each}
      <p class="muted">A trial only: nothing is changed. It leaves out what her exhaust would do to the line and to what she tows.</p>
    {/if}
  </details>
{/if}

<style>
  .tow { margin: 8px 0; }
  .tow > :global(*) { margin-top: 6px; }
  p { margin: 6px 0 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  label { display: inline-flex; align-items: center; gap: 6px; }
  .muted, summary { color: var(--sse-ink-muted); font-size: 12px; }
  summary { cursor: pointer; }
  input[type="number"] { width: 72px; }
  input[type="range"] { flex: 1; }
  select, input { font: inherit; font-size: 13px; color: inherit; background: transparent; border: 1px solid var(--sse-rule); border-radius: 6px; padding: 4px 6px; max-width: 100%; }
  button { font: inherit; font-size: 13px; color: inherit; background: none; border: 1px solid var(--sse-rule); border-radius: 999px; padding: 5px 12px; cursor: pointer; }
  button:hover:not(:disabled) { border-color: var(--sse-accent); }
  button:disabled { opacity: 0.5; }
  svg { width: 100%; display: block; background: var(--sse-ground); }
  svg path { fill: var(--sse-ink); }
  svg .burns { fill: var(--sse-accent); opacity: 0.7; }
  svg polyline, svg .now { fill: none; stroke: var(--sse-ink); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
  svg .now { stroke: var(--sse-accent); }
  .pull { height: 48px; }
</style>
