<!-- The party's flight on the campaign clock (TV10): where the ship is follows its flight as the clock passes each
     date, whatever screen is up and whether or not anyone is watching the flight; fuel comes off its tanks at each
     arrival burn the clock passes, dated at that burn. Draws nothing. The GM's seat only: the players read the party
     from the table. -->
<script lang="ts">
  import { untrack } from "svelte";
  import { FUEL_FIELDS, universeSecond, flightNow, fuelDue, tanksWords, type PartyShip, type SceneSubject, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

  let { session, ws, subjects }: { session: ViewSession; ws: Workspace; subjects: readonly SceneSubject[] } = $props();

  const nameOf = (a: string) => subjects.find((s) => s.address === a)?.label ?? a.replace(/^.*[/:]/, "");
  let busy = false;
  $effect(() => {
    const t = ws.time?.now_s;
    const p = ws.party;
    if (typeof t !== "bigint" || !p?.flight || session.seat.authority !== "gm") return;
    // The flight's dates are universe seconds (the log's axis), the clock's date from the system's birth.
    const now = Number(universeSecond(ws.birth_s, t));
    untrack(() => void follow(p, now));
  });

  async function follow(p: PartyShip, now: number) {
    const f = p.flight!;
    const at = flightNow(f, now).at;
    let next: PartyShip = p;
    if (at !== p.at) next = { ...(JSON.parse(JSON.stringify(p)) as PartyShip), at };
    // Fuel for every arrival passed since the last draw, written once, at the burn's own second.
    if (!busy && now > f.drawn_to_s && session.setKept) {
      const due = fuelDue(f, f.drawn_to_s, now, nameOf, FUEL_FIELDS);
      if (due.length) {
        busy = true;
        for (const w of due) await session.setKept({ address: f.ship, kind: w.kind, value: w.value, reason: w.reason, at_s: w.at_s });
        busy = false;
        const base = JSON.parse(JSON.stringify(ws.party?.flight?.id === f.id ? ws.party : next)) as PartyShip;
        next = { ...base, ...(at !== p.at ? { at } : {}), flight: { ...base.flight!, drawn_to_s: now, drawn: tanksWords(due) ?? undefined } };
      }
    }
    if (next !== p) ws.setParty?.(next);
  }
</script>
