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
  import { contourSheet, patchReader, WET_M, type Patch } from "../../../renderer/src/index.ts";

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
    page = false,
    onScale,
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
    /** The Ground level's Chart 2D: the map fills the picture. Else it is a box beside the ground. */
    page?: boolean;
    /** Metres to one CSS pixel of the map round here (null on the world's), for the frame's scale bar. */
    onScale?: (m_per_px: number | null) => void;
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

  /** The sheet on screen, CSS pixels: the page is as wide as its picture, the box beside the ground is square. */
  let sheetW = $state(0);
  let sheetH = $state(0);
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
  /** The sheet's half width on the ground: a page is as wide as its picture, as far as the ground was read. */
  const halfX = $derived(page && sheetH > 0 ? Math.min(far?.half_m ?? AROUND_M, (AROUND_M * sheetW) / sheetH) : AROUND_M);
  const toAround = (lat: number, lon: number) => {
    const [x, y] = local(lat, lon);
    return { x: 50 + (50 * x) / halfX, y: 50 - (50 * y) / AROUND_M };
  };
  let aroundCanvas = $state<HTMLCanvasElement | undefined>();
  const sheet = $derived(far && view === "around" ? contourSheet(far, { x: 0, y: 0, half_x: halfX, half_y: AROUND_M }) : null);
  $effect(() => onScale?.(view === "around" && sheetH > 0 ? (2 * AROUND_M) / sheetH : null));
  // A drawn map: paper, soft shading from the north-west, liquid blue, then the ground's height lines in ink with every
  // fifth in the brown, its height on it, and a cross on each top (contour-map.ts).
  $effect(() => {
    const c = aroundCanvas;
    const p = far;
    const s = sheet;
    if (!c || !p || !s || !(sheetW > 0 && sheetH > 0)) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(sheetW * dpr);
    c.height = Math.round(sheetH * dpr);
    const g = c.getContext("2d");
    if (!g) return;
    const cs = getComputedStyle(c);
    const ink = cs.getPropertyValue("--sse-ink").trim() || cs.color;
    const brown = cs.getPropertyValue("--sse-field-out").trim() || ink;
    const paper = cs.getPropertyValue("--sse-ground-raised").trim() || cs.backgroundColor;
    const blue = cs.getPropertyValue("--sse-map-2").trim() || ink;
    g.fillStyle = paper;
    g.fillRect(0, 0, c.width, c.height);
    // Shade and liquid, on a coarse layer stretched smooth under the lines.
    const [nx, ny] = [Math.round((240 * halfX) / AROUND_M), 240];
    const layer = new OffscreenCanvas(nx, ny);
    const lg = layer.getContext("2d")!;
    const img = lg.createImageData(nx, ny);
    const [ground, floor] = [patchReader(p, p.height_m), patchReader(p, p.floor_m)];
    const d = (2 * AROUND_M) / ny;
    lg.fillStyle = ink;
    lg.fillRect(0, 0, 1, 1);
    const [ir, ig, ib] = lg.getImageData(0, 0, 1, 1).data;
    lg.fillStyle = blue;
    lg.fillRect(0, 0, 1, 1);
    const [br, bg, bb] = lg.getImageData(0, 0, 1, 1).data;
    for (let r = 0; r < ny; r++)
      for (let q = 0; q < nx; q++) {
        const [x, y] = [-halfX + (q + 0.5) * d, AROUND_M - (r + 0.5) * d];
        const o = (r * nx + q) * 4;
        const wet = ground(x, y) > floor(x, y) + WET_M;
        // The slope away from the north-west light, drawn five times steeper than it is, as a shaded relief map does.
        const away = wet ? 0 : (5 * (ground(x + d, y) - ground(x - d, y) - ground(x, y + d) + ground(x, y - d))) / (4 * d);
        img.data.set(wet ? [br!, bg!, bb!, 90] : [ir!, ig!, ib!, Math.round(70 * Math.max(0, Math.min(1, -away)))], o);
      }
    lg.putImageData(img, 0, 0);
    g.drawImage(layer, 0, 0, c.width, c.height);
    const stroke = (seg: Float32Array, colour: string, wide: number) => {
      g.beginPath();
      for (let q = 0; q < seg.length; q += 4) {
        g.moveTo(seg[q]! * c.width, seg[q + 1]! * c.height);
        g.lineTo(seg[q + 2]! * c.width, seg[q + 3]! * c.height);
      }
      g.strokeStyle = colour;
      g.lineWidth = wide * dpr;
      g.stroke();
    };
    g.lineCap = "round";
    stroke(s.lines, ink, 0.6);
    stroke(s.shore, blue, 1.4);
    stroke(s.index, brown, 1.4);
    const write = (words: string, x: number, y: number, turn: number, colour: string, align: CanvasTextAlign) => {
      g.save();
      g.translate(x * c.width, y * c.height);
      g.rotate((turn * Math.PI) / 180);
      g.textAlign = align;
      g.textBaseline = "middle";
      g.lineWidth = 4 * dpr;
      g.lineJoin = "round";
      g.strokeStyle = paper;
      g.strokeText(words, align === "left" ? 7 * dpr : 0, 0);
      g.fillStyle = colour;
      g.fillText(words, align === "left" ? 7 * dpr : 0, 0);
      g.restore();
    };
    g.font = `${10 * dpr}px ${cs.getPropertyValue("--sse-font-mono").trim() || "monospace"}`;
    // The turn is along the line as the sheet is drawn, which is wider than it is high.
    const along = (t: number) => (Math.atan2(Math.sin((t * Math.PI) / 180) * c.height, Math.cos((t * Math.PI) / 180) * c.width) * 180) / Math.PI;
    for (const l of s.labels) write(sayNumber(l.height_m, 5), l.x, l.y, along(l.turn_deg), brown, "center");
    for (const t of s.tops) {
      const [x, y, r] = [t.x * c.width, t.y * c.height, 4 * dpr];
      g.beginPath();
      g.moveTo(x - r, y - r);
      g.lineTo(x + r, y + r);
      g.moveTo(x + r, y - r);
      g.lineTo(x - r, y + r);
      g.strokeStyle = ink;
      g.lineWidth = 1.6 * dpr;
      g.stroke();
      write(sayNumber(Math.round(t.height_m), 5), t.x, t.y, 0, ink, "left");
    }
  });
  const aroundPoints = $derived((void version, book.near(site.lat, site.lon, Math.hypot(halfX, AROUND_M)).filter((p) => Math.abs(local(p.lat_deg, p.lon_deg)[0]) <= halfX && Math.abs(local(p.lat_deg, p.lon_deg)[1]) <= AROUND_M)));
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
    const p = unlocal((2 * fx - 1) * halfX, (1 - 2 * fy) * AROUND_M);
    go(p.lat, p.lon, "");
  }
  const goPoint = (p: PointOfInterest) => go(p.lat_deg, p.lon_deg, p.name ?? "");
  const fmtD = (m: number) => say(m, "length").text;
  const eyeAt = $derived(view === "world" ? toWorld(eye.lat, eye.lon) : toAround(eye.lat, eye.lon));
</script>

<div class="map-sheet" class:page role={page ? "region" : "dialog"} aria-label="Map of {label}" data-surface-map={page ? "page" : "box"} data-contours={sheet?.step_m} data-map-view={view} data-map-points={all.length} data-map-scanning={scanning ? "" : undefined}>
  <header>
    <span class="tabs" role="group" aria-label="Map scale">
      <button type="button" aria-pressed={view === "around"} onclick={() => (view = "around")} data-map-around>Around here</button>
      <button type="button" aria-pressed={view === "world"} onclick={() => (view = "world")} data-map-world>{label}</button>
    </span>
    {#if !page}<button type="button" class="close" onclick={onClose} aria-label="Close the map" data-map-close>×</button>{/if}
  </header>
  <div class="body">
    <div class="sheet" class:square={view === "around"} bind:clientWidth={sheetW} bind:clientHeight={sheetH} role="button" tabindex="0" aria-label={mayGo ? `Press anywhere to go there on the ground` : cannotGo} onclick={pressMap} onkeydown={() => {}} data-map-press>
      {#if view === "world"}<canvas bind:this={worldCanvas}></canvas>{:else if far}<canvas bind:this={aroundCanvas}></canvas>{:else}<p class="quiet">The ground round here is still being read.</p>{/if}
      {#each view === "world" ? worldPoints : aroundPoints as p (p.id)}
        {@const q = view === "world" ? toWorld(p.lat_deg, p.lon_deg) : toAround(p.lat_deg, p.lon_deg)}
        <button type="button" class="pin {p.from}" class:notable={p.notable} class:peak={/peak|mount|volcano/i.test(p.kind)} style:left="{q.x}%" style:top="{q.y}%" title={`${poiWords(p)}: ${p.kind}`} onclick={(e) => (e.stopPropagation(), goPoint(p))} data-poi={p.id} data-poi-kept={p.kept ? "" : undefined}></button>
        {#if page && p.name && p.notable && p.size_m <= PLACE_MAX_M}<span class="pin-name" style:left="{q.x}%" style:top="{q.y}%">{p.name}</span>{/if}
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
      {#if view === "around" && sheet}<p class="quiet small" data-map-contours>A line every {fmtD(sheet.step_m)}, every fifth brown with its height in metres; a cross marks a top.</p>{/if}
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
  /* The page (Chart 2D): the map fills the picture; its switch and list stand over it, as the World's do. */
  .map-sheet.page {
    inset: 0;
    z-index: 0;
    width: auto;
    max-height: none;
    padding: 0;
    border: 0;
    display: block;
    overflow: hidden;
    background: var(--sse-ground-raised);
  }
  .page header {
    position: absolute;
    left: 72px;
    top: 12px;
    z-index: 2;
  }
  .page .body {
    position: absolute;
    inset: 0;
    display: block;
    container-type: size;
  }
  .page .sheet {
    border: 0;
  }
  /* No wider than the ground was read (twice its height), so a very wide picture never stretches it. */
  .page .sheet.square {
    width: min(100cqw, 200cqh);
    aspect-ratio: auto;
    height: 100%;
    margin: 0 auto;
  }
  /* The whole world keeps its two to one. */
  .page .sheet:not(.square) {
    position: absolute;
    top: 50%;
    left: 50%;
    width: min(100%, 200cqh);
    transform: translate(-50%, -50%);
  }
  .page aside {
    position: absolute;
    left: 72px;
    top: 52px;
    width: 230px;
    max-height: calc(100% - 130px);
    overflow: auto;
    box-sizing: border-box;
    padding: 8px;
    background: color-mix(in srgb, var(--sse-ground) 88%, transparent);
    border: 1px solid var(--sse-ink-faint, var(--sse-ink));
  }
  @media (max-width: 760px) {
    .page header {
      left: 12px;
    }
    .page aside {
      left: 12px;
      top: auto;
      bottom: 70px;
      width: calc(100% - 24px);
      max-height: 30%;
    }
  }
  /* The close beside the switch: the card on the right can stand over the far corner. */
  header {
    display: flex;
    gap: 8px;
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
  /* Drawn at its box's size, so it never sets it. */
  .sheet.square canvas {
    position: absolute;
    inset: 0;
    height: 100%;
  }
  .sheet.square {
    width: min(100%, calc(64vh - 140px));
    aspect-ratio: 1;
    justify-self: center;
  }
  /* Plain polygons by what it is (Alex, 1 Jan 2027: "for everything else, use polygons"). */
  .pin {
    position: absolute;
    width: 11px;
    height: 11px;
    margin: -6px 0 0 -6px;
    border: 0;
    background: var(--sse-ink);
    clip-path: polygon(25% 7%, 75% 7%, 100% 50%, 75% 93%, 25% 93%, 0 50%);
    padding: 0;
    cursor: pointer;
  }
  .pin.notable {
    background: var(--sse-accent);
  }
  .pin.river {
    clip-path: polygon(0 20%, 100% 20%, 100% 80%, 0 80%);
  }
  .pin.peak {
    clip-path: polygon(50% 0, 100% 100%, 0 100%);
  }
  .pin.place {
    width: 14px;
    height: 14px;
    margin: -7px 0 0 -7px;
    clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
    background: var(--sse-accent);
  }
  .pin-name {
    position: absolute;
    margin: -8px 0 0 9px;
    line-height: 16px;
    font-size: 12px;
    white-space: nowrap;
    pointer-events: none;
    color: var(--sse-accent-ink);
    text-shadow:
      0 0 3px var(--sse-ground-raised),
      0 0 3px var(--sse-ground-raised),
      0 0 3px var(--sse-ground-raised);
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
  /* A way down: a triangle on its point. */
  .pin.cave {
    clip-path: polygon(0 0, 100% 0, 50% 100%);
    background: var(--sse-ink);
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
