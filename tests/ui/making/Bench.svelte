<script lang="ts">
  import { Maker } from "../../../packages/chart-grammar/src/index.ts";
  import { driveCommand, MakingDesk, undoEdit, type CommandArgs, type PackDoc, type ScreenSeat, type ViewSession } from "../../../packages/ui-contract/src/index.ts";
  import { createWorkspace } from "../../../packages/shell/src/workspace.svelte.ts";
  import { RECIPE } from "./recipe-kind.ts";

  let added = $state.raw<PackDoc[]>([
    { format: "sse.pack/2", id: "fan.cook", version: "1.0.0", kind: ["universe"], licence: "CC-BY-4.0", provides: { other: { worlds: ["Mars", "Moon"], recipes: [{ id: "soup", title: "Soup for long voyages", blocks: [{ block: "words", words: "In today's fast-paced galaxy, soup is more than a meal: it is a testament to human ingenuity." }, { block: "steps", steps: ["Boil the water", "Eat"] }, { block: "load", to: { world: "Mars" } }] }] } } } as unknown as PackDoc,
  ]);
  let n = 0;
  const session = { seat: { authority: "gm" }, stack: () => ({ base: added, added, campaign: null, hash: "" }), send: async (i: { packs: PackDoc[] }) => ((added = JSON.parse(JSON.stringify(i.packs))), { status: "applied", event_id: `e${++n}` }) } as unknown as ViewSession;
  const ws = createWorkspace(0);
  const desk = new MakingDesk(() => session, ws, [RECIPE]);
  const seat = { state: () => ({ desk: "build" }), making: desk, undo: async () => void (await undoEdit(session, ws)) } as unknown as ScreenSeat;
  const drive = (c: string, a: CommandArgs = {}) => driveCommand(seat, c, a);
  Object.assign(globalThis, { bench: { drive, saved: () => added, draft: () => (desk.front ? JSON.parse(JSON.stringify(desk.front)) : null) } });
  const d = $derived(desk.front);
  const mine = $derived(((added.find((p) => p.id === "campaign.yours")?.provides as { other?: { recipes?: { id: string; title: string }[] } } | undefined)?.other?.recipes ?? []));
</script>

<main>
  <div class="edit">
    {#if d}
      <Maker kind={RECIPE} draft={d} part={desk.part} holds={desk.holds(RECIPE)} faults={desk.faults(d)} canUndo={desk.canUndo(d)} run={async (c, a) => { const r = await drive(c, a as CommandArgs); return r.status === "done" ? undefined : r.why; }} />
    {:else}
      <p>No draft open.</p>
    {/if}
  </div>
  <article data-live>
    <h1>{d?.doc.title ?? "Nothing in pencil"}</h1>
    {#each (d?.doc.blocks ?? []) as { block: string; words?: string; steps?: string[]; to?: { world: string } }[] as b, i (i)}
      {#if b.words !== undefined}<p>{b.words}</p>{/if}
      {#if b.steps}<ol>{#each b.steps as s, k (k)}<li>{s}</li>{/each}</ol>{/if}
      {#if b.block === "load"}<p>To {b.to?.world}</p>{/if}
    {/each}
    <ul data-yours>{#each mine as m (m.id)}<li>{m.title}</li>{/each}</ul>
  </article>
</main>

<style>
  main {
    display: grid;
    grid-template-columns: minmax(0, 420px) minmax(0, 1fr);
    gap: 32px;
    padding: 20px;
    font-family: var(--sse-font-body);
    color: var(--sse-ink);
  }
  @media (max-width: 700px) {
    main {
      grid-template-columns: minmax(0, 1fr);
      padding: 10px;
    }
  }
</style>
