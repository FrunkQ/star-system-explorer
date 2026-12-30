<!--
  The places of the world picked on the map (TV20, ship flight design 8D): orbits, things there, the ground, a dive,
  L-points and a point in space, each with whether this ship can reach it from where it is and why not. Out-of-reach
  places stay in the list, dimmed, with the reason and the way out; the GM may still pick one (the computer flies it
  honestly to whatever end the physics gives), a player seat cannot. The GM can also simply Move the ship there.
  Every figure and verdict is the kernel's (`places_for`). Presentation only.
-->
<script lang="ts">
  import { say, placesInOrder, verdictWord, moveState, spanWords, type PlaceRow, type PlacesFound, type SiteSpots, type ViewContext } from "../../../ui-contract/src/index.ts";

  let {
    ctx,
    ask,
    picked = null,
    gm = false,
    moving = null,
    sites,
    onpick,
    onmove,
  }: {
    ctx: ViewContext;
    ask: Parameters<NonNullable<ViewContext["session"]["placesFor"]>>[0] | null;
    picked?: string | null;
    gm?: boolean;
    /** Moving a construct (the GM's teleport): its name; every place offers Move instead of being picked to fly to. */
    moving?: string | null;
    /** Where the world's hand-made places stand, so a ship can be put at one. */
    sites?: SiteSpots;
    onpick: (p: PlaceRow) => void;
    onmove?: (p: PlaceRow) => void;
  } = $props();

  let found = $state.raw<PlacesFound | null>(null);
  let failed = $state<string | null>(null);
  let gen = 0;
  $effect(() => {
    const a = ask;
    const g = ++gen;
    if (!a || !ctx.session.placesFor) return void ((found = null), (failed = null));
    ctx.session.placesFor(a).then((r) => {
      if (g !== gen) return;
      if (!r.ok) return void ((failed = r.message), (found = null));
      failed = null;
      found = r.places as unknown as PlacesFound;
    });
  });
  const rows = $derived(placesInOrder(found));
  const key = (p: PlaceRow) => `${p.kind}:${p.target.l_point ?? p.target.id ?? p.name}`;
  const KIND: Record<string, string> = { low_orbit: "Orbit", sync_orbit: "Orbit", high_orbit: "Orbit", l_point: "L-point", construct: "Station or ship", dock: "Dock", site: "Site", ground: "Ground", dive: "Into the air", point: "Point in space" };
  const km = (m: number) => say(m, "length", { class: "planet", what: "orbit" }).text;
  function figures(p: PlaceRow): string {
    const f = p.figures ?? {};
    const out: string[] = [];
    // The name already says how high an orbit is.
    if (f.altitude_m !== undefined) {
      if (!/km/.test(p.name)) out.push(`${km(f.altitude_m)} up`);
    } else if (f.radius_m !== undefined) out.push(`${km(f.radius_m)} from the centre`);
    if (f.period_s !== undefined) out.push(`once round in ${spanWords(f.period_s)}`);
    if (f.dock_speed_m_s !== undefined) out.push(`goes at ${say(f.dock_speed_m_s, "speed").text}`);
    if (f.distance_m !== undefined) out.push(`${km(f.distance_m)} away`);
    if (f.gravity_g !== undefined) out.push(`${Math.round(f.gravity_g * 100) / 100} g`);
    return out.join(" · ");
  }
</script>

<section class="places" data-places={found?.body ?? ""} aria-label="Places at {found?.name ?? 'this world'}">
  {#if failed}<p class="warn" data-places-failed>{failed}</p>{/if}
  {#if found}
    <h4>Places at {found.name}</h4>
    <ul>
      {#each rows as p (key(p))}
        {@const k = key(p)}
        {@const can = p.verdict.can}
        <li class:no={can === "no"} class:picked={picked === k} data-place-kind={p.kind} data-verdict={can}>
          <button type="button" class="pick" aria-pressed={picked === k} disabled={(can === "no" && !gm) || !!moving} onclick={() => onpick(p)} data-place-pick={k}>
            <span class="kind">{KIND[p.kind] ?? p.kind}</span>
            <b>{p.name}</b>
            {#if figures(p)}<span></span><span class="muted small">{figures(p)}</span>{/if}
          </button>
          <span class="verdict" data-can={can}>{verdictWord(p.verdict)}</span>
          <span class="words small">{p.verdict.words}.{#if p.verdict.way_out?.length}{" "}<span class="muted">Way out: {p.verdict.way_out.join("; ")}.</span>{/if}{#each p.notes ?? [] as n, i (i)}{" "}<span class="muted">{n[0]!.toUpperCase() + n.slice(1)}.</span>{/each}</span>
          {#if gm && onmove && moveState(p, 0, sites)}<button type="button" class="quiet-btn small" class:strong={!!moving} data-move={k} title="GM only: put it here at once, not flown" onclick={() => onmove(p)}>Move {moving ?? "the ship"} here</button>
          {:else if moving}<span class="muted small">Not a place a ship can be put directly yet.</span>{/if}
        </li>
      {/each}
    </ul>
  {:else if ask && !failed}<p class="muted" data-places-asking>Finding the places at this world…</p>{/if}
</section>

<style>
  .places {
    min-width: 0;
  }
  h4 {
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
    margin: 0 0 6px;
    font-weight: 500;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--sse-rule);
  }
  li {
    display: grid;
    grid-template-columns: minmax(14em, 1fr) max-content minmax(12em, 2fr) max-content;
    gap: 4px 12px;
    align-items: baseline;
    padding: 6px 0;
    border-bottom: 1px solid var(--sse-rule);
  }
  li.no {
    opacity: 0.6;
  }
  li.picked {
    background: color-mix(in srgb, var(--sse-accent) 14%, transparent);
  }
  .pick {
    font: inherit;
    color: var(--sse-ink);
    background: none;
    border: 0;
    text-align: left;
    cursor: pointer;
    display: grid;
    grid-template-columns: 7.5em 1fr;
    gap: 0 8px;
    align-items: baseline;
    padding: 2px 0;
    min-height: 32px;
  }
  .pick:disabled {
    cursor: not-allowed;
  }
  .kind {
    font-size: 11px;
    color: var(--sse-ink-muted);
  }
  .verdict {
    font-family: var(--sse-font-mono, monospace);
    font-size: 11px;
    padding: 1px 8px;
    border: 1px solid currentColor;
    border-radius: 10px;
  }
  .verdict[data-can="cost"] {
    color: var(--sse-accent);
  }
  .verdict[data-can="no"] {
    color: var(--sse-alert, var(--sse-accent));
  }
  .small {
    font-size: 12px;
  }
  .muted {
    color: var(--sse-ink-muted);
  }
  .warn {
    color: var(--sse-alert, var(--sse-accent));
  }
  .quiet-btn.strong {
    border-color: var(--sse-ink);
  }
  .quiet-btn {
    font: inherit;
    font-size: 12px;
    min-height: 30px;
    padding: 0 10px;
    border: 1px solid var(--sse-rule);
    background: transparent;
    color: var(--sse-ink);
    cursor: pointer;
  }
  @media (max-width: 640px) {
    li {
      grid-template-columns: 1fr max-content;
    }
    .words {
      grid-column: 1 / -1;
    }
  }
</style>
