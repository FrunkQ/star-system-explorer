<!--
  New world (world histories design 2B way 1, package WH8, first part): slide the distance, then pick what goes there.
  "What forms here" is formation run round a star like this one, the world each run made nearest that distance (the
  same runs Add here uses); "Any kind" is each kind the class atlas knows, with its picture from the class gallery's
  drawn globes; "Something else" is a mass and a size of your own, marked impossible. Whatever is picked goes in as one
  change at the slider's distance, and the physics works out the rest. Close enough is the aim: the chart and the card
  set it exactly afterwards.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { anythingClip, auWords, clipAt, distAt, distPos, formsHere, placeBodies, placeClip, roundTo, say, worldKinds, type Clip, type FormsHere, type PackDoc, type SceneSubject, type SystemScene, type ViewContext, type WorldKind } from "../../../ui-contract/src/index.ts";
  import { drawClassPictures, pictureOf } from "../../reference/src/class-picture.svelte.ts";

  let {
    ctx,
    scene,
    star,
    au = $bindable(1),
    onadded,
  }: {
    ctx: ViewContext;
    scene: SystemScene;
    star: SceneSubject;
    au?: number;
    onadded: (address: string, words: string) => void;
  } = $props();

  const ws = $derived(ctx.workspace);
  let name = $state("");
  let problem = $state<string | null>(null);
  let adding = $state(false);
  const starMass = $derived.by(() => {
    const m = star.facts.find((f) => f.field === "mass_sun")?.value;
    return typeof m === "number" && m > 0 ? m : null;
  });

  // What forms here: formation runs at the distance, a moment after the slider stops.
  let found = $state.raw<FormsHere[] | null>(null);
  let runs = $state(0);
  let looking = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let asked = 0;
  $effect(() => {
    const [a, m] = [au, starMass];
    untrack(() => {
      clearTimeout(timer);
      if (!m) return;
      looking = true;
      timer = setTimeout(async () => {
        const ask = ++asked;
        const r = await formsHere(ctx.session, { system: scene.system ?? "", star_mass_sun: m, a_au: a, packs: ctx.session.stack().base.map((p) => ({ id: p.id, version: String(p.version ?? "") })) });
        if (ask !== asked) return;
        looking = false;
        if (!r.ok) return void ((problem = r.message), (found = null));
        found = r.found;
        runs = r.runs;
      }, 450);
    });
    return () => clearTimeout(timer);
  });

  // Any kind: the class atlas's kinds, from the stack (or the base atlas the shell ships), each with its globe.
  const stackPacks = $derived(ctx.session.stack().base as PackDoc[]);
  let shippedAtlas = $state.raw<PackDoc | null>(null);
  $effect(() => {
    if (worldKinds(stackPacks).length || shippedAtlas) return;
    void fetch("packs/base-atlas.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => p && (shippedAtlas = p as PackDoc))
      .catch(() => {});
  });
  const atlasPacks = $derived<PackDoc[]>(worldKinds(stackPacks).length ? stackPacks : shippedAtlas ? [shippedAtlas] : []);
  const kinds = $derived<WorldKind[]>(worldKinds(atlasPacks));
  const packOf = (cls: string): PackDoc | null => atlasPacks.find((p) => ((p.provides as { other?: { classes?: { id: string }[] } } | undefined)?.other?.classes ?? []).some((c) => c.id === cls)) ?? null;
  $effect(() => {
    const ks = kinds.map((k) => k.class);
    const doc = ks.length ? packOf(ks[0]!) : null;
    if (doc) untrack(() => drawClassPictures(ctx.session, doc.id, ks, [], { docOf: packOf, page: true }));
  });

  let openMore = $state(false);
  let mass = $state(1);
  let radius = $state(1);

  async function add(c: Clip, words: string) {
    if (adding) return;
    adding = true;
    problem = null;
    try {
      const nm = name.trim() || words;
      const clip: Clip = { ...c, events: c.events.map((e) => (e.node === c.root && e.field === "name" ? { ...e, value: nm } : e)) };
      if (!clip.events.some((e) => e.node === clip.root && e.field === "name")) clip.events.push({ kind: "authored.set", node: clip.root, field: "name", value: nm });
      // A free address: the next body slot that has never held anything (a withdrawn body keeps its history).
      const taken = scene.subjects.map((x) => x.address);
      let p: ReturnType<typeof placeClip> | null = null;
      for (let i = 0; i < 64 && !p; i++) {
        const q = placeClip(clipAt(clip, au), { system: scene.system ?? "", host: star.address, hostKind: "star", taken });
        const root = q.placed[0]!.address;
        if ((await ctx.session.history(root)).length) taken.push(root);
        else p = q;
      }
      if (!p) return void (problem = "Could not find a free place for it.");
      const roots = p.placed.filter((x) => x.parent === star.address).map((x) => x.address);
      const r = await placeBodies(ctx.session, ws, { edits: p.edits, roots, words: nm });
      if (r.status !== "applied") return void (problem = `Could not add it: ${r.status === "refused" ? r.reason : r.status === "error" ? r.message : "sent to the game master to approve"}.`);
      name = "";
      onadded(roots[0]!, nm);
    } finally {
      adding = false;
    }
  }
  const fmt = (x: number) => roundTo(x, x < 0.1 ? 1 : 2);
</script>

<h2>A new world round {star.label}</h2>

<p class="step"><span class="num">1</span> Slide the distance</p>
<label class="dist">
  <span class="muted">From the star</span>
  <input type="range" min="0" max="1" step="0.001" value={distPos(au)} oninput={(e) => (au = distAt(Number(e.currentTarget.value)))} aria-label="Distance from the star" data-add-distance />
  <b data-add-au>{auWords(au)}</b>
</label>
<p class="muted small">Close enough is fine: afterwards drag it along its orbit on the chart, or type exact figures on its card.</p>

<p class="step"><span class="num">2</span> Pick what goes there</p>
<label class="name">Name <input type="text" bind:value={name} placeholder="New world" data-add-name /></label>

{#if kinds.length}
  <h3>Any kind</h3>
  <ul class="tiles" data-add-kinds>
    {#each kinds as k (k.class)}
      {@const doc = packOf(k.class)}
      {@const pic = doc ? pictureOf(doc.id, k.class) : undefined}
      <li>
        <button type="button" class="tile" disabled={adding} onclick={() => add(k.clip, `New ${k.name.toLowerCase()}`)} data-add-kind={k.class} title="{k.name}, like {k.like}: {say(k.mass_kg, 'mass', { class: 'planet' }).text}. {k.says}">
          {#if pic?.state === "drawn"}<span class="turn" style:--n={pic.frames} style:--w="64px" style:background-image="url({pic.sheet})" aria-hidden="true"></span>{:else}<span class="blank" aria-hidden="true"></span>{/if}
          <span class="tname">{k.name}</span>
          <small>like {k.like}</small>
        </button>
      </li>
    {/each}
  </ul>
  <p class="muted small">A kind is where it starts: it goes in with its example's mass and size, and the physics reads its class off the results there, so the label can change.</p>
{/if}

<h3>What forms here</h3>
{#if !starMass}<p class="muted small">The star has no mass yet, so formation cannot be run round it.</p>
{:else if looking}<p class="muted small" role="status">Running formation round a star like {star.label}…</p>
{:else if found}
  {#if found.length}
    <ul class="offers" data-forms-here>
      {#each found as f (f.seed)}
        <li>
          <span><b>{fmt(f.mass_earth)} Earth masses</b>, {fmt(f.radius_earth)} Earth radii <small class="muted">formed at {fmt(f.formed_au)} AU in one of {runs} runs</small></span>
          <button type="button" disabled={adding} onclick={() => add(f.clip, "New world")}>Add this</button>
        </li>
      {/each}
    </ul>
  {:else}<p class="muted small" data-forms-nothing>None of {runs} formation runs made a world near {auWords(au)}. Pick a kind above, or slide the distance.</p>{/if}
{/if}

<button type="button" class="fold" aria-expanded={openMore} onclick={() => (openMore = !openMore)}>{openMore ? "▾" : "▸"} Something else</button>
{#if openMore}
  <p class="muted small">Any world you like. It goes in marked impossible, because you chose it and the physics did not make it here; the physics still works out the rest from it.</p>
  <div class="row">
    <label>Mass <input type="number" min="0" step="any" bind:value={mass} /> Earth masses</label>
    <label>Radius <input type="number" min="0" step="any" bind:value={radius} /> Earth radii</label>
    <button type="button" disabled={adding || !(mass > 0) || !(radius > 0)} onclick={() => add(anythingClip({ name: name.trim() || "New world", kind: "planet", mass_earth: mass, radius_earth: radius }), "New world")} data-add-anything>Add it, marked impossible</button>
  </div>
{/if}
{#if problem}<p role="alert">{problem}</p>{/if}

<style>
  h2 {
    margin: 0 0 6px;
    font-family: var(--sse-font-display);
  }
  h3 {
    margin: 14px 0 6px;
    font-size: 14px;
  }
  .step {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 16px 0 6px;
    font-weight: 600;
  }
  .num {
    display: inline-grid;
    place-items: center;
    width: 1.5em;
    height: 1.5em;
    border-radius: 50%;
    background: var(--sse-ink);
    color: var(--sse-on-ink);
    font-size: 0.8em;
  }
  .dist {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 8px 12px;
    align-items: center;
  }
  .dist input {
    width: 100%;
    accent-color: var(--sse-accent);
  }
  .dist b {
    font-variant-numeric: tabular-nums;
    min-width: 6em;
    text-align: right;
  }
  .name input {
    margin-left: 6px;
  }
  .tiles {
    list-style: none;
    padding: 0;
    margin: 6px 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
    gap: 8px;
  }
  .tile {
    width: 100%;
    display: grid;
    justify-items: center;
    gap: 4px;
    padding: 10px 6px;
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: 10px;
    background: var(--sse-ground-raised);
    color: inherit;
    font: inherit;
    cursor: pointer;
    transition: transform var(--sse-motion-quick, 120ms) var(--sse-ease, ease-out);
  }
  .tile:hover {
    border-color: var(--sse-ink);
  }
  .tile:active {
    transform: translateY(1px);
  }
  .tile small {
    color: var(--sse-ink-muted);
    font-size: 11px;
  }
  .tname {
    font-weight: 600;
    font-size: 13px;
  }
  .turn,
  .blank {
    display: block;
    width: var(--w, 64px);
    height: var(--w, 64px);
    border-radius: 50%;
  }
  .blank {
    border: var(--sse-line) dashed var(--sse-rule);
  }
  .turn {
    background-repeat: no-repeat;
    background-size: calc(var(--w) * var(--n)) var(--w);
    background-position: 0 0;
    animation: turn 24s steps(var(--n)) infinite;
  }
  @keyframes turn {
    to {
      background-position: calc(var(--w) * var(--n) * -1) 0;
    }
  }
  .offers {
    list-style: none;
    padding: 0;
    margin: 6px 0;
  }
  .offers li {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 6px 0;
    border-top: var(--sse-line) solid var(--sse-rule);
    font-size: 14px;
  }
  .offers button,
  .row button {
    height: 34px;
    padding: 0 12px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ink);
    color: var(--sse-on-ink);
    font: inherit;
    flex: none;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .fold {
    display: block;
    margin-top: 14px;
    padding: 4px 0;
    border: 0;
    background: none;
    color: var(--sse-ink-muted);
    font: inherit;
    font-size: 12px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    cursor: pointer;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
  }
  .row input[type="number"] {
    width: 6em;
  }
  .muted {
    color: var(--sse-ink-muted);
  }
  .small {
    font-size: 13px;
  }
  @media (prefers-reduced-motion: reduce) {
    .turn {
      animation: none;
    }
    .tile {
      transition: none;
    }
  }
</style>
