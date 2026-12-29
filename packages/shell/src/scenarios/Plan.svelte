<!--
  The plan against the planets (MS1): dates across, the distance between the two worlds up, so why ships leave when they
  do can be seen. Each ship is a line from the world it leaves to where the other is as it lands; below, when the
  tankers fly and who is at the base. Where the worlds are is the kernel's (`orbits_at`); this file only draws.
-->
<script lang="ts">
  import { apart, dateOf, formatDate, startOf, worldHere, fromPresent, sayNumber, sayText, type Calendar, type Scenario, type ScenarioCount, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";

  let { ctx, scene, sc, count, calendar, nameOf, at_s, ongo }: { ctx: ViewContext; scene: SystemScene; sc: Scenario; count: ScenarioCount; calendar: Calendar; nameOf: (a: string) => string; at_s: number; ongo: (s: number) => void } = $props();

  const day = $derived(calendar.day_s);
  const crossings = $derived(count.all.crossings);
  const home = $derived(count.home.flatMap((s) => s.crossings));
  // From a little before the first launch to a little after the last ship is home.
  const from_s = $derived(Math.min(count.all.first_launch_s ?? Infinity, ...crossings.map((c) => c.leave_s)) - 60 * day);
  const to_s = $derived(Math.max(...crossings.map((c) => c.arrive_s), ...home.map((c) => c.arrive_s)) + 60 * day);

  // The distance, asked of the kernel in batches of the most it takes at once.
  const POINTS = 192;
  const BATCH = 64;
  let far = $state<{ t: number; m: number }[]>([]);
  let why = $state("");
  // As text, so a scene replaced as its bodies move asks nothing again.
  const here = $derived(scene.subjects.map((s) => s.address));
  const from = $derived(worldHere(here, sc.from));
  const to = $derived(worldHere(here, sc.to));
  const system = $derived(scene.system);
  $effect(() => {
    const [a, b, f, t, sys] = [from_s, to_s, from, to, system];
    far = [];
    why = "";
    if (!f || !t) return void (why = `The distance is drawn while the system with ${nameOf(sc.from)} and ${nameOf(sc.to)} is open.`);
    let live = true;
    const times = Array.from({ length: POINTS }, (_, i) => a + ((b - a) * i) / (POINTS - 1));
    const batches = Array.from({ length: Math.ceil(POINTS / BATCH) }, (_, i) => times.slice(i * BATCH, (i + 1) * BATCH));
    void Promise.all(batches.map((ts) => ctx.session.orbitsAt(sys, ts.map((s) => fromPresent(s))))).then((all) => {
      if (!live) return;
      const out: { t: number; m: number }[] = [];
      all.forEach((r, i) => {
        if (r.ok) apart(r.bodies, f, t).forEach((m, k) => m !== null && out.push({ t: batches[i]![k]!, m }));
      });
      far = out;
      why = out.length ? "" : `Where ${nameOf(sc.from)} and ${nameOf(sc.to)} are could not be read, so the distance is not drawn.`;
    });
    return () => (live = false);
  });

  let width = $state(900);
  const small = $derived(width < 620);
  const L = $derived(small ? 4 : 112);
  const TOP = 44;
  const GROUND = $derived(small ? 210 : 246);
  const TANKERS = $derived(GROUND + 34);
  const BASE = $derived(GROUND + 72);
  const H = $derived(GROUND + 118);
  const x = (t: number) => L + ((t - from_s) / (to_s - from_s)) * (width - L - 8);
  const most = $derived(Math.max(1, ...far.map((p) => p.m)));
  const y = (m: number) => GROUND - 16 - (m / most) * (GROUND - 16 - TOP);
  const farAt = (t: number): number => {
    if (!far.length) return most * 0.6;
    const i = far.findIndex((p) => p.t >= t);
    if (i <= 0) return far[i < 0 ? far.length - 1 : 0]!.m;
    const [p, q] = [far[i - 1]!, far[i]!];
    return p.m + ((q.m - p.m) * (t - p.t)) / (q.t - p.t);
  };
  const line = $derived(far.map((p, i) => `${i ? "L" : "M"}${x(p.t)} ${y(p.m)}`).join(""));
  const dips = $derived(far.filter((p, i) => i > 0 && i < far.length - 1 && p.m < far[i - 1]!.m && p.m <= far[i + 1]!.m));
  const bare = (name: string) => name.replace(/^the /, "");
  // A moon comes close every month: said only where there is room to say it, as worlds that pass once in years.
  const closest = $derived(dips.length * 130 < width ? dips : []);

  const n = (v: number) => sayNumber(Math.round(v), 9);
  const month = (t: number) => {
    const d = dateOf(calendar, t);
    return `${(d.month ?? "").slice(0, 3)} ${d.year}`.trim();
  };
  const years = $derived.by(() => {
    const [a, b] = [dateOf(calendar, from_s).year, dateOf(calendar, to_s).year];
    const all = Array.from({ length: b - a }, (_, i) => ({ year: a + 1 + i, t: startOf(calendar, a + 1 + i, 1) }));
    return all.filter((yr) => x(yr.t) < width - 40);
  });
  const landings = $derived(
    count.steps.flatMap((s) => {
      if (!s.crossings.length) return [];
      const t = Math.min(...s.crossings.map((c) => c.arrive_s));
      const what = s.people.length ? `${n(s.people.length)} people` : s.landed_t ? `${n(s.landed_t)} t` : "nobody aboard";
      const right = x(t) > width - (small ? 84 : 170);
      return [{ id: s.id, t, x: x(t), y: y(farAt(t)), people: s.people.length > 0, right, text: small ? what : `${month(t)}: ${what}` }];
    }),
  );
  // Tanker campaigns that run at the same time sit one under the other, and are told as one.
  const flying = $derived.by(() => {
    const out: { id: string; a: number; b: number; row: number; n: number; text: string }[] = [];
    for (const s of count.steps) {
      if (!s.tankers || s.first_launch_s === null || s.last_launch_s === null) continue;
      const [a, b] = [s.first_launch_s, s.last_launch_s];
      const with_ = out.filter((o) => o.a < b && o.b > a);
      const head = with_[0];
      if (head) {
        head.n += s.tankers;
        head.text = `${n(head.n)}${small ? "" : " tanker flights"}`;
      }
      out.push({ id: s.id, a, b, row: with_.length, n: s.tankers, text: head ? "" : `${n(s.tankers)}${small ? "" : " tanker flights"}` });
    }
    // Where the next bar or the edge is too near for the words, the number alone.
    for (const o of out) if (o.text && Math.min(width, ...out.filter((q) => q.a > o.b).map((q) => x(q.a))) - x(o.b) < 128) o.text = n(o.n);
    return out;
  });
  // Who is at the base: machines alone from the first landing, then how many people, until the picture ends.
  const lane = $derived.by(() => {
    const first = count.first_landing_s;
    if (first === null || !sc.base) return [];
    const there = count.at_base.filter((p) => p.from_s < to_s);
    const cuts = [{ t: first, people: 0 }, ...there.map((p) => ({ t: p.from_s, people: p.people }))];
    return cuts.flatMap((c, i) => {
      const end = cuts[i + 1]?.t ?? to_s;
      const w = x(end) - x(c.t);
      const text = c.people ? (w > 74 ? `${n(c.people)} people` : w > 22 ? n(c.people) : "") : w > 90 ? "machines only" : "";
      return w > 0.5 ? [{ x: x(c.t), w, people: c.people, text }] : [];
    });
  });
  const seen = $derived(at_s > from_s && at_s < to_s ? x(at_s) : null);
  const told = $derived(
    `${nameOf(sc.from)} to ${nameOf(sc.to)}: ${count.steps.map((s, i) => `${sc.steps[i]!.name}, ${n(s.launches)} launches${s.crossings[0] ? `, leaving ${formatDate(calendar, s.crossings[0].leave_s)} and landing ${formatDate(calendar, s.crossings[0].arrive_s)}` : ""}`).join("; ")}.`,
  );
  function press(e: MouseEvent & { currentTarget: SVGSVGElement }) {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    if (px >= L) ongo(from_s + ((px - L) / (width - L - 8)) * (to_s - from_s));
  }
</script>

<figure bind:clientWidth={width} data-scenario-plan data-distances={far.length}>
  <!-- The dates it goes to are also buttons under "Step by step", for the keyboard. -->
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
  <svg {width} height={H} viewBox={`0 0 ${width} ${H}`} role="img" aria-label={told} onclick={press}>
    {#each years as yr (yr.year)}
      <line class="rule" x1={x(yr.t)} x2={x(yr.t)} y1={TOP - 26} y2={H - 22} />
      <text class="quiet" x={x(yr.t) + 4} y={H - 6}>{yr.year}</text>
    {/each}
    <path class="far" d={line} />
    <line class="ground" x1={L} x2={width - 8} y1={GROUND} y2={GROUND} />
    {#if small}
      <text x={L} y={GROUND - 6}>{nameOf(sc.from)}</text>
      {#if far[0]}<text x={L} y={y(far[0].m) - 10}>{bare(nameOf(sc.to))}</text>{/if}
    {:else}
      <text x="0" y={GROUND + 5}>{nameOf(sc.from)}</text>
      {#if far[0]}<text x="0" y={y(far[0].m) + 5}>{bare(nameOf(sc.to))}</text>{/if}
      <text x="0" y={TANKERS + 5}>Tankers fly</text>
      {#if lane.length}<text x="0" y={BASE + 5}>At the base</text>{/if}
    {/if}
    {#each crossings as c (c.construct + c.leave_s)}
      <line class="ship" class:many={crossings.length > 8} x1={x(c.leave_s)} y1={GROUND} x2={x(c.arrive_s)} y2={y(farAt(c.arrive_s))} />
    {/each}
    {#each home as c (c.construct + c.leave_s)}
      <line class="home" x1={x(c.leave_s)} y1={y(farAt(c.leave_s))} x2={x(c.arrive_s)} y2={GROUND} />
    {/each}
    {#if !small}
      {#each closest as p (p.t)}
        {#if x(p.t) > L + 50 && x(p.t) < width - 70}
          <text class="quiet" x={x(p.t)} y={y(p.m) - 66} text-anchor="middle">closest</text>
          <text class="quiet" x={x(p.t)} y={y(p.m) - 49} text-anchor="middle">{sayText(p.m, "length")}</text>
        {/if}
      {/each}
    {/if}
    {#each landings as l (l.id)}
      <circle class="land" cx={l.x} cy={l.y} r={l.people ? 7 : 5} />
      <text x={l.right ? width - 6 : l.x + 12} y={l.y + (l.right ? 26 : 17)} text-anchor={l.right ? "end" : "start"}>{l.text}</text>
    {/each}
    {#each flying as f (f.id)}
      <rect class="tankers" x={x(f.a)} y={TANKERS - 11 + f.row * 13} width={Math.max(3, x(f.b) - x(f.a))} height="11" />
      {#if f.text}<text x={x(f.b) + 6} y={TANKERS}>{f.text}</text>{/if}
    {/each}
    {#each lane as b (b.x)}
      <rect class:people={b.people > 0} class:alone={!b.people} x={b.x} y={BASE - 11} width={b.w} height="22" />
      {#if b.text}<text class:on={b.people > 0} x={b.x + b.w / 2} y={BASE + 5} text-anchor="middle">{b.text}</text>{/if}
    {/each}
    {#if seen !== null}<line class="seen" x1={seen} x2={seen} y1={TOP - 26} y2={H - 22} data-scenario-seen />{/if}
  </svg>
  {#if why}<figcaption>{why}</figcaption>{/if}
</figure>

<style>
  figure {
    margin: 24px 0 0;
    border-block: var(--sse-line) solid var(--sse-rule);
    padding: 10px 0;
    min-width: 0;
    overflow: hidden;
  }
  svg {
    display: block;
    cursor: pointer;
  }
  text {
    font: 13px var(--sse-font-body);
    fill: var(--sse-ink);
    paint-order: stroke;
    stroke: var(--sse-ground);
    stroke-width: 4px;
    stroke-linejoin: round;
  }
  .quiet {
    font-size: 12px;
    fill: var(--sse-ink-muted);
  }
  text.on {
    stroke: none;
    fill: var(--sse-ground);
  }
  .rule {
    stroke: var(--sse-rule);
  }
  .far {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 2.5;
  }
  .ground {
    stroke: var(--sse-ink);
    stroke-width: 2.5;
  }
  .ship {
    stroke: var(--sse-map-1);
    stroke-width: 1.8;
  }
  .ship.many {
    stroke-width: 1;
  }
  .home {
    stroke: var(--sse-ink);
    stroke-width: 1.6;
    stroke-dasharray: 5 4;
  }
  .land,
  .people {
    fill: var(--sse-map-1);
  }
  .tankers {
    fill: var(--sse-map-2);
  }
  .alone {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 1.5;
  }
  .seen {
    stroke: var(--sse-accent);
    stroke-width: 1.5;
  }
  figcaption {
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
</style>
