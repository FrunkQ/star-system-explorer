<!--
  The map on the ground (NAV1, on-planet navigation by map; Alex 7 Dec 2026): while standing on a world, a map of it
  with you on it and its points of interest, and a press on a place or a point takes you there on the ground.
  - World: the world from its six level-0 tiles (the same picture Land chooses a site on, `paintWorld`), the
    register's world-scale features, and every point found so far.
  - Around here: the far ground Land already read round the landing (±60 km of it, as shaded relief in its own
    reflectance, liquid blue), with the points a region scan found round the place.
  Nothing on it is made up: every point is a feature the kernel labelled (points-of-interest.ts). A region scan runs
  in the background the first time a place is visited and is shown as it goes; nothing waits on it.
  The jump is the one "go to this place" command (the shell's goPlace with the way down's ground arrival), and only a
  seat allowed to scout may press: the game master by default, others as their role says. Anyone else sees the map
  and is told why a press does nothing.
-->
<script module lang="ts">
  import { worldMapPixels, type SurfaceTile } from "../../../ui-contract/src/index.ts";
  /** Paint the world's whole map (equirectangular) from its six level-0 tiles: natural outlines, measured colours. */
  export function paintWorld(c: HTMLCanvasElement, tiles: readonly SurfaceTile[], w = 720, h = 360): void {
    const globe = [0, 1, 2, 3, 4, 5].map((f) => tiles.find((x) => x.key.face === f && x.key.level === 0));
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    if (!g) return;
    const img = g.createImageData(w, h);
    img.data.set(worldMapPixels(globe, w, h));
    g.putImageData(img, 0, 0);
  }
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { PLACE_KINDS, POI_SCAN, poisFromGroundRead, poiWords, say, sayNumber, surfaceDistance, worldPois, type LabelledGroundRead, type PointOfInterest } from "../../../ui-contract/src/index.ts";
  import type { LandingGround } from "../../../ui-contract/src/index.ts";
  import type { Patch } from "../../../renderer/src/index.ts";

  let {
    system,
    body,
    label,
    radius_m,
    tiles,
    far,
    site,
    eye,
    heading_deg,
    seed,
    places = [],
    reads,
    measured = false,
    mayGo,
    cannotGo,
    onGo,
    mayMark = false,
    onMark,
    rockHere,
    onNameRock,
    onKeep,
    onClose,
  }: {
    system: string;
    body: string;
    label: string;
    radius_m: number;
    tiles: readonly SurfaceTile[];
    /** The far ground Land read round the landing. */
    far: Patch | null;
    /** The landing site: the far ground's centre. */
    site: { lat: number; lon: number };
    /** Where the eye stands now. */
    eye: { lat: number; lon: number };
    heading_deg: number;
    /** Points already known for this world (the register's landmarks, cave openings), merged into the book. */
    seed: readonly PointOfInterest[];
    /** What is on the world's record (NAV5, R3): hand-made places and kept features, as its latest system read has it. */
    places?: readonly PointOfInterest[];
    reads: LandingGround;
    measured?: boolean;
    mayGo: boolean;
    /** Why a press does nothing, when it may not go. */
    cannotGo: string;
    onGo: (to: { lat: number; lon: number; label: string }) => void;
    /** May this seat mark a place by hand (the GM's `make_thing`)? */
    mayMark?: boolean;
    /** Mark a place where the eye stands: null when made, or why not. */
    onMark?: (at: { lat: number; lon: number }, name: string, kind: string) => Promise<string | null>;
    /** How wide the rock beside the eye is, m (null: none near enough), and the write that keeps and names it. */
    rockHere?: () => number | null;
    onNameRock?: (name: string) => Promise<string | null>;
    /** Put what the scan round the place found on the campaign's record (R3): how many were new, or why not. */
    onKeep?: (scan: { lat_deg: number; lon_deg: number; radius_m: number; min_size_m: number }) => Promise<{ kept: number } | { why: string }>;
    onClose: () => void;
  } = $props();

  const AROUND_M = POI_SCAN.radius_m;
  let view = $state<"world" | "around">("around");
  const book = $derived(worldPois(`${system}|${body}`, radius_m));
  // A new point list after each merge (the book itself is not reactive).
  let version = $state(0);
  $effect(() => {
    const b = book;
    const s = seed;
    untrack(() => {
      b.add(s);
      version++;
    });
  });
  $effect(() => {
    const b = book;
    const p = places;
    untrack(() => {
      b.setRecord(p);
      version++;
    });
  });

  // ── Mark a place where the eye stands (GM) ──
  let marking = $state(false);
  let markName = $state("");
  let markKind = $state<string>(PLACE_KINDS[0]);
  let markBusy = $state(false);
  let markSays = $state("");
  /** The mark form's own choice for "not a place: this rock". */
  const ROCK = "this rock";
  let rockWide = $state<number | null>(null);
  function startMark() {
    marking = true;
    markSays = "";
    rockWide = onNameRock ? (rockHere?.() ?? null) : null;
    if (rockWide === null && markKind === ROCK) markKind = PLACE_KINDS[0];
  }
  async function mark() {
    const name = markName.trim();
    if (!name || !onMark || markBusy) return;
    markBusy = true;
    markSays = "";
    const here = { lat: Math.round(eye.lat * 1e5) / 1e5, lon: Math.round(eye.lon * 1e5) / 1e5 };
    const why = markKind === ROCK ? ((await onNameRock?.(name)) ?? null) : await onMark(here, name, markKind);
    markBusy = false;
    if (why) return void (markSays = why);
    markSays = markKind === ROCK ? `The rock beside you is ${name}.` : `${name} is marked here.`;
    marking = false;
    markName = "";
  }

  // ── The region scan round the place (in the background, once per place) ──
  let scanning = $state<{ started: number } | null>(null);
  let scanSays = $state("");
  let elapsed = $state(0);
  $effect(() => {
    const at = site;
    const b = book;
    if (b.covered(at.lat, at.lon, AROUND_M / 2) || !reads.groundCharacter) return;
    const started = performance.now();
    scanning = { started };
    scanSays = "";
    const tick = setInterval(() => (elapsed = (performance.now() - started) / 1000), 250);
    void reads
      .groundCharacter({ system, body, tiles: [], site: { lat_deg: at.lat, lon_deg: at.lon, ...POI_SCAN } })
      .then(async (r) => {
        if (r.ok) {
          const found = poisFromGroundRead(r.ground as unknown as LabelledGroundRead, measured);
          b.add(found, { lat_deg: at.lat, lon_deg: at.lon, radius_m: AROUND_M });
          scanSays = `${found.length} point${found.length === 1 ? "" : "s"} found within ${Math.round(AROUND_M / 1000)} km in ${sayNumber((performance.now() - started) / 1000, 2)} s.`;
          version++;
          // What was found joins the campaign's record, so it is there next time (R3).
          const put = await untrack(() => onKeep)?.({ lat_deg: at.lat, lon_deg: at.lon, ...POI_SCAN });
          if (put && "why" in put) scanSays += ` They could not be kept: ${put.why}`;
          else if (put?.kept) scanSays += ` New on this campaign's record: the ${put.kept === 1 ? "one that stands out" : `${put.kept} that stand out, caves and craters included`}.`;
        } else scanSays = `The scan round here could not be read: ${r.message}`;
        version++;
      })
      .finally(() => {
        clearInterval(tick);
        if (scanning?.started === started) scanning = null;
      });
    return () => clearInterval(tick);
  });

  const all = $derived((void version, book.all));

  // ── World view ──
  let worldCanvas = $state<HTMLCanvasElement | undefined>();
  $effect(() => {
    const c = worldCanvas;
    if (c && view === "world") paintWorld(c, tiles);
  });
  const toWorld = (lat: number, lon: number) => ({ x: (((((lon + 180) % 360) + 360) % 360) / 360) * 100, y: ((90 - lat) / 180) * 100 });

  // ── Around here: x east, y north in metres from the site, the far ground's frame ──
  const D = Math.PI / 180;
  /** Metres east and north of the site of a place (small-angle, good to well under a percent over 60 km). */
  function local(lat: number, lon: number): [number, number] {
    const dl = (((lon - site.lon + 540) % 360) - 180) * D;
    return [radius_m * dl * Math.cos(site.lat * D), radius_m * (lat - site.lat) * D];
  }
  function unlocal(x: number, y: number): { lat: number; lon: number } {
    const lat = site.lat + y / radius_m / D;
    const lon = site.lon + x / (radius_m * Math.cos(site.lat * D)) / D;
    return { lat, lon: ((((lon + 180) % 360) + 360) % 360) - 180 };
  }
  const toAround = (lat: number, lon: number) => {
    const [x, y] = local(lat, lon);
    return { x: 50 + (50 * x) / AROUND_M, y: 50 - (50 * y) / AROUND_M };
  };
  let aroundCanvas = $state<HTMLCanvasElement | undefined>();
  $effect(() => {
    const c = aroundCanvas;
    const p = far;
    if (!c || !p || view !== "around") return;
    const N = 320;
    c.width = N;
    c.height = N;
    const g = c.getContext("2d");
    if (!g) return;
    const img = g.createImageData(N, N);
    // The patch's grid: n points over ±half_m, row j from south (y = -half) to north; read between points bilinearly.
    const read = (f: Float32Array, x: number, y: number) => {
      const fi = Math.min(p.n - 1.001, Math.max(0, ((x + p.half_m) / (2 * p.half_m)) * (p.n - 1)));
      const fj = Math.min(p.n - 1.001, Math.max(0, ((y + p.half_m) / (2 * p.half_m)) * (p.n - 1)));
      const i = Math.floor(fi);
      const j = Math.floor(fj);
      const u = fi - i;
      const v = fj - j;
      const k = j * p.n + i;
      return (f[k]! * (1 - u) + f[k + 1]! * u) * (1 - v) + (f[k + p.n]! * (1 - u) + f[k + p.n + 1]! * u) * v;
    };
    const step = (2 * AROUND_M) / N;
    for (let r = 0; r < N; r++) {
      const y = AROUND_M - (r + 0.5) * step;
      for (let q = 0; q < N; q++) {
        const x = -AROUND_M + (q + 0.5) * step;
        // Hill shading from the north-west, from the kernel's own heights, drawn five times steeper than it is (as a
        // shaded relief map does, or a 1.5 km grid looks flat); tone from its reflectance.
        const dzx = read(p.height_m, x + step, y) - read(p.height_m, x - step, y);
        const dzy = read(p.height_m, x, y + step) - read(p.height_m, x, y - step);
        const shade = Math.max(0.3, Math.min(1.5, 1 + (5 * (-dzx + dzy)) / (4 * step)));
        const wet = read(p.height_m, x, y) > read(p.floor_m, x, y) + 0.5;
        const a = Math.sqrt(Math.max(0.02, read(p.albedo, x, y)));
        const o = (r * N + q) * 4;
        if (wet) {
          img.data[o] = 40;
          img.data[o + 1] = 80;
          img.data[o + 2] = 140;
        } else {
          const v = Math.min(255, Math.round(255 * a * shade));
          img.data[o] = v;
          img.data[o + 1] = v;
          img.data[o + 2] = v;
        }
        img.data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  });
  const aroundPoints = $derived((void version, book.near(site.lat, site.lon, AROUND_M * 1.414).filter((p) => Math.abs(local(p.lat_deg, p.lon_deg)[0]) <= AROUND_M && Math.abs(local(p.lat_deg, p.lon_deg)[1]) <= AROUND_M)));
  /** Places, not regions: a feature wider than this (an ocean, a continent) is a press anywhere on it, not a pin. */
  const PLACE_MAX_M = 1_000_000;
  const worldPoints = $derived(all.filter((p) => p.notable && p.size_m <= PLACE_MAX_M).slice(0, 80));
  /** The list: nearest first, so the next place over is a press away. */
  const listed = $derived((view === "around" ? aroundPoints : [...worldPoints].sort((a, b) => surfaceDistance(eye.lat, eye.lon, a.lat_deg, a.lon_deg, radius_m) - surfaceDistance(eye.lat, eye.lon, b.lat_deg, b.lon_deg, radius_m))).slice(0, 14));

  let asked = $state<string>("");
  function go(lat: number, lon: number, name: string) {
    if (!mayGo) return void (asked = cannotGo);
    asked = "";
    onGo({ lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4, label: name });
  }
  function pressMap(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width;
    const fy = (e.clientY - r.top) / r.height;
    if (view === "world") return go(90 - 180 * fy, -180 + 360 * fx, "");
    const p = unlocal((2 * fx - 1) * AROUND_M, (1 - 2 * fy) * AROUND_M);
    go(p.lat, p.lon, "");
  }
  const goPoint = (p: PointOfInterest) => go(p.lat_deg, p.lon_deg, p.name ?? "");
  const fmtD = (m: number) => say(m, "length").text;
  const eyeAt = $derived(view === "world" ? toWorld(eye.lat, eye.lon) : toAround(eye.lat, eye.lon));
</script>

<div class="map-sheet" role="dialog" aria-label="Map of {label}" data-surface-map data-map-view={view} data-map-points={all.length} data-map-scanning={scanning ? "" : undefined}>
  <header>
    <span class="tabs" role="group" aria-label="Map scale">
      <button type="button" aria-pressed={view === "around"} onclick={() => (view = "around")} data-map-around>Around here</button>
      <button type="button" aria-pressed={view === "world"} onclick={() => (view = "world")} data-map-world>{label}</button>
    </span>
    <button type="button" class="close" onclick={onClose} aria-label="Close the map" data-map-close>×</button>
  </header>
  <div class="body">
    <div class="sheet" class:square={view === "around"} role="button" tabindex="0" aria-label={mayGo ? `Press anywhere to go there on the ground` : cannotGo} onclick={pressMap} onkeydown={() => {}} data-map-press>
      {#if view === "world"}<canvas bind:this={worldCanvas}></canvas>{:else if far}<canvas bind:this={aroundCanvas}></canvas>{:else}<p class="quiet">The ground round here is still being read.</p>{/if}
      {#each view === "world" ? worldPoints : aroundPoints as p (p.id)}
        {@const q = view === "world" ? toWorld(p.lat_deg, p.lon_deg) : toAround(p.lat_deg, p.lon_deg)}
        <button type="button" class="pin {p.from}" class:notable={p.notable} style:left="{q.x}%" style:top="{q.y}%" title={`${poiWords(p)}: ${p.kind}`} onclick={(e) => (e.stopPropagation(), goPoint(p))} data-poi={p.id} data-poi-kept={p.kept ? "" : undefined}></button>
      {/each}
      {#if view === "world"}
        {#each book.scans as s, i (i)}
          {@const q = toWorld(s.lat_deg, s.lon_deg)}
          <span class="scanned" style:left="{q.x}%" style:top="{q.y}%" style:width="{(2 * s.radius_m) / (2 * Math.PI * radius_m * Math.max(0.05, Math.cos(s.lat_deg * D))) * 100}%" style:height="{((2 * s.radius_m) / (Math.PI * radius_m)) * 100}%"></span>
        {/each}
      {/if}
      <span class="eye" style:left="{eyeAt.x}%" style:top="{eyeAt.y}%" style:--turn="{heading_deg}deg" aria-label="You are here" data-map-eye></span>
    </div>
    <aside>
      {#if scanning}
        <p class="quiet" data-map-scan-progress>Finding points within {Math.round(AROUND_M / 1000)} km… {Math.round(elapsed)} s <span class="bar" aria-hidden="true"><span></span></span></p>
      {:else if scanSays}
        <p class="quiet" data-map-scan-says>{scanSays}</p>
      {/if}
      {#if mayMark && onMark}
        {#if marking}
          <form class="mark" onsubmit={(e) => (e.preventDefault(), void mark())} data-map-mark-form>
            <input type="text" placeholder="Name of the place" bind:value={markName} maxlength="80" aria-label="Name of the place" data-mark-name />
            <select bind:value={markKind} aria-label="What it is" data-mark-kind>
              {#each PLACE_KINDS as k (k)}<option value={k}>{k}</option>{/each}
              {#if rockWide !== null}<option value={ROCK}>the rock beside me, {fmtD(rockWide)}</option>{/if}
            </select>
            <button type="submit" disabled={!markName.trim() || markBusy} data-mark-save>{markBusy ? "Marking…" : "Mark"}</button>
            <button type="button" onclick={() => (marking = false)}>Cancel</button>
          </form>
        {:else}
          <button type="button" onclick={startMark} data-map-mark>Mark a place where I stand</button>
        {/if}
        {#if markSays}<p class="quiet small" data-mark-says>{markSays}</p>{/if}
      {/if}
      <ul data-map-list>
        {#each listed as p (p.id)}
          <li>
            <button type="button" onclick={() => goPoint(p)} disabled={!mayGo} data-poi-row={p.id}>
              {poiWords(p)}<span class="quiet">{" · "}{p.name ? `${p.kind}, ` : ""}{fmtD(surfaceDistance(eye.lat, eye.lon, p.lat_deg, p.lon_deg, radius_m))}</span>
            </button>
          </li>
        {/each}
        {#if !listed.length && !scanning}<li class="quiet">No labelled features {view === "around" ? "round here" : "known yet"}.</li>{/if}
      </ul>
      <p class="quiet small">{mayGo ? "Press a point, or anywhere, to stand there." : cannotGo}</p>
      {#if asked}<p class="quiet small" data-map-refused>{asked}</p>{/if}
      {#if measured}<p class="quiet small">Features the kernel makes up below {label}'s measured ground are shown by what they are; type a name to give one.</p>{/if}
    </aside>
  </div>
</div>

<style>
  .map-sheet {
    position: absolute;
    top: 8px;
    right: 8px;
    width: min(760px, calc(100% - 16px));
    max-height: calc(100% - 64px);
    overflow: auto;
    background: color-mix(in srgb, var(--sse-ground) 88%, transparent);
    border: 1px solid var(--sse-ink-faint, var(--sse-ink));
    padding: 6px 8px;
    display: grid;
    gap: 6px;
    z-index: 2;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .tabs {
    display: inline-flex;
    gap: 2px;
  }
  .tabs button[aria-pressed="true"] {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .close {
    background: none;
    border: none;
    color: inherit;
    font-size: 1.2em;
    cursor: pointer;
  }
  .body {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(160px, 2fr);
    gap: 8px;
    align-items: start;
  }
  @media (max-width: 640px) {
    .body {
      grid-template-columns: 1fr;
    }
  }
  .sheet {
    position: relative;
    line-height: 0;
    cursor: crosshair;
    overflow: hidden;
    border: 1px solid var(--sse-ink-faint, var(--sse-ink));
  }
  .sheet canvas {
    width: 100%;
    height: auto;
  }
  .sheet.square {
    width: min(100%, calc(64vh - 140px));
    justify-self: center;
  }
  .pin {
    position: absolute;
    width: 9px;
    height: 9px;
    margin: -5px 0 0 -5px;
    border-radius: 50%;
    border: 1px solid var(--sse-ground);
    background: var(--sse-ink);
    padding: 0;
    cursor: pointer;
  }
  .pin.notable {
    background: var(--sse-accent);
  }
  .pin.river {
    border-radius: 2px;
  }
  .pin.place {
    border-radius: 0;
    transform: rotate(45deg);
    background: var(--sse-accent);
    border-color: var(--sse-ink);
  }
  .mark {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .mark input {
    flex: 1 1 8em;
    min-width: 0;
  }
  .pin.cave {
    background: var(--sse-ground);
    border-color: var(--sse-ink);
  }
  .scanned {
    position: absolute;
    transform: translate(-50%, -50%);
    border: 1px dashed var(--sse-ink-muted, var(--sse-ink));
    border-radius: 50%;
    pointer-events: none;
  }
  .eye {
    position: absolute;
    width: 0;
    height: 0;
    margin: -9px 0 0 -6px;
    border-left: 6px solid transparent;
    border-right: 6px solid transparent;
    border-bottom: 16px solid var(--sse-accent);
    transform: rotate(var(--turn));
    transform-origin: 6px 9px;
    pointer-events: none;
    filter: drop-shadow(0 0 2px var(--sse-ground));
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    max-height: min(260px, calc(64vh - 200px));
    overflow: auto;
  }
  li button {
    background: none;
    border: none;
    color: inherit;
    text-align: left;
    padding: 2px 0;
    cursor: pointer;
  }
  li button:disabled {
    cursor: default;
  }
  .quiet {
    color: var(--sse-ink-muted, var(--sse-ink));
    margin: 0;
  }
  .small {
    font-size: 0.85em;
  }
  .bar {
    display: block;
    height: 3px;
    margin-top: 3px;
    background: var(--sse-ink-faint, var(--sse-ink));
  }
  /* No share is claimed: the kernel does not report a scan's progress, so the bar only says it is working. */
  .bar {
    overflow: hidden;
  }
  .bar span {
    display: block;
    width: 30%;
    height: 100%;
    background: var(--sse-accent);
    animation: sweep 1.4s ease-in-out infinite;
  }
  @keyframes sweep {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(340%);
    }
  }
</style>
