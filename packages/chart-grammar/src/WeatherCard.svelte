<!-- The Weather section of the info panel (WX0; audioscope and ground weather design, section 25): what it is like at
     the place someone pressed, whether a person can stand in it, what is on its way and what the place is usually like.
     One section of the one card, the same at the World and the Ground levels and in every style; the words come from
     ui-contract/src/place-weather.ts, the figures from the kernel. -->
<script lang="ts">
  import { weatherWords, type PlaceWeather } from "../../ui-contract/src/index.ts";

  let {
    where,
    weather,
    busy = false,
    failed = null,
    storm = null,
    shown = null,
    follow = false,
    hour = null,
    over = null,
    onclose,
  }: {
    /** The place, named or by its latitude and longitude. */
    where: string;
    weather: PlaceWeather | null;
    busy?: boolean;
    failed?: string | null;
    /** The storm whose mark was pressed. */
    storm?: { name: string; says: string; track: string; why: string } | null;
    /** The GM's say over what the players get of it: the forecast and the year too, or only what it is like there. */
    shown?: { on: boolean; set: (on: boolean) => void } | null;
    /** A press elsewhere brings the card back to its heading (the World level, where the section leads the card). */
    follow?: boolean;
    /** The local hour in view, 0 to 24 (the Ground level has one). */
    hour?: number | null;
    /** The share of the sky over the place that the cloud drawn hides, 0 to 1 (the Ground level in True has one). */
    over?: number | null;
    onclose?: () => void;
  } = $props();

  let head = $state<HTMLElement>();
  $effect(() => {
    void where;
    if (follow) head?.scrollIntoView({ block: "nearest" });
  });

  const w = $derived(weather ? weatherWords(weather, hour, over) : null);
</script>

<section class="weather" data-weather-card data-busy={busy || undefined} aria-label="Weather at {where}">
  <h3 bind:this={head}>{w?.title ?? "Weather"} <span class="where" data-weather-where>{where}</span>{#if onclose}<button type="button" class="close" aria-label="Close the weather" title="Close the weather" onclick={onclose}>✕</button>{/if}</h3>
  {#if storm}
    <div class="storm" data-weather-storm title={storm.why}>
      <b>{storm.name}</b> {storm.says}. {storm.track}
    </div>
  {/if}
  {#if failed}<p class="quiet" data-weather-failed>No weather read here: {failed}</p>{/if}
  {#if busy && !w}<p class="quiet">Reading the weather…</p>{/if}
  {#if w}
    {#if w.outside}
      <p class="outside {w.outside.level}" data-outside={w.outside.level} title={w.outside.more}><b>{w.outside.says}</b>{#if w.outside.why}: {w.outside.why}{/if}</p>
    {/if}
    <dl data-weather-now>
      {#each [...w.now, ...w.sea] as l (l.id)}<dt>{l.label}</dt><dd data-weather={l.id} title={l.more}>{l.says}</dd>{/each}
    </dl>
    {#if w.coming}
      <h4>Coming</h4>
      {#if w.coming.length}
        <ul data-weather-coming>
          {#each w.coming as s (s.id)}<li class:here={s.here} title={s.more}><b>{s.label}</b> {s.says}</li>{/each}
        </ul>
      {:else}<p class="quiet" data-weather-coming>{w.calm}</p>{/if}
    {/if}
    {#if w.year}
      <h4>Through the year</h4>
      <dl data-weather-year>
        {#each w.year as y (y.id)}<dt class:now={y.now}>{y.label}</dt><dd class:now={y.now}>{y.says}{#if y.now && w.year.length > 1}<span class="tag">now</span>{/if}</dd>{/each}
      </dl>
    {/if}
    {#if shown}
      <label class="players"><input type="checkbox" checked={shown.on} onchange={(e) => shown.set(e.currentTarget.checked)} data-weather-show /> Players see the forecast and the year too</label>
    {/if}
  {/if}
</section>

<style>
  .weather {
    margin: 8px 0 12px;
    padding-bottom: 10px;
    border-bottom: var(--sse-line) solid var(--sse-rule);
    font-size: 13px;
  }
  h3,
  h4 {
    margin: 0 0 4px;
    font-size: 13px;
  }
  h3 {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: 15px;
  }
  h4 {
    margin-top: 10px;
    color: var(--sse-ink-muted);
    font-weight: 600;
  }
  .where {
    flex: 1;
    min-width: 0;
    font-family: var(--sse-font-mono);
    font-size: 12px;
    font-weight: 400;
    color: var(--sse-ink-muted);
  }
  .close {
    align-self: center;
    min-width: 32px;
    min-height: 32px;
    font: inherit;
    color: var(--sse-ink-muted);
    background: transparent;
    border: 0;
    cursor: pointer;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 3px 12px;
    margin: 0;
  }
  dt {
    color: var(--sse-ink-muted);
  }
  dd {
    margin: 0;
  }
  .outside {
    margin: 0 0 8px;
    padding: 6px 8px;
    border-left: 3px solid var(--sse-ink-muted);
    background: var(--sse-ground-raised);
  }
  .outside.safe {
    border-left-color: var(--sse-ok, var(--sse-ink));
  }
  .outside.suit,
  .outside.deadly {
    border-left-color: var(--sse-accent);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 3px;
  }
  .storm {
    margin-bottom: 8px;
  }
  .now {
    color: var(--sse-ink);
    font-weight: 600;
  }
  .tag {
    margin-left: 6px;
    padding: 0 6px;
    border: 1px solid var(--sse-ink-faint);
    border-radius: 9px;
    font-size: 11px;
    font-weight: 400;
    color: var(--sse-ink-muted);
  }
  .players {
    display: block;
    margin-top: 10px;
  }
  .quiet {
    margin: 0;
    color: var(--sse-ink-muted);
  }
</style>
