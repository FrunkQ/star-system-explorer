<!-- Listen (FH13; From here design, section 9): hear a clip as this place's own air would carry it. One section of the
     info panel, closed until asked for and remembered. The user can bring a clip of their own, a file or a few seconds
     of the microphone; it stays in this page's memory and is never sent or kept. The chart and the words say what the
     air does, so nothing here needs the sound to be heard. -->
<script lang="ts" module>
  import type { Clip } from "./listen-clips.ts";
  /** The user's own clip, kept while the page is open so it can be taken from world to world. */
  let mine: Clip | null = null;
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { drawn, HEARD, listenPath, listenWords, DISTANCES_M, distanceStep, readListen, readListenAirs, SOUND_LABELS, type HeardBy, type ListenAirs, type ListenReads, type ListenSettings } from "../../ui-contract/src/index.ts";
  import { Segmented } from "../../chart-grammar/src/index.ts";
  import { CLIP_MOST_S, CLIP_RATE, MADE_CLIPS, madeClip, readOwnClip } from "./listen-clips.ts";
  import { canPlay, play, stop, wake } from "./listen-player.ts";
  import { CHART_HZ, makeListen, type ListenAnswer, type ListenMade, type ListenWork } from "./listen-worker.ts";

  let { reads, system, body, lat, lon, day, when }: {
    reads: ListenReads;
    system: string;
    body: string;
    lat: number;
    lon: number;
    /** The campaign's day, asked for at each read. */
    day: () => number | Promise<number>;
    /** Anything whose change means the air should be read again (the clock, an edit). */
    when?: unknown;
  } = $props();

  const STORE = "sse4.listen";
  function load(): ListenSettings {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(STORE);
    } catch {
      /* private window: settings last for this page only */
    }
    return readListen(raw, MADE_CLIPS.map((c) => c.id));
  }
  let st = $state<ListenSettings>(load());
  $effect(() => {
    const s = JSON.stringify(st);
    try {
      localStorage.setItem(STORE, s);
    } catch {
      /* private window */
    }
  });

  // ── The clip ───────────────────────────────────────────────────────────────────────────────────────────────────────
  let own = $state.raw<Clip | null>(mine);
  let useOwn = $state(mine !== null);
  let trouble = $state<string | null>(null);
  let reading = $state(false);
  const clip = $derived(st.open ? (useOwn && own ? own : madeClip(st.clip)) : null);
  let picker = $state<HTMLInputElement>();
  async function take(label: string, file: Blob) {
    trouble = null;
    reading = true;
    try {
      const c = await readOwnClip(label, file);
      mine = own = c;
      useOwn = true;
    } catch (e) {
      trouble = (e as Error).message;
    }
    reading = false;
  }
  function chosen(e: Event & { currentTarget: HTMLInputElement }) {
    const f = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (f) void take(f.name, f);
  }
  let recorder = $state.raw<MediaRecorder | null>(null);
  let gone = false;
  async function record() {
    if (recorder) return recorder.stop();
    trouble = null;
    hush();
    let mic: MediaStream;
    try {
      // The browser's own tidying of a voice would hide what the air does to it.
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch {
      trouble = "The microphone was not allowed, or there is none.";
      return;
    }
    const off = () => mic.getTracks().forEach((t) => t.stop());
    if (gone) return off();
    const r = new MediaRecorder(mic);
    const parts: Blob[] = [];
    r.ondataavailable = (e) => void parts.push(e.data);
    const longest = setTimeout(() => r.state !== "inactive" && r.stop(), CLIP_MOST_S * 1000);
    r.onstop = () => {
      clearTimeout(longest);
      off();
      recorder = null;
      if (!gone) void take("Your recording", new Blob(parts, { type: r.mimeType }));
    };
    r.start();
    recorder = r;
  }

  // ── The air here, and the air it was recorded in ───────────────────────────────────────────────────────────────────
  let airs = $state.raw<ListenAirs | null>(null);
  let failed = $state<string | null>(null);
  let of = "";
  let airGen = 0;
  $effect(() => {
    void when;
    const at = { system, body, lat, lon };
    const g = ++airGen;
    if (!st.open) return;
    const key = JSON.stringify(at);
    if (key !== of) {
      // Another place: never the last one's air under this one's name.
      of = key;
      airs = null;
      hush();
    }
    void (async () => {
      const r = await readListenAirs(reads, { ...at, day: await untrack(day) });
      if (g !== airGen) return;
      failed = r.ok ? null : r.message;
      airs = r.ok ? r.airs : null;
    })();
  });
  const path = $derived(airs && clip ? listenPath(airs, clip.source, st.heard, st.distance_m) : null);
  const words = $derived(airs && clip ? listenWords(airs, clip.source, st.heard, st.distance_m) : null);

  // ── The clip taken through it, ready before it is asked for ────────────────────────────────────────────────────────
  let made = $state.raw<ListenMade | null>(null);
  let worker: Worker | null | undefined;
  let madeGen = 0;
  function start(): Worker | null {
    if (worker !== undefined) return worker;
    try {
      worker = new Worker(new URL("./listen-worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (ev: MessageEvent<ListenAnswer>) => {
        if (ev.data.id === madeGen) arrived(ev.data);
      };
      worker.onerror = () => {
        // No worker here: the page does it itself.
        worker = null;
        if (last) arrived(makeListen(last));
      };
    } catch {
      worker = null;
    }
    return worker;
  }
  let last: ListenWork | null = null;
  function arrived(m: ListenMade) {
    made = m;
    if (wanted) (wanted = false), sound("here");
  }
  $effect(() => {
    const [c, p, even] = [clip, path, st.even];
    const g = ++madeGen;
    made = null;
    if (!c || !p) return;
    // A slider on the move asks once it rests.
    const t = setTimeout(() => {
      last = { samples: c.samples, rate: CLIP_RATE, path: p, even };
      const w = start();
      if (w) w.postMessage({ ...last, id: g });
      else arrived(makeListen(last));
    }, 120);
    return () => clearTimeout(t);
  });

  // ── Playing ────────────────────────────────────────────────────────────────────────────────────────────────────────
  let playing = $state<"here" | "clip" | null>(null);
  /** Play was pressed before the clip was ready. */
  let wanted = $state(false);
  let turn = 0;
  function hush() {
    turn++;
    wanted = false;
    playing = null;
    stop();
  }
  function sound(which: "here" | "clip") {
    const x = which === "here" ? made?.samples : clip?.samples;
    if (!x) return;
    const n = ++turn;
    play(x, () => n === turn && (playing = null));
    playing = which;
  }
  function press(which: "here" | "clip") {
    if (playing === which || (which === "here" && wanted)) return hush();
    hush();
    wake();
    if (which === "here" && !made) return void (wanted = true);
    sound(which);
  }
  function set(change: Partial<ListenSettings>) {
    hush();
    Object.assign(st, change);
  }
  $effect(() => () => {
    gone = true;
    hush();
    if (recorder && recorder.state !== "inactive") recorder.stop();
    worker?.terminate();
  });

  const level = $derived.by(() => {
    if (!made) return null;
    const db = Math.round(Math.abs(made.raised_db));
    if (st.even) return db >= 3 ? `Turned ${made.raised_db > 0 ? "up" : "down"} ${db} decibels to compare.` : null;
    if (made.raised_db > 45) return "This is too faint to hear.";
    return made.clipped ? "This is louder than a speaker can play, so its loudest parts are cut." : null;
  });

  // The chart: loudness left at each pitch, as it is played, against the clip as it was recorded.
  const W = 300;
  const H = 74;
  const DEEP = 70;
  const chart = $derived.by(() => {
    if (!made) return null;
    const up = st.even ? made.raised_db : 0;
    const heard = made.here_db.map((v) => v + up);
    const top = Math.max(...made.clip_db, ...heard);
    const line = (db: number[]) => db.map((v, i) => `${i ? "L" : "M"}${drawn((i * W) / (db.length - 1))} ${drawn(4 + (H - 4) * Math.min(1, (top - v) / DEEP))}`).join("");
    return { clip: line(made.clip_db), here: line(heard) };
  });
  const xOf = (hz: number) => (W * Math.log2(hz / CHART_HZ[0]!)) / Math.log2(CHART_HZ[CHART_HZ.length - 1]! / CHART_HZ[0]!);
  const why = $derived(`${SOUND_LABELS.real}: worked out from this air's gases, pressure and warmth. Wind, echoes and layers of air that bend sound are left out.${airs?.here?.estimated?.length ? " How this air soaks up sound is partly an estimate." : ""}`);
</script>

<section class="listen" data-listen={st.open ? "open" : "closed"} data-listen-made={made ? "ready" : undefined} aria-label="Listen">
  <h3>
    <button type="button" class="open" aria-expanded={st.open} data-listen-open onclick={() => set({ open: !st.open })}><span aria-hidden="true">{st.open ? "▾" : "▸"}</span> Listen here</button>
    {#if st.open}<span class="tag" title={why}>{SOUND_LABELS.real}</span>{/if}
  </h3>
  {#if st.open}
    <div class="row">
      <label class="pick">Clip
        <select
          data-listen-clip
          value={useOwn && own ? "own" : st.clip}
          onchange={(e) => {
            const v = e.currentTarget.value;
            useOwn = v === "own";
            set(useOwn ? {} : { clip: v });
          }}
        >
          {#each MADE_CLIPS as c (c.id)}<option value={c.id}>{c.label}</option>{/each}
          {#if own}<option value="own">{own.label}</option>{/if}
        </select>
      </label>
    </div>
    <div class="row">
      <button type="button" data-listen-file disabled={reading || !!recorder} title="A sound or video file. It stays on this device; the first {CLIP_MOST_S} seconds are used." onclick={() => picker?.click()}>{reading ? "Reading…" : "Your own file…"}</button>
      <button type="button" data-listen-mic aria-pressed={!!recorder} disabled={reading} title="Up to {CLIP_MOST_S} seconds. It stays on this device." onclick={record}>{recorder ? "Stop recording" : "Record"}</button>
      <input bind:this={picker} type="file" accept="audio/*,video/*" hidden data-listen-input onchange={chosen} />
    </div>
    {#if trouble}<p class="quiet" role="alert" data-listen-trouble>{trouble}</p>{/if}
    <div class="heard"><span aria-hidden="true">Heard by</span> <Segmented label="Heard" value={st.heard} options={HEARD.map((h) => ({ ...h }))} onchange={(h: HeardBy) => set({ heard: h })} /></div>
    <label class="far">From <b data-listen-distance>{st.distance_m} m</b> away
      <input type="range" min="0" max={DISTANCES_M.length - 1} value={distanceStep(st.distance_m)} aria-valuetext="{st.distance_m} metres" oninput={(e) => set({ distance_m: DISTANCES_M[Number(e.currentTarget.value)]! })} />
    </label>
    <div class="row">
      <button type="button" class="play" data-listen-play disabled={!canPlay() || !path || !!recorder} title={canPlay() ? undefined : "This browser cannot play sound."} aria-pressed={playing === "here" || wanted} onclick={() => press("here")}>{playing === "here" ? "Stop" : wanted ? "Working…" : "Play here"}</button>
      <button type="button" data-listen-home disabled={!canPlay() || !!recorder} aria-pressed={playing === "clip"} onclick={() => press("clip")}>{playing === "clip" ? "Stop" : "As recorded"}</button>
      <label class="even"><input type="checkbox" checked={st.even} onchange={(e) => set({ even: e.currentTarget.checked })} data-listen-even /> Even loudness</label>
    </div>
    {#if failed}
      <p class="quiet" data-listen-failed>No sound read here: {failed}</p>
    {:else if !words}
      <p class="quiet">Reading the air…</p>
    {:else}
      {#if path}
        <figure>
          <svg viewBox="0 0 {W} {H + 16}" role="img" aria-label="Loudness at each pitch: as recorded, and here">
            {#if chart}
              <path class="was" d={chart.clip} />
              <path class="fill" d="{chart.here}L{W} {H}L0 {H}Z" />
              <path class="is" d={chart.here} />
            {/if}
            <line x1="0" x2={W} y1={H} y2={H} />
            <text x="0" y={H + 13}>low</text>
            <text x={xOf(1000)} y={H + 13} text-anchor="middle">1,000 Hz</text>
            <text x={W} y={H + 13} text-anchor="end">high</text>
          </svg>
          <figcaption><span class="key was"></span> as recorded <span class="key is"></span> here</figcaption>
        </figure>
      {/if}
      <p data-listen-air>{words.air}</p>
      <p data-listen-says aria-live="polite">{[...words.says, ...(level ? [level] : [])].join(" ")}</p>
    {/if}
  {/if}
</section>

<style>
  .listen {
    margin: 8px 0 12px;
    padding-bottom: 10px;
    border-bottom: var(--sse-line) solid var(--sse-rule);
    font-size: 13px;
  }
  h3 {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 0;
    font-size: 15px;
  }
  .open {
    padding: 0;
    min-height: 32px;
    font: inherit;
    color: var(--sse-ink);
    background: transparent;
    border: 0;
    cursor: pointer;
  }
  .open:hover {
    text-decoration: underline;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 8px 0;
  }
  .pick {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1;
    min-width: 0;
  }
  select {
    flex: 1;
    min-width: 0;
    height: 32px;
    font: inherit;
    color: var(--sse-ink);
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-ink-faint);
    border-radius: var(--sse-radius);
  }
  .row button {
    min-height: 32px;
    padding: 0 12px;
    font: inherit;
    color: var(--sse-ink);
    background: transparent;
    border: var(--sse-line) solid var(--sse-ink-faint);
    border-radius: var(--sse-radius);
    cursor: pointer;
  }
  .row button:hover:not(:disabled) {
    border-color: var(--sse-ink);
  }
  .row button:disabled {
    color: var(--sse-ink-muted);
    cursor: not-allowed;
  }
  .row .play:not(:disabled) {
    color: var(--sse-on-ink);
    background: var(--sse-ink);
    border-color: var(--sse-ink);
  }
  .heard {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .far {
    display: block;
    margin-top: 10px;
  }
  .far input {
    display: block;
    width: 100%;
    height: 32px;
    margin: 0;
    accent-color: var(--sse-ink);
  }
  figure {
    margin: 8px 0;
  }
  svg {
    display: block;
    width: 100%;
  }
  svg path {
    fill: none;
    stroke-width: 1.5;
    vector-effect: non-scaling-stroke;
  }
  svg .was {
    stroke: var(--sse-ink-muted);
    stroke-dasharray: 3 3;
  }
  svg .is {
    stroke: var(--sse-accent);
  }
  svg .fill {
    fill: var(--sse-accent);
    opacity: 0.18;
  }
  svg line {
    stroke: var(--sse-rule);
  }
  svg text {
    font-size: 11px;
    fill: var(--sse-ink-muted);
  }
  figcaption {
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .key {
    display: inline-block;
    width: 16px;
    margin-right: 2px;
    vertical-align: middle;
    border-top: 2px solid var(--sse-accent);
  }
  .key.was {
    border-top: 2px dashed var(--sse-ink-muted);
  }
  .key.is {
    margin-left: 10px;
  }
  p {
    margin: 4px 0 0;
  }
  .tag {
    padding: 0 6px;
    border: 1px solid var(--sse-ink-faint);
    border-radius: 9px;
    font-size: 11px;
    font-weight: 400;
    color: var(--sse-ink-muted);
  }
  .quiet {
    color: var(--sse-ink-muted);
  }
</style>
