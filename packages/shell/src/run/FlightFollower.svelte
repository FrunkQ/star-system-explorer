<!-- The party's flight on the campaign clock (TV10, FL1): where the party's ship is, read from its flight log by the
     kernel (`flight_now`) as the clock passes, whatever screen is up and whether or not anyone is watching the flight.
     Writes nothing to the universe: each arrival's fuel was kept by the kernel when the flight was committed, dated at
     that arrival. Draws nothing. The GM's seat only: the players read the party from the table. -->
<script lang="ts">
  import { untrack } from "svelte";
  import { flightClock, type PartyShip, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

  let { session, ws }: { session: ViewSession; ws: Workspace } = $props();

  let gen = 0;
  $effect(() => {
    const now = flightClock(ws);
    const p = ws.party;
    if (now === null || !p?.flight || session.seat.authority !== "gm" || !session.flightNow) return;
    const g = ++gen;
    untrack(() => void follow(p, now, g));
  });

  async function follow(p: PartyShip, now: number, g: number) {
    // Only where it is: no system is needed for that, so none is named (the log's own places say it).
    const r = await session.flightNow!({ construct: p.ship, at_s: Math.round(now) });
    if (g !== gen || !r.ok) return;
    const k = r.now as { stage?: string; at?: string | null };
    const travelling = k.stage === "coasting" || k.stage === "burning" || k.stage === "before_capture" || k.stage === "between_stars" || k.stage === "adrift";
    const at = travelling ? "" : (k.at ?? p.at);
    const cur = ws.party;
    if (!cur || cur.ship !== p.ship || cur.at === at) return;
    ws.setParty?.({ ...(JSON.parse(JSON.stringify(cur)) as PartyShip), at });
  }
</script>
