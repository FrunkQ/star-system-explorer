// Every trigger in the GM shell goes through the screen command door (DR3a, drive API design 4.2): a new button, key or
// menu item is a row in `packages/ui-contract/src/screen-commands.ts`, called as `drive(id, args)`, never a direct call.
// This test reads App.svelte's markup and lists every event handler (`on<event>={...}`) that does not call `drive(`.
// The list below is the handlers that rightly do not: a panel's own state (a dialog closing, a hover, a field), the
// browser's own events (Back and Forward, a dropped file), and the doors left out of the table on purpose (the page
// reloads; DR3a log). A new handler that skips the door fails here until it is a table row, or is added below on
// purpose, in review. An entry that no longer matches fails too, so the list only shrinks. Keys are pinned by
// packages/ui-contract/test/screen-commands.test.ts. Not covered: props that are not named on<event> (go=, goPlace=).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));

/** Every `on<event>={...}` in a Svelte file's markup, as "<event> <body, whitespace folded>". */
export function handlersOf(svelte: string): string[] {
  const markup = svelte.slice(svelte.lastIndexOf("</script>"));
  const out: string[] = [];
  const re = /\s(on[a-z]+)=\{/g;
  for (let m = re.exec(markup); m; m = re.exec(markup)) {
    let i = m.index + m[0].length;
    for (let depth = 1; depth && i < markup.length; i++) depth += markup[i] === "{" ? 1 : markup[i] === "}" ? -1 : 0;
    out.push(`${m[1]} ${markup.slice(m.index + m[0].length, i - 1).replace(/\s+/g, " ").trim()}`);
  }
  return out;
}

/** The handlers that rightly do not drive, each with how many times it appears. */
const NOT_COMMANDS: readonly [string, number][] = [
  ["ondragover (e) => e.dataTransfer?.types.includes(\"Files\") && e.preventDefault()", 1],
  ["ondrop dropFile", 1],
  ["onpopstate fromHash", 1],
  ["onhashchange fromHash", 1],
  ["onpointerdown (e) => moreOpen && !(e.target as HTMLElement).closest(\".more\") && (moreOpen = false)", 1],
  ["onclose journeyClosed", 1],
  // The ride (travelogues TL3) closes its own overlay; the ride itself only moves the screen's date.
  // Closed, it goes on to no further postcard (LP6); at its own end it says what comes next, which the door then answers.
  ["onclose () => ((riding = null), dropNext())", 1],
  ["onend () => flightEnded(\"ride\")", 1],
  // A ride says when its date is running, so the sky waits (TL9): nothing anyone does.
  ["onmoving (is) => (ws.rides = is)", 1],
  ["onend endWalk", 1],
  ["onopen fromStart", 1],
  ["onpointerenter () => (peek = true)", 1],
  ["onpointerleave () => (peek = false)", 1],
  ["onclick () => (moreOpen = !moreOpen)", 1],
  ["onclick () => location.reload()", 1],
  ["onclick () => (setAside(), location.reload())", 1],
  ["onclick async () => downloadText(JSON.stringify({ kind: \"sse4-diagnostic\", failure, problems: [] }, null, 2), \"sse4-diagnostic.json\")", 1],
  ["onchange (next) => (ws.bookmarks = next)", 1],
  ["onstep stepCampaign", 1],
  ["onrate (r) => ws.setRate?.(r)", 1],
  ["onclick () => compareDialog?.showModal()", 1],
  ["onkept (note, now_myr, h) => ((whatNote = note), now_myr !== null && ws.setClock?.(reopenAt(ws.time!, atAge(ws.birth_s ?? PRESENT_S, now_myr * 1e6))), (status = { ...status, hash: h }), ws.revision++)", 1],
  ["onclick () => (explorersNote = null)", 1],
  ["onclick () => restoreSetAside() && location.reload()", 1],
  ["onclick () => void downloadRescue(setAsideText() ?? \"\", \"sse4-set-aside-campaign.json.gz\")", 1],
  ["onclick () => (keptNote = null)", 1],
  ["onchange () => (ws.revision++, ws.notePhysics())", 1],
  ["onclose () => (perfOn = false)", 1],
  ["onclose () => (lensOpen = !!lensDialog?.open)", 1],
  ["onsave saveLens", 1],
  ["ondelete deleteLens", 1],
  ["onclose () => ((agentsOpen = !!agentsDialog?.open), agentsOpen || ((describing = null), (asking = null), (tarsAsking = null)))", 1],
  // FB3: the notice of an error no message showed is dismissed by the person; its own Ask Tars and Report go through the door.
  ["onclick () => (pageProblem = null)", 1],
  ["onclose () => (makeOpen = !!makeDialog?.open)", 1],
  ["onview setView", 1],
  ["onclick freshSettings", 1],
  ["onclick () => (freshWhich = null)", 2],
  ["onclick () => saveFile()", 1],
  ["onclick freshEverything", 1],
  ["onclick () => (freshWhich = \"settings\")", 1],
  ["onclick () => (freshWhich = \"everything\")", 1],
  ["onclick () => saveFile(notesTravel)", 1],
  ["onchange pickFile", 1],
  ["onclick openOpened", 5],
  ["onclick () => fetchNeeds(\"needed\")", 1],
  ["onclick () => fetchNeeds(\"newest\")", 1],
  ["onclick askNeedsAgain", 1],
  ["onclick () => startFresh(true)", 1],
  ["onclick () => startFresh(false)", 1],
  ["onclick () => (confirmFresh = false)", 1],
  ["onclick () => (confirmFresh = true)", 1],
  ["onbackup () => saveFile()", 1],
  ["onclose () => !addDialog?.open && ((addFor = null), (addShown = false), (ws.adding = null))", 1],
  ["onadd addClip", 1],
  // OF1: a pack kept on this device, offered to the Campaign dialog as a picked file is (pickFile above).
  ["onadd addKept", 1],
  ["onclose () => !constructDialog?.open && ((constructAt = null), ws.adding?.what === \"construct\" && (ws.adding = null))", 1],
  ["onadded constructAdded", 1],
  ["onclose () => (lacking = null)", 1],
  ["onclose () => !clipDialog?.open && (pasted = null)", 1],
  ["onclick placePaste", 1],
  ["onclose () => ((newsDot = unseenNews()), (reportsDot = moved(loadReports()).length > 0), (reportError = null))", 1],
  ["onclose () => (objMenu = null)", 1],
];

test("every handler in the GM shell calls drive(), except the listed local ones", () => {
  const all = handlersOf(readFileSync(`${root}packages/shell/src/App.svelte`, "utf8"));
  assert.ok(all.filter((h) => /\bdrive\(/.test(h)).length > 30, "the scan finds the handlers that drive");
  const counts = new Map<string, number>();
  for (const h of all) if (!/\bdrive\(/.test(h)) counts.set(h, (counts.get(h) ?? 0) + 1);
  const allowed = new Map(NOT_COMMANDS);
  const skipping = [...counts].filter(([h, n]) => n > (allowed.get(h) ?? 0)).map(([h]) => h);
  assert.deepEqual(skipping, [], "a new trigger skips the door: make it a row of screen-commands.ts and call drive(id, args)");
  const stale = [...allowed].filter(([h, n]) => (counts.get(h) ?? 0) < n).map(([h]) => h);
  assert.deepEqual(stale, [], "listed handlers that are gone or now drive: take them off the list");
});

test("the scan reads a handler with braces inside it", () => {
  const svelte = `<script></script>\n<button onclick={() => { a({ b: 1 }); }}>x</button><X onpick={(id) => void drive("object." + id, { address })} />`;
  assert.deepEqual(handlersOf(svelte), ["onclick () => { a({ b: 1 }); }", 'onpick (id) => void drive("object." + id, { address })']);
});
