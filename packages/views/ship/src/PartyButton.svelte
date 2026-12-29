<!--
  "Make this the party's ship" (P3D1), on a craft's card on the map and in Ships and stations alike: any craft that can
  fly, whether a pack, the app or the Shipyard drew it. It is taken up as its flight log has it, so a ship that waits,
  flies or drifts keeps its flight. Voyages flies it from there. The game master's alone; a craft with nothing to say how
  it flies is not offered.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { flightClock, knownAt, navFor, partyFlying, tableOf, whereShipIs, type NavShip, type PlayerSubject, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

  let {
    session,
    ws,
    system,
    craft,
    name,
    onsaid,
  }: {
    session: ViewSession;
    ws: Workspace;
    system: string;
    craft: PlayerSubject;
    name: string;
    /** What the press did, for the screen's own note. */
    onsaid?: (words: string) => void;
  } = $props();

  let nav = $state.raw<string | NavShip | null>(null);
  // Where its log has it is read ahead of the press, so the press answers at once; a clock that has moved on is asked again.
  let read: { now_s: number | null; where: Awaited<ReturnType<typeof whereShipIs>> } | null = null;
  // The button waits only on how the craft flies, never on where it is: that takes several asks more, seconds on a slow
  // machine. And each answer counts until a later one is in, for the campaign may change faster than it is answered.
  let asked = 0;
  let answered = 0;
  $effect(() => {
    void ws.revision;
    const c = craft;
    const n = ++asked;
    const now_s = untrack(() => flightClock(ws));
    read = null;
    if (session.seat.authority !== "gm") return;
    void navFor(session, c).then(async (v) => {
      if (n > answered) (answered = n), (nav = v);
      // Only for the newest ask, so changes one after another do not pile slow asks on the kernel.
      if (n !== asked) return;
      const where = await whereShipIs(session, c.address, system, now_s);
      if (n === asked) read = { now_s, where };
    });
  });
  const isParty = $derived(ws.party?.ship === craft.address);
  /** Players travel in the party's ship, so they know there is one; what it holds stays the game master's to tell. */
  async function tellOfParty(address: string) {
    const k = await session.knownTo(address);
    if (k.ok && tableOf(k.value)?.landmark === "gm_only") await session.send({ kind: "set_known", address, audience: "everyone", landmark: "heard_of", scope: "this", ...knownAt(ws) });
  }
  async function press() {
    if (!nav || !ws.setParty) return;
    if (isParty) {
      ws.setParty(null);
      return void onsaid?.("The party has no ship.");
    }
    const now_s = flightClock(ws);
    // Changed since the button was last answered: how it flies now is asked, not how it flew. A person waits on a press,
    // so what it asks goes ahead of the reads a change has just queued.
    const ask = async (s: ViewSession) => ({
      flies: answered === asked ? nav : await navFor(s, craft),
      where: read?.now_s === now_s ? read.where : await whereShipIs(s, craft.address, system, now_s),
    });
    const { flies, where } = await (session.urgently ? session.urgently(ask) : ask(session));
    if (!flies) return;
    const { at, flight } = where;
    const party = { ship: craft.address, name, nav: flies, at };
    ws.setParty(flight && now_s !== null ? { ...partyFlying(party, flight, now_s), at } : party);
    void tellOfParty(craft.address);
    onsaid?.(`${name} is the party's ship: Voyages starts where it is, and Land lands it.`);
  }
</script>

{#if session.seat.authority === "gm" && ws.setParty && nav}<button type="button" aria-pressed={isParty} onclick={() => void press()} data-party-ship>{isParty ? "The party's ship" : "Make this the party's ship"}</button>{/if}

<style>
  button { font: inherit; font-size: 13px; color: inherit; background: none; border: 1px solid var(--sse-rule); border-radius: 999px; padding: 5px 12px; cursor: pointer; }
  button:hover { border-color: var(--sse-accent); }
  button[aria-pressed="true"] { border-color: var(--sse-accent); color: var(--sse-accent-ink); }
</style>
