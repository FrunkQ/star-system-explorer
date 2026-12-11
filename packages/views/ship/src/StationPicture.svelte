<script lang="ts">
  // A station's picture on its card: the record read from the construct's facts and its template's words, the
  // builder's shapes from the base-ships pack, its figures from the kernel's station sums (SS2), drawn by StationPlans. Kept on the construct as
  // `construct.design` once the GM picks a shape or remixes on the Edit desk; play desks see it locked.
  import StationPlans from "./StationPlans.svelte";
  import { readLooks, stationPackData, type Looks, type StationPlace, type StationRecipe, type StationRecord, type StationSkin } from "../../../renderer/src/index.ts";
  import type { PlayerSubject, StationSums, StationSumsAsk } from "../../../ui-contract/src/index.ts";

  let {
    construct,
    name,
    sums,
    words,
    tags = [],
    place = "space",
    gravity_g,
    locked = true,
    onchange,
  }: {
    construct: PlayerSubject;
    name: string;
    /** The kernel's station sums (`session.stationSums`). */
    sums: (a: StationSumsAsk) => Promise<{ ok: true; sums: StationSums } | { ok: false; message: string }>;
    /** The template's explain and any notes: what picks the shape. */
    words?: string;
    tags?: string[];
    place?: StationPlace;
    /** On the ground, the world's surface gravity in standard gravities. */
    gravity_g?: number;
    locked?: boolean;
    onchange?: (r: StationRecipe) => void;
  } = $props();

  const SHIPS = "packs/base-ships.json";
  type Loaded = { data: NonNullable<ReturnType<typeof stationPackData>>; skin: StationSkin; looks: Looks };
  let loaded = $state<Loaded | null | "failed">(null);
  $effect(() => {
    let live = true;
    void fetch(SHIPS)
      .then((r) => r.json())
      .then((ships) => {
        const s = ships?.provides?.other ?? {};
        const data = stationPackData(s);
        if (live) loaded = data && s.station_skin ? { data, skin: s.station_skin as StationSkin, looks: readLooks(s) } : "failed";
      })
      .catch(() => live && (loaded = "failed"));
    return () => (live = false);
  });

  const fact = (f: string) => construct.facts.find((x) => x.field === f)?.value;
  const num = (f: string) => (typeof fact(f) === "number" ? (fact(f) as number) : undefined);
  const record = $derived.by<StationRecord>(() => {
    const modules = fact("construct.modules");
    const r: StationRecord = { name, population: num("construct.crew_max") ?? num("construct.crew") ?? 1, place, tags, words: words ?? "" };
    const mass = num("construct.mass");
    const mw = num("construct.power");
    const cargo = num("construct.cargo_capacity");
    if (mass !== undefined) r.mass_kg = mass;
    if (mw !== undefined) r.power_w = mw; // W (the fact table's SI)
    if (cargo !== undefined) r.cargo_t = cargo / 1e3; // the fact holds kg
    if (Array.isArray(modules)) r.modules = modules.map(String);
    if (gravity_g !== undefined) r.gravity_g = gravity_g;
    return r;
  });
  const kept = $derived.by<StationRecipe | undefined>(() => {
    const d = fact("construct.design");
    const o = typeof d === "string" ? (() => { try { return JSON.parse(d); } catch { return null; } })() : d;
    return o && typeof o === "object" && typeof Reflect.get(o, "shape") === "string" ? (o as StationRecipe) : undefined;
  });
</script>

{#if loaded === "failed"}
  <p class="muted">The station builder's shapes (base-ships pack) did not load, so the station is not drawn.</p>
{:else if loaded}
  {#key construct.address}
    <StationPlans station={record} rules={loaded.data.rules} shapes={loaded.data.shapes} {sums} skin={loaded.skin} looks={loaded.looks} {...kept ? { recipe: kept } : {}} {locked} {...onchange ? { onchange } : {}} />
  {/key}
{/if}

<style>
  .muted { color: var(--sse-ink-muted); font-size: 0.85em; }
</style>
