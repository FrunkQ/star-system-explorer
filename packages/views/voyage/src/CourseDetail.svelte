<!--
  One course in full, under its row in the flight computer (FL1; Route's chart and burns, folded in when Route
  stopped being a screen of its own): the course drawn large in the star's frame with its burns and dated hazards,
  the figures strip, every burn dated from now, braking in the air offered beside the arrival burn where the world
  has air (danger is drama, never forbidden), why it is as hard as it is, and how the computer worked it out.
  Presentation only: every figure is the kernel's.
-->
<script lang="ts">
  import { aerobrakeOption, chanceWords, constant, doseWords, dvWords, fuelLeft, orbitEllipse, routeFrame, sayNumber, spanWords, trackIndexAt, trackPath, trackPoint, verdictWords, whenWords, worstDangers, type Course, type NavSystem, type RoutePlan, type ViewContext, type WorldCheck } from "../../../ui-contract/src/index.ts";

  let {
    ctx,
    plan,
    course,
    nav,
    where,
    now_s,
    nameOf,
    starName = "the star",
  }: {
    ctx: ViewContext;
    plan: RoutePlan;
    course: Course;
    /** The system drawn behind the course (its orbits and belts); none, and the course is drawn alone. */
    nav: NavSystem | null;
    /** Where the kernel reads the destination's air from (the system, or the chart's own numbers). */
    where: Record<string, unknown> | null;
    now_s: number;
    nameOf: (a: string) => string;
    starName?: string;
  } = $props();

  const AU_M = constant("au");
  const BW = 640;
  const BH = 420;
  const frame = $derived(routeFrame(BW, BH, nav, plan, course));
  const ends = $derived(course.track.length ? { a: trackPoint(course.track[0]!, frame), b: trackPoint(course.track.at(-1)!, frame) } : null);
  const burnMarks = $derived(course.burns.map((b) => ({ ...trackPoint(course.track[trackIndexAt(course, b.at_s)]!, frame), b })));
  const hazardMarks = $derived(course.hazards.filter((h) => h.at_s !== undefined).map((h) => ({ ...trackPoint(course.track[trackIndexAt(course, h.at_s!)]!, frame), h })));
  const fuel = $derived(fuelLeft(course, plan.ship));
  const g = (x: number) => `${sayNumber(x, 0, { decimals: x < 0.01 ? 3 : 2 })} g`;

  // Braking in the destination's air instead of the arrival burn, judged by the kernel at this course's own speed.
  let aero = $state<{ check: WorldCheck; saves_m_s: number } | null>(null);
  let agen = 0;
  $effect(() => {
    const c = course;
    const w = where;
    const arr = c.burns.find((b) => b.what === "arrival burn");
    aero = null;
    if (!w || !arr || !(c.arrive_v_inf_m_s! > 0)) return;
    const n = ++agen;
    ctx.session.shipAtWorld({ ...w, ship: plan.ship as unknown as import("../../../ui-contract/src/index.ts").Json, worlds: [plan.to], v_inf_m_s: c.arrive_v_inf_m_s! } as Parameters<typeof ctx.session.shipAtWorld>[0]).then((r) => {
      if (n !== agen || !r.ok) return;
      const o = aerobrakeOption(c.burns, r.report.worlds[0]);
      aero = o ?? null;
    });
  });
</script>

<section class="detail" aria-label="The course in full" data-course-detail={course.id}>
  <svg viewBox="0 0 {BW} {BH}" class="big" role="img" aria-label="{course.label} from {nameOf(plan.from)} to {nameOf(plan.to)}, drawn round {starName}">
    {#each nav?.belts ?? [] as bt (bt.name)}
      {@const r0 = bt.a_in_au * AU_M * frame.k}
      {@const r1 = bt.a_out_au * AU_M * frame.k}
      {#if r0 < BW}<circle class="belt" cx={frame.cx} cy={frame.cy} r={(r0 + r1) / 2} stroke-width={Math.max(2, r1 - r0)}><title>{bt.name}</title></circle>{/if}
    {/each}
    {#each nav?.bodies ?? [] as b (b.address)}
      {@const o = orbitEllipse(b, frame)}
      {#if o}<ellipse class="orbit" class:end={b.address === plan.from || b.address === plan.to} cx={o.cx} cy={o.cy} rx={o.rx} ry={o.ry} transform="rotate({o.rot} {o.cx} {o.cy})" />{#if o.rx > 40 && b.address !== plan.from}<text class="olabel" x={o.cx + o.rx * 0.71 + 4} y={o.cy - o.ry * 0.71 - 4}>{b.name}</text>{/if}{/if}
    {/each}
    <circle class="star" cx={frame.cx} cy={frame.cy} r="6" />
    <path class="track" d={trackPath(course.track, frame)} />
    {#each burnMarks as m, j (j)}<circle class="burn" cx={m.x} cy={m.y} r="5"><title>{m.b.what}: {dvWords(m.b.dv_m_s)}</title></circle>{/each}
    {#each hazardMarks as m, j (j)}<circle class="hazmark" cx={m.x} cy={m.y} r="9"><title>{m.h.text}</title></circle>{/each}
    {#if ends}
      <circle class="endpt" cx={ends.a.x} cy={ends.a.y} r="6" /><text x={ends.a.x + 9} y={ends.a.y + 4}>{nameOf(plan.from)} at departure</text>
      <circle class="endpt" cx={ends.b.x} cy={ends.b.y} r="7" /><text x={ends.b.x + 10} y={ends.b.y + 4}>{nameOf(plan.to)} at arrival</text>
    {/if}
  </svg>
  <div class="figs">
    <div><span class="cap">Leaves, arrives</span><span class="v" data-departs>{whenWords(course.depart_s, now_s)}</span><span class="v">{whenWords(course.arrive_s, now_s)}</span></div>
    <div class="fuel"><span class="cap">Fuel after arrival</span><span class="v" class:warn={fuel.under}>{Math.round(fuel.left * 100)}%</span>
      <span class="gauge" role="img" aria-label="{Math.round(fuel.left * 100)}% left; reserve {Math.round(fuel.reserve * 100)}%"><span class="gfill" class:warn={fuel.under} style="width: {fuel.left * 100}%"></span><span class="gres" style="left: {fuel.reserve * 100}%"></span></span>
      {#if fuel.under}<span class="hint warn">Below the {Math.round(fuel.reserve * 100)}% reserve.</span>{/if}
    </div>
    <div><span class="cap">Δv</span><span class="v">{dvWords(course.dv_m_s)}</span></div>
    <div><span class="cap">Peak</span><span class="v">{g(course.peak_g)}</span></div>
    <div><span class="cap">Dose</span><span class="v">{doseWords(course.dose_msv)}</span></div>
    <div><span class="cap">Light delay home</span><span class="v" data-light-delay>{spanWords(course.delay_home_s)}</span></div>
    <div><span class="cap">Closest to {starName}</span><span class="v">{sayNumber(course.closest_star_au, 0, { decimals: 2 })} AU</span></div>
  </div>
  <div class="cols">
    <div>
      <h5>Burns</h5>
      <ol class="burns" data-burns>{#each course.burns as b, j (j)}<li><span class="v">{whenWords(course.depart_s + b.at_s, now_s)}</span> {b.what}: {dvWords(b.dv_m_s)}{b.duration_s > 3600 ? `, lasting ${spanWords(b.duration_s)}` : ""}</li>{/each}</ol>
      {#if aero}
        {@const ds = worstDangers(aero.check)}
        <div class="aero" data-aerobrake={aero.check.verdict}>
          <h5>Or brake in the air</h5>
          <p>Skip the {dvWords(aero.saves_m_s)} arrival burn by aerocapture at {nameOf(plan.to)}: <strong data-level={aero.check.verdict}>{verdictWords(aero.check.verdict)}</strong>.</p>
          {#each ds as d (d.id)}<p class="hint">{d.why}. If it goes wrong ({chanceWords(d.chance.p)}): {d.if_wrong}.</p>{/each}
          {#if aero.check.would_pass?.length}<p class="hint">Safer with {aero.check.would_pass.join("; or ")}.</p>{/if}
          <p class="hint">Offered, never forbidden: the GM weighs it.</p>
        </div>
      {/if}
      {#if course.difficulty.reasons.length}<h5>Why it is {course.difficulty.label}</h5><ul>{#each course.difficulty.reasons as r (r)}<li>{r}</li>{/each}</ul>{/if}
    </div>
    <div>
      <h5>How the computer worked it out</h5>
      <ul data-why>{#each course.why as w, j (j)}<li>{w}</li>{/each}</ul>
      {#if plan.refused.length}<h5>Beyond this ship</h5><ul>{#each plan.refused as r, j (j)}<li>{r.why}</li>{/each}</ul>{/if}
      <p class="hint">Model: {plan.model.join("; ")}.</p>
    </div>
  </div>
</section>

<style>
  .detail {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 8px 0 4px;
  }
  .big {
    width: 100%;
    max-height: 520px;
    background: var(--sse-chart-ground, transparent);
    border: 1px solid var(--sse-rule);
  }
  .figs {
    display: flex;
    flex-wrap: wrap;
    gap: 14px 26px;
    border: 1px solid var(--sse-rule);
    padding: 10px 14px;
  }
  .figs > div {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  h5,
  .cap {
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
    font-weight: 500;
  }
  h5 {
    margin: 10px 0 4px;
  }
  .hint {
    color: var(--sse-ink-muted);
    font-size: 12px;
    margin: 0;
  }
  .v {
    font-family: var(--sse-font-mono, monospace);
  }
  .warn {
    color: var(--sse-accent-ink);
  }
  .fuel {
    min-width: 200px;
  }
  .gauge {
    display: block;
    width: 100%;
    position: relative;
    height: 9px;
    border: 1px solid var(--sse-ink);
  }
  .gauge .gfill {
    display: block;
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    background: var(--sse-ink);
  }
  .gauge .gfill.warn {
    background: var(--sse-accent);
  }
  .gauge .gres {
    display: block;
    position: absolute;
    top: -4px;
    bottom: -4px;
    width: 2px;
    background: var(--sse-accent);
  }
  .cols {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 16px;
  }
  .burns,
  ul {
    margin: 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 3px;
    line-height: 1.4;
  }
  .aero {
    border-left: 2px solid var(--sse-accent);
    padding-left: 8px;
    margin: 8px 0;
  }
  .aero strong[data-level="dangerous"] {
    color: var(--sse-alert, var(--sse-accent));
  }
  svg .orbit {
    fill: none;
    stroke: var(--sse-line, var(--sse-rule));
    stroke-width: 1;
  }
  svg .orbit.end {
    stroke: var(--sse-ink);
  }
  svg .star {
    fill: var(--sse-ink);
  }
  svg .belt {
    fill: none;
    stroke: var(--sse-ink-muted);
    stroke-opacity: 0.35;
    stroke-dasharray: 1 4;
  }
  svg .track {
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 2.5;
  }
  svg .burn {
    fill: var(--sse-ground);
    stroke: var(--sse-ink);
    stroke-width: 2;
  }
  svg .hazmark {
    fill: none;
    stroke: var(--sse-accent);
    stroke-dasharray: 3 2;
  }
  svg .endpt {
    fill: var(--sse-ink);
  }
  svg text {
    fill: var(--sse-ink);
    font-size: 12px;
  }
  svg .olabel {
    fill: var(--sse-ink-muted);
    font-family: var(--sse-title-font, serif);
    font-style: italic;
  }
</style>
