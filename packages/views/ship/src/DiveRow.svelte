<!--
  The game master's dive control on a ship's card (DV1): offered where it goes round, or is in the air of, a world with
  air. It flies at once, on the campaign's clock.
-->
<script lang="ts">
  import { type AirWay, type Json, type PlayerSubject, type SceneSubject, type ShipNow, type ViewSession } from "../../../ui-contract/src/index.ts";
  import { surfacePressureOf } from "../../../renderer/src/index.ts";
  import DiveControl from "./DiveControl.svelte";
  import { secondsNow } from "./join.ts";

  let { session, system, construct, ship, ships, subjects, now_s, onwatch }: { session: ViewSession; system: string; construct: PlayerSubject; ship: ShipNow; ships: readonly ShipNow[]; subjects: readonly SceneSubject[]; now_s: bigint; /** Show it going: the craft, the world, and its way through the air. */ onwatch?: (at: { construct: string; world: string; way: AirWay }) => void } = $props();

  // Docked to something afloat, it is where that is.
  const at = $derived(ship.aloft ? ship.with : ship.kind === "docked" ? ships.find((s) => s.construct === ship.with && s.aloft)?.with : ship.kind === "orbit" ? (ship.near?.with ?? ship.with) : undefined);
  const host = $derived(at && at !== "star" ? subjects.find((x) => x.address === at && x.kind !== "star") : undefined);
  /** Air thinner than this holds nothing up (the kernel's least level, Pa). */
  const THIN_PA = 1000;
  const facts = $derived(Object.fromEntries((host?.facts ?? []).map((f) => [f.field, f.value])) as Record<string, Json>);
  const airy = $derived(surfacePressureOf(facts) > THIN_PA || !("surface.gravity" in facts && "atmosphere.surface_pressure" in facts));

  async function fly(leg: Json): Promise<string | null> {
    if (!session.commitFlight) return "This table cannot fly a ship.";
    const r = await session.commitFlight({ construct: ship.construct, legs: [leg], at_s: secondsNow(now_s), system });
    return r.ok ? null : r.message;
  }
</script>

{#if host && airy && session.commitFlight && session.seat.authority === "gm"}
  <DiveControl {session} {system} world={{ address: host.address, label: host.label }} {construct} {ship} {ships} {now_s} trueLimit onfly={fly} onwatch={onwatch && ((way) => onwatch({ construct: ship.construct, world: host.address, way }))} />
{/if}
