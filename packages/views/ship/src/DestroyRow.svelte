<!--
  Destroying a ship, on its card (DS1; Alex, 27 Dec 2026: "the option to DESTROY a ship", "A GM had to do it"): the game
  master alone, on Edit and Play. Its hull gives way at its weakest joint, or its charges go off at its tanks, at once or
  after a count on the campaign's clock. How near the hull is to its limit is said here and nowhere a player looks; it
  never breaks by itself. Once broken: what is left, telling the players, and taking it back.
-->
<script lang="ts" module>
  import { CraftModels } from "../../system-chart/src/crafts-here.ts";
  const models = new CraftModels();
</script>

<script lang="ts">
  import { sayNumber, sayText, type CraftLimits, type ShipNow, type ViewContext } from "../../../ui-contract/src/index.ts";
  import { hangingHeading, partMiddles, type SpaceModel } from "../../../renderer/src/index.ts";
  import { counting, startCount, stopCount } from "./countdown.svelte.ts";
  import { secondsNow } from "./join.ts";

  let { ctx, system, ship, ships }: { ctx: ViewContext; system: string; ship: ShipNow; /** Every craft here. */ ships: readonly ShipNow[] } = $props();
  const { session, workspace: ws } = $derived(ctx);
  const name = $derived(ship.name || "This craft");
  const broken = $derived(ship.broken);
  const carries = $derived(ships.filter((s) => s.held?.on === ship.construct));

  let open = $state(false);
  let sure = $state(false);
  let how = $state<"self_destruct" | "hull">("self_destruct");
  let count = $state("0");
  let own_s = $state(120);
  let tell = $state(false);
  let limits = $state.raw<CraftLimits | null>(null);
  let note = $state<string | null>(null);
  let busy = $state(false);
  const from_s = $derived(count === "own" ? Math.max(0, own_s || 0) : Number(count));

  /** The ship's build in the state it stands in, measured once a press needs it. */
  const build = async (at_s: number): Promise<SpaceModel | null> => (await models.of(session, system, [ship.construct], at_s)).get(ship.construct) ?? null;
  // Its limits are read again whenever the ships are, which is every second while the clock runs. The last answer stands
  // until the next is here, so a craft watched on a running clock always has one.
  let limitsOf = "";
  let asked = 0;
  let answered = 0;
  $effect(() => {
    const id = ship.construct;
    if (!open || broken || ship.held) return;
    if (limitsOf !== id) limits = null;
    limitsOf = id;
    const mine = ++asked;
    const late = () => mine < answered || id !== ship.construct || !!broken;
    void (async () => {
      const at_s = secondsNow(ws.time!.now_s);
      const m = await build(at_s);
      if (late()) return;
      if (!m) return void (note = `${name} has no build to break up. Give it a design first.`);
      const r = await session.craftLimits({ address: id, at_m: partMiddles(m), at_s });
      if (late()) return;
      answered = mine;
      if (r.ok) limits = r.limits;
      else note = r.message;
    })();
  });
  const weak = $derived(limits?.joints.find((j) => j.breaks_m_s2 === limits?.breaks_m_s2));
  // Its own engines load its joints in their own way: the shares say whether they are too much for it.
  const past = $derived((limits?.joints[0]?.share ?? 0) >= 1);

  function destroy() {
    sure = open = false;
    note = null;
    // As it is set now: the count goes on when this card is gone.
    const [address, cause, told, where, who, c] = [ship.construct, how, tell, system, session, ctx];
    void startCount(ws, {
      id: address,
      name,
      does: async (when) => {
        const at_s = secondsNow(when);
        const [m, here] = await Promise.all([models.of(who, where, [address], at_s).then((x) => x.get(address)), who.shipsAt?.({ at_s, system: where })]);
        if (!m) return "It has no build to break up.";
        const now = here?.ok ? here.ships.ships.find((s) => s.construct === address) : null;
        const hangs = hangingHeading(m.across_m);
        const r = await who.destroyCraft({ address, cause, at_m: partMiddles(m), told, system: where, at_s, ...(now?.heading ? {} : { heading: { of: hangs.of, x: hangs.x, y: hangs.y } }) });
        return r.ok ? null : r.message;
      },
    }, from_s, () => c.ships?.()?.now.ships ?? []);
  }
  async function amend(told?: boolean) {
    busy = true;
    note = null;
    const r = await session.amendBreak({ address: ship.construct, ...(told === undefined ? {} : { told }), at_s: broken!.at_s });
    if (!r.ok) note = r.message;
    busy = false;
  }
  const left = $derived.by(() => {
    if (!broken) return "";
    const [n, c] = [broken.pieces.length, broken.cloud];
    const kg = (x: number) => sayText(x, "mass", { class: "construct" });
    const small = [c.debris_kg >= 1 ? `${kg(c.debris_kg)} of small debris` : "", c.ice_kg >= 1 ? `${kg(c.ice_kg)} of ice` : "", c.vapour_kg >= 1 ? `${kg(c.vapour_kg)} of gas` : ""].filter(Boolean);
    const large = n === 0 ? "Nothing large is left" : n === 1 ? "One large piece is left" : `${n} large pieces are left`;
    return ` ${large}${small.length ? `, with ${new Intl.ListFormat("en-GB").format(small)}` : ""}.`;
  });
  const mine = $derived(counting.now?.id === ship.construct);
  const said = $derived(note ?? (counting.note?.id === ship.construct ? counting.note.text : null));
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
</script>

{#if ship.near || broken}
  <section class="destroy" aria-label="Destroying it" data-destroy={ship.construct}>
    {#if broken}
      <p data-broken={broken.cause}><b>{broken.cause === "self_destruct" ? "Blown up by its own charges" : "Its hull gave way"}.</b>
{left}</p>
      {#if broken.cloud.reacted}<p class="muted">{sayText(broken.cloud.reacted.kg, "mass", { class: "construct" })} of its propellant met and went off.</p>{/if}
      <p>
        {#if broken.told}<span class="muted" data-told>Players see it.</span>{:else}<span class="muted">Players still see it whole.</span> <button type="button" disabled={busy} onclick={() => amend(true)} data-tell-break>Show the players</button>{/if}
        <button type="button" disabled={busy} onclick={() => amend()} data-undo-break>Undo: it never happened</button>
      </p>
    {:else if mine}
      <p class="count" role="timer" aria-live="off" data-counting={counting.left_s}><b>{clock(counting.left_s)}</b> <button type="button" disabled={counting.busy} onclick={() => stopCount(ws)} data-stop-count>Stop the count</button></p>
    {:else if ship.held}
      <p class="muted">To destroy it, let it go first.</p>
    {:else}
      <details bind:open>
        <summary data-destroy-open>Destroy this ship…</summary>
        <div class="set">
          {#if limits?.breaks_m_s2}
            <p class:past data-hull-limit={limits.breaks_m_s2}>{past ? "Past its limit: its" : "Its"} hull gives way at {sayText(limits.breaks_m_s2, "gravity")}{#if weak}, first where its {weak.name} meets its {weak.on_name}{/if}. Its engines push it at up to {sayText(limits.own_push_m_s2, "gravity")}. <span class="muted">Only you see this.</span></p>
          {/if}
          <p><label><span class="lbl">How</span>
            <select bind:value={how} data-destroy-how>
              <option value="self_destruct">Its own charges, at the tanks</option>
              <option value="hull">Its hull gives way</option>
            </select></label>
            <label><span class="lbl">When</span>
              <select bind:value={count} data-destroy-when>
                <option value="0">Now</option>
                <option value="10">Count from 10</option>
                <option value="30">Count from 30</option>
                <option value="60">Count from a minute</option>
                <option value="own">Count from…</option>
              </select></label>
            {#if count === "own"}<label><input type="number" min="0" step="1" bind:value={own_s} aria-label="Seconds to count from" data-destroy-own /> seconds</label>{/if}
          </p>
          <p><label><input type="checkbox" bind:checked={tell} data-destroy-tell /> Players see it happen</label></p>
          {#if sure}
            <p data-destroy-sure>Everyone aboard {name} goes with it.{#if carries.length} {carries.map((c) => c.name || "A craft").join(", ")} {carries.length > 1 ? "are" : "is"} let go first.{/if}</p>
            <p><button type="button" class="danger" onclick={destroy} data-destroy-go>{from_s > 0 ? "Start the count" : "Destroy it"}</button> <button type="button" onclick={() => (sure = false)}>Keep it</button></p>
          {:else}
            <p><button type="button" disabled={!limits || counting.busy} onclick={() => (sure = true)} data-destroy-ask>Destroy {name}</button></p>
          {/if}
        </div>
      </details>
    {/if}
    {#if said}<p class="muted" aria-live="polite" data-destroy-note>{said}</p>{/if}
  </section>
{/if}

<style>
  .destroy, .set { display: grid; gap: 6px; }
  .destroy { margin: 8px 0; }
  .set { margin-top: 6px; }
  p { margin: 0; }
  label { display: inline-flex; align-items: center; gap: 6px; margin-right: 8px; }
  .lbl, .muted, summary { color: var(--sse-ink-muted); }
  .muted, summary { font-size: 12px; }
  summary { cursor: pointer; }
  .past { color: var(--sse-bench-bad, var(--sse-accent)); }
  .count b { font-size: 28px; font-variant-numeric: tabular-nums; margin-right: 8px; }
  input[type="number"] { width: 72px; }
  select, input { font: inherit; font-size: 13px; color: inherit; background: var(--sse-paper, transparent); border: 1px solid var(--sse-rule); border-radius: 6px; padding: 4px 6px; max-width: 100%; }
  button { font: inherit; font-size: 13px; color: inherit; background: none; border: 1px solid var(--sse-rule); border-radius: 999px; padding: 5px 12px; cursor: pointer; }
  button:hover:not(:disabled) { border-color: var(--sse-accent); }
  button:disabled { opacity: 0.5; }
  .danger { border-color: var(--sse-bench-bad, var(--sse-accent)); }
</style>
