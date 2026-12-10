// How each instrument reaches a player (PV2, what players see design 4.3): every GM screen document says live, still or
// gm in its `players` field, and the counts of still and gm may go down, never up, as with the other ledgers. Moving a
// screen from still to live is ordinary work for its owner thread: teach a players' part to draw it, declare it live,
// and lower the count here (WRITE_LEDGER=1 node --test tests/ui/players-reach.test.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkReach, livePart } from "../../packages/ui-contract/src/players-reach.ts";
import type { ScreenDoc } from "../../packages/ui-contract/src/screen.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const dirs = ["packages/shell/src/documents", "packages/shell/src/atlas"];
const screens: Record<string, ScreenDoc> = {};
for (const d of dirs) for (const f of readdirSync(root + d).filter((n) => n.endsWith(".gm.json"))) screens[`${d}/${f}`] = JSON.parse(readFileSync(`${root}${d}/${f}`, "utf8"));
const ledgerPath = `${root}tests/ui/players-reach-ledger.json`;

test("every GM screen says how it reaches a player, well formed", () => {
  for (const [file, doc] of Object.entries(screens)) {
    assert.ok(doc.players, `${file} has no players field: say live, still or gm`);
    assert.deepEqual(checkReach(doc.players), [], file);
  }
});

test("a live screen names a part the players' page has, or a players' screen that ships", () => {
  const parts = readFileSync(`${root}packages/views/player-stack/src/index.svelte.ts`, "utf8") + readFileSync(`${root}packages/views/system-3d/src/index.svelte.ts`, "utf8") + readFileSync(`${root}packages/views/body/src/index.svelte.ts`, "utf8") + readFileSync(`${root}packages/views/atlas/src/index.svelte.ts`, "utf8") + readFileSync(`${root}packages/views/surface/src/index.svelte.ts`, "utf8");
  const shipped = readdirSync(`${root}packages/shell/src/documents`);
  for (const [file, doc] of Object.entries(screens)) {
    const r = doc.players;
    if (r?.seat !== "live") continue;
    if (r.screen) assert.ok(shipped.includes(r.screen), `${file}: no players' screen ${r.screen}`);
    for (const p of [r.part, ...Object.values(r.by_style ?? {})]) if (p) assert.ok(parts.includes(`id: "${p}"`), `${file}: no players' part ${p}`);
  }
});

test("the stills and GM tools go down, never up", () => {
  const count = (seat: string) => Object.entries(screens).filter(([, d]) => d.players?.seat === seat).map(([f]) => f).sort();
  // Stills that do not draw through See as: their photograph is the GM's own view, held from players unless the GM lets
  // it go (warned on the Switchboard). Saying `sees_as` lowers this; only say it of an instrument that draws nothing the
  // seen-as role does not know (not even faded), and name it off the list in handover/status/run-desk.md.
  const ownView = Object.entries(screens).filter(([, d]) => d.players?.seat === "still" && !d.players.sees_as).map(([f]) => f).sort();
  const now = { still: count("still"), gm: count("gm"), own_view: ownView };
  if (process.env.WRITE_LEDGER) {
    writeFileSync(ledgerPath, JSON.stringify({ about: "GM screens players cannot draw live yet (still), tools never sent (gm), and stills that show the GM's own view whatever See as says (own_view), tests/ui/players-reach.test.ts. Goes down, never up.", still: now.still.length, gm: now.gm.length, own_view: now.own_view.length, files: now }, null, 1) + "\n");
    return;
  }
  const was = JSON.parse(readFileSync(ledgerPath, "utf8")) as { still: number; gm: number; own_view: number };
  assert.ok(now.own_view.length <= was.own_view, `stills showing the GM's own view went up from ${was.own_view} to ${now.own_view.length}: draw it through See as`);
  assert.ok(now.still.length <= was.still, `stills went up from ${was.still} to ${now.still.length}: draw the new screen live, or lower another`);
  assert.ok(now.gm.length <= was.gm, `GM tools went up from ${was.gm} to ${now.gm.length}`);
  // An absolute floor beside the ratio (engine map PHY-34): today's chart is live in every view style that has a stage.
  const chart = Object.values(screens).find((d) => d.id === "sse.workspace.gm")!;
  assert.equal(livePart(chart.players, "chart"), "sse.view.chart");
  assert.equal(livePart(chart.players, "3d"), "sse.view.system-3d");
});
