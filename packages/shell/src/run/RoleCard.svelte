<!--
  The role card (PB7, design 7.3): opens from a role's heading on the Switchboard, or from "+ Add a role", and holds
  what the old Seats dialog held, in order of use: the name; what it knows (its own knowledge, starting with nothing
  for fog of war, or what another role knows); the one layout its screens open; its links; and under More, what it
  may ask for, a brand, tabletops, sealed (when it is made), the quick switches, its discoveries and tonight's
  redirect. Look and sensors come with looks (PB10) and bands on players' screens; the card says so.
-->
<script lang="ts">
  import { oldScreens } from "../../../chart-grammar/src/index.ts";
  import LogoPicker from "../../../chart-grammar/src/LogoPicker.svelte";
  import { isOldScreen } from "../atlas/kitlook.ts";
  import { ATLAS_LOOKS } from "../atlas/looks.ts";
  import { SHIPPED_LAYOUTS, SHIPPED_PALETTES, STARTER_KITS, tubePalette, resolveKit, type Palette, EVERYONE, LIVE_OVERRIDES, checkBrand, embedOrigins, redirect, withEmbed, EVERY_ROLE, READY_ROLES, readyMade, alsoPlays, type ReadyRole, type Workspace, type Board, type SeatBrand, type SeatPort, type TablePort } from "../../../ui-contract/src/index.ts";

  import { addReady } from "./ready.ts";

  let { table, seats, role, ws, onclose }: { table: TablePort; seats: SeatPort; role: string | null; ws?: Workspace; onclose: (made?: string) => void } = $props();
  // The interface a role wears (AT14): a kit, and one of its palettes as swatches; the first is the kit's default.
  function palettesOf(kit: string | undefined): Palette[] {
    if (!kit) return [];
    try {
      const doc = resolveKit(kit);
      const own = (doc.palettes ?? []).flatMap((p) => (typeof p === "string" ? SHIPPED_PALETTES.filter((x) => x.id === p) : [p]));
      // An old screen wears the campaign's setting unless the role takes a palette of its own.
      const look = ATLAS_LOOKS.find((t) => t.id === doc.look);
      return look && isOldScreen(look) ? [tubePalette(oldScreens.now), ...own] : own;
    } catch {
      return [];
    }
  }

  const LAYOUTS = SHIPPED_LAYOUTS;

  const plan = $derived(seats.plan());
  const seat = $derived(role ? plan.seats.find((s) => s.id === role) : undefined);
  const making = $derived(role === null);
  const fog = $derived(seats.fog());
  const board = $derived(table.state.board as Board);
  const others = $derived(plan.seats.filter((s) => s.authority !== "gm" && s.id !== role));
  const labelOf = (id: string) => (id === "table" ? "Table" : (plan.seats.find((s) => s.id === id)?.label ?? id));

  // A new role's fields.
  let label = $state("");
  // A new role starts with what the table has: one that knew nothing read as a broken screen (Mr. Wagyu, 1 Jan 2027).
  let knows = $state<"fog" | "own" | "crew" | string>("crew");
  let layout = $state("");
  let sealed = $state(false);
  let problem = $state("");
  // More, closed by default.
  let more = $state(false);
  let names = $state(true);
  let autoNames = $state(false);
  let brandName = $state("");
  let brandLogo = $state<string | undefined>(undefined);
  let brandMono = $state(false);
  let brandAccent = $state("");
  let brandMotto = $state("");
  let tabletops = $state("");
  $effect(() => {
    if (!seat) return;
    names = seat.may_send.includes("set_value");
    autoNames = !!seat.auto_approve?.length;
    brandName = seat.brand?.name ?? "";
    brandLogo = seat.brand?.logo;
    brandMono = !!seat.brand?.mono;
    brandAccent = seat.brand?.accent ?? "";
    brandMotto = seat.brand?.motto ?? "";
    tabletops = (seat.embed_origins ?? []).join(" ");
  });
  $effect(() => {
    if (making && !fog && knows === "fog") knows = "own";
  });

  function brandOf(): { brand?: SeatBrand; bad: string[] } {
    const brand = brandName.trim() ? { name: brandName.trim(), ...(brandLogo ? { logo: brandLogo, ...(brandMono ? { mono: true } : {}) } : {}), ...(brandAccent ? { accent: brandAccent } : {}), ...(brandMotto.trim() ? { motto: brandMotto.trim() } : {}) } : undefined;
    return { ...(brand ? { brand } : {}), bad: brand ? checkBrand(brand) : [] };
  }
  function origins(): { list: string[]; bad: string[] } {
    const vtt = embedOrigins(tabletops.split(/[\s,]+/));
    return { list: vtt.origins, bad: vtt.problems };
  }
  function saveBrand() {
    if (!seat) return;
    const b = brandOf();
    if (b.bad.length) return void (problem = `Brand: ${b.bad.join("; ")}.`);
    problem = "";
    seats.update(seat.id, { brand: b.brand ?? null });
  }
  function saveTabletops() {
    if (!seat) return;
    const o = origins();
    if (o.bad.length) return void (problem = `Tabletop addresses: ${o.bad.join("; ")}.`);
    problem = "";
    seats.update(seat.id, { embedOrigins: o.list });
  }

  async function make(e: SubmitEvent) {
    e.preventDefault();
    if (!label.trim()) return void (problem = "Give the role a name, for example Sensors, Empire: Vesh or Wall screen.");
    const o = origins();
    if (o.bad.length) return void (problem = `Tabletop addresses: ${o.bad.join("; ")}.`);
    const b = brandOf();
    if (b.bad.length) return void (problem = `Brand: ${b.bad.join("; ")}.`);
    const scope = table.live();
    const bad = await seats.add({
      label: label.trim(),
      ...(knows === "fog" && fog ? { fog } : {}),
      ...(knows === "crew" ? { withTable: true } : knows !== "fog" && knows !== "own" ? { audience: knows } : {}),
      names,
      autoNames: autoNames && "scope" in scope ? [scope.scope] : [],
      screens: layout ? [layout] : [],
      sealed,
      embedOrigins: o.list,
      ...(b.brand ? { brand: b.brand } : {}),
    });
    problem = bad ?? "";
    if (!bad) onclose(seats.plan().seats.at(-1)?.id);
  }

  // The ready-made roles (CN2): a press makes one, and the card stays for the next.
  let busy = $state(false);
  async function ready(r: ReadyRole) {
    if (busy) return;
    busy = true;
    const got = await addReady(seats, ws, r).finally(() => (busy = false));
    problem = "problem" in got ? got.problem : "";
  }
  // The other roles its screen plays too (CN2). Sealed roles and other GM screens play only themselves.
  const canPlay = $derived(seat ? alsoPlays(plan, { ...seat, plays: EVERY_ROLE }) : []);
  const playsNow = $derived(seat ? alsoPlays(plan, seat).map((s) => s.id) : []);
  function setPlays(id: string, on: boolean) {
    if (seat) seats.update(seat.id, { plays: on ? [...playsNow, id] : playsNow.filter((x) => x !== id) });
  }

  // Discoveries of a fog-of-war role, read back from the kernel's scene for its audience.
  const foggy = $derived(seat ? plan.audiences.find((a) => a.id === seat.audience && a.id !== EVERYONE && a.starts_with) : undefined);
  let found = $state<string[]>([]);
  $effect(() => {
    const a = foggy?.id;
    if (a) void seats.discovered(a).then((x) => (found = x));
  });
  async function mark(address: string, on: boolean) {
    if (!foggy) return;
    problem = (await seats.discover(foggy.id, address, on)) ?? "";
    found = await seats.discovered(foggy.id);
  }

  const ownWords = $derived(!seat ? "" : seat.audience === EVERYONE ? "what everyone has been shown" : seat.audience === seat.id ? (foggy ? "its own discoveries (fog of war)" : "its own knowledge") : `what ${plan.audiences.find((a) => a.id === seat.audience)?.label ?? seat.audience} knows`);
  const knowsWords = $derived(ownWords + (seat?.with_table ? ", and what everyone has been shown" : "") + (playsNow.length ? ", and what each role it plays knows" : ""));
  const requests = $derived(seat ? seats.requests().filter((r) => r.seat === seat.id) : []);
  const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onclose());
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section class="card" role="group" aria-label={making ? "Add a role" : `Role: ${seat?.label ?? role}`} data-role-card={role ?? "new"} onkeydown={key}>
  <header>
    <b>{making ? "Add a role" : role === "table" ? "Table" : seat?.label}</b>
    <button type="button" class="quiet" aria-label="Close" data-role-card-close onclick={() => onclose()}>×</button>
  </header>

  {#if making}
    <div class="ready" role="group" aria-label="Ready-made roles" data-ready-roles>
      {#each READY_ROLES as r (r.does)}
        {@const had = readyMade(plan, r)}
        <button type="button" disabled={busy || !!had} data-ready={r.does} onclick={() => ready(r)}><b>{r.label}{#if had}<span class="sub">&nbsp;· added</span>{/if}</b><span class="sub">{r.says}</span></button>
      {/each}
    </div>
    <p class="sub">Or one of your own:</p>
    <form onsubmit={make}>
      <label>Name <input bind:value={label} placeholder="Sensors, Empire: Vesh, Wall screen" data-role-name /></label>
      <label
        >Knows
        <select bind:value={knows} data-role-knows>
          <option value="crew">What everyone has been shown, and its own</option>
          <option value={EVERYONE}>What everyone has been shown</option>
          <option value="own">Its own knowledge</option>
          {#if fog}<option value="fog">Nothing, until you mark what it discovers (fog of war)</option>{/if}
          {#each plan.audiences.filter((a) => a.id !== EVERYONE) as a (a.id)}<option value={a.id}>What {a.label} knows</option>{/each}
        </select>
      </label>
      {#if !fog}<p class="hint">The campaign's data views have none that shows nothing, so fog of war is not on offer.</p>{/if}
      <label
        >Layout
        <select bind:value={layout} data-role-layout>
          {#each LAYOUTS as l (l.file)}<option value={l.file}>{l.label}</option>{/each}
        </select>
      </label>
      <label class="check"><input type="checkbox" bind:checked={sealed} data-role-sealed /> Sealed: its screens get finished scenes only, never the seed (needs you online)</label>
      <details bind:open={more}>
        <summary>More</summary>
        {@render moreFields()}
      </details>
      <button type="submit" class="pri" data-role-add>Add role</button>
    </form>
  {:else if seat}
    <div class="rows">
      <label>Name <input value={seat.label} disabled={seat.id === "table"} data-role-name onchange={(e) => seats.update(seat.id, { label: e.currentTarget.value })} /></label>
      <p class="row"><span class="k">Knows</span> <span data-role-knows>{knowsWords}</span>{#if seat.sealed}<span class="sub"> · sealed</span>{/if}</p>
      {#if seat.authority === "player" && seat.audience !== EVERYONE}<label class="check"><input type="checkbox" data-role-with-table checked={!!seat.with_table} onchange={(e) => seats.update(seat.id, { withTable: e.currentTarget.checked })} /> Also knows what everyone has been shown</label>{/if}
      <label
        >Layout
        <select value={seat.screens?.[0] ?? ""} data-role-layout onchange={(e) => seats.update(seat.id, { screen: e.currentTarget.value || null })}>
          {#each LAYOUTS as l (l.file)}<option value={l.file}>{l.label}</option>{/each}
          {#if seat.screens?.[0] && !LAYOUTS.some((l) => l.file === seat.screens?.[0])}<option value={seat.screens[0]}>{seat.screens[0]}</option>{/if}
        </select>
      </label>
      <label
        >Interface
        <select value={seat.kit ?? ""} data-role-kit onchange={(e) => seats.update(seat.id, { kit: e.currentTarget.value || null })} title="How its screens look and move: the kit's layouts, look and controls">
          <option value="">Plain (the chart room)</option>
          {#each STARTER_KITS as k (k.id)}<option value={k.id}>{k.name}</option>{/each}
          {#if seat.kit && !STARTER_KITS.some((k) => k.id === seat.kit)}<option value={seat.kit}>{seat.kit}</option>{/if}
        </select>
      </label>
      {#if palettesOf(seat.kit).length}
        {@const pals = palettesOf(seat.kit)}
        <div class="row swatches" role="radiogroup" aria-label="Palette" data-role-palettes>
          {#each pals as p, i (p.id)}
            {@const on = (seat.palette ?? pals[0]!.id) === p.id}
            <button type="button" class="swatch" role="radio" aria-checked={on} title={p.name} data-role-palette={p.id} onclick={() => seats.update(seat.id, { palette: i === 0 ? null : p.id })} style:background={p.tokens.ground} style:color={p.tokens.ink} style:border-color={on ? p.tokens.accent : p.tokens["ink-muted"]}><span style:background={p.tokens.accent}></span>{#if p.tokens.alert && p.tokens.alert !== p.tokens.accent}<span style:background={p.tokens.alert}></span>{/if}{p.name}</button>
          {/each}
        </div>
      {/if}
      {#if canPlay.length}
        <fieldset class="plays" data-role-plays>
          <legend>Its screen also plays</legend>
          {#if canPlay.length > 1 || seat.plays === EVERY_ROLE}<label class="check"><input type="checkbox" data-plays={EVERY_ROLE} checked={seat.plays === EVERY_ROLE} onchange={(e) => seats.update(seat.id, { plays: e.currentTarget.checked ? EVERY_ROLE : null })} /> Every role</label>{/if}
          {#each canPlay as o (o.id)}<label class="check"><input type="checkbox" data-plays={o.id} disabled={seat.plays === EVERY_ROLE} checked={playsNow.includes(o.id)} onchange={(e) => setPlays(o.id, e.currentTarget.checked)} /> {o.label}</label>{/each}
          {#if playsNow.length}<p class="hint">A tab for each on that screen. It knows whatever any of them knows.</p>{/if}
        </fieldset>
      {/if}
      <p class="row sub">Sensors: a role's bands come with sensors.</p>
      {#if table.state.link}
        <p class="row links">
          <span class="k">Links</span>
          {#each table.links(seat.id) as l (l.href)}
            <a href={l.href} target="_blank" rel="noopener" data-seat-link={seat.id}>join link</a>
            {#if seat.embed_origins?.length}<a href={withEmbed(l.href)} target="_blank" rel="noopener" data-seat-embed={seat.id} title="Paste this into the tabletop's web or iframe tool">tabletop link</a>{/if}
          {/each}
        </p>
      {/if}
      {#each requests as r (r.from + r.id)}
        <p class="row req" data-request={r.id}>
          Asks: {r.words}
          <button type="button" onclick={() => seats.answer(r.id, r.from, true)}>Approve</button>
          <button type="button" class="quiet" onclick={() => seats.answer(r.id, r.from, false)}>Decline</button>
        </p>
      {/each}
      <details bind:open={more}>
        <summary>More</summary>
        {@render moreFields()}
        <div class="live" title="Live: sent to this role's screens now, never saved">
          {#each LIVE_OVERRIDES as o (o.param)}
            <label class="check"
              ><input
                type="checkbox"
                data-live={`${seat.id}:${o.param}`}
                checked={seat.live?.[o.param] === o.on}
                onchange={(e) => {
                  const { [o.param]: _x, ...rest } = seat.live ?? {};
                  seats.setLive(seat.id, e.currentTarget.checked ? { ...rest, [o.param]: o.on } : rest);
                }}
              />
              {o.label}</label
            >
          {/each}
        </div>
        <label
          >Tonight its sends go to
          <select value={board.redirects[seat.id] ?? ""} data-role-redirect onchange={(e) => table.act((b) => redirect(b, seat.id, e.currentTarget.value || null))}>
            <option value="">its own screens</option>
            {#each others as o (o.id)}<option value={o.id}>{labelOf(o.id)}'s screens</option>{/each}
          </select>
        </label>
        {#if foggy}
          <fieldset class="disc">
            <legend>Discoveries</legend>
            <p class="hint">Tick what {seat.label} has found. A planet brings its moons. Each tick is an event, so the history says when they learned it.</p>
            {#each seats.bodies() as b (b.address)}
              <label class="check"><input type="checkbox" aria-label="{b.label} known to {seat.label}" checked={found.includes(b.address)} onchange={(e) => mark(b.address, e.currentTarget.checked)} /> {b.label}</label>
            {/each}
          </fieldset>
        {/if}
        {#if seat.id !== "table"}<button type="button" class="quiet danger" data-role-remove onclick={() => (seats.remove(seat.id), onclose())}>Remove this role</button>{/if}
      </details>
    </div>
  {/if}
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
</section>

{#snippet moreFields()}
  {#if seat && seat.id !== "table" && !seat.sealed}
    <label class="check" title="Its screens see and do everything the GM can: another GM screen. Its link is then as powerful as yours; share it only with a co-GM."><input type="checkbox" checked={seat.authority === "gm"} data-role-full-control onchange={(e) => seats.update(seat.id, { fullControl: e.currentTarget.checked })} /> Full control (another GM screen)</label>
  {/if}
  <label class="check"><input type="checkbox" bind:checked={names} data-role-names onchange={() => seat && seats.update(seat.id, { names })} /> May suggest names</label>
  <label class="check"><input type="checkbox" bind:checked={autoNames} disabled={!names} onchange={() => { const sc = table.live(); if (seat) seats.update(seat.id, { autoNames: autoNames && "scope" in sc ? [sc.scope] : [] }); }} /> Its names apply without asking</label>
  <label>Brand on its screens <input bind:value={brandName} maxlength="40" placeholder="A faction or ship name (optional)" data-role-brand onchange={saveBrand} /></label>
  {#if brandName.trim()}
    <LogoPicker label="Logo" none="None" value={brandLogo ?? ""} naming={false} onpick={(l) => ((brandLogo = l?.logo), (brandMono = !!l?.mono), saveBrand())} />
    <label>Motto, one line under the name <input bind:value={brandMotto} maxlength="60" placeholder="Moving cargo since 2240" data-role-motto onchange={saveBrand} /></label>
    <label class="check">Accent <input type="color" value={brandAccent || "#b5462b"} data-role-accent onchange={(e) => ((brandAccent = e.currentTarget.value), saveBrand())} /> <span class="sub">for rules and stamps on its letterhead</span></label>
  {/if}
  <label>Tabletops it may sit inside <input bind:value={tabletops} placeholder="https://tabletop.example.com" data-role-tabletops onchange={saveTabletops} /></label>
  <p class="hint">The exact web address of each virtual tabletop, separated by spaces. Its tabletop link then shows the view there with nothing else round it, and refuses any other site.</p>
{/snippet}

<style>
  .ready {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 6px;
  }
  .ready button {
    display: grid;
    gap: 2px;
    align-content: start;
    min-height: 44px;
    padding: 8px 10px;
    text-align: left;
  }
  .ready button:disabled {
    opacity: 0.6;
  }
  .ready + .sub {
    margin: 10px 0 4px;
  }
  .plays {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .plays .hint {
    flex-basis: 100%;
    margin: 0;
  }
  .card {
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    box-shadow: var(--sse-card-shadow);
    padding: 0 12px 12px;
    font-size: 13px;
    animation: grow var(--sse-motion) var(--sse-ease);
    transform-origin: top left;
  }
  @keyframes grow {
    from {
      opacity: 0;
      transform: scale(0.97);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .card {
      animation: none;
    }
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 8px 0;
    font-family: var(--sse-font-display);
    font-size: 16px;
  }
  form,
  .rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 2px;
    color: var(--sse-ink-muted);
    font-size: 12px;
  }
  label.check {
    flex-direction: row;
    align-items: center;
    gap: 6px;
    color: var(--sse-ink);
    font-size: 13px;
  }
  .row {
    margin: 0;
  }
  .k {
    color: var(--sse-ink-muted);
    font-size: 12px;
    margin-right: 6px;
  }
  .sub,
  .hint {
    color: var(--sse-ink-muted);
    font-size: 12px;
    margin: 0;
  }
  .links a {
    margin-right: 8px;
    color: var(--sse-ink);
  }
  .req {
    padding: 4px 6px;
    border: var(--sse-line) solid var(--sse-accent);
    border-radius: var(--sse-radius);
  }
  details {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  details[open] > :global(*) + :global(*) {
    margin-top: 8px;
  }
  summary {
    cursor: pointer;
    color: var(--sse-ink-muted);
  }
  .disc {
    border: var(--sse-line) solid var(--sse-rule);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  input,
  select,
  button {
    font: inherit;
    font-size: 13px;
    color: var(--sse-ink);
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    padding: 3px 8px;
  }
  input[type="checkbox"] {
    padding: 0;
  }
  button {
    cursor: pointer;
    align-self: flex-start;
  }
  button.pri {
    background: var(--sse-accent);
    border-color: var(--sse-accent);
    color: var(--sse-on-ink);
  }
  button.quiet {
    border-color: var(--sse-rule);
    color: var(--sse-ink-muted);
    background: transparent;
  }
  .danger:hover {
    color: var(--sse-accent);
  }
  .problem {
    color: var(--sse-accent);
    margin: 8px 0 0;
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .swatch {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    font: inherit;
    font-size: 12px;
    padding: 3px 8px;
    border: 2px solid;
    border-radius: var(--sse-radius);
    cursor: pointer;
  }
  .swatch span {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .swatch[aria-checked="true"] {
    font-weight: 600;
  }
</style>
