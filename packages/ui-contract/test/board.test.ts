// The Switchboard's board (track PB1): sends, Everyone as a layer, holds, Hold all, going back, screens and history.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BoardHistory, back, emptyBoard, hold, holdAll, landing, lift, moveScreen, redirect, rejoin, release, releaseAll, resolve, screenHello, send, setSignal, signalOf, swapScreens, upgradeBoard, type Board } from "../src/board.ts";
import type { Shown } from "../src/seat.ts";

const sol: Shown = { scope: "u:k/sys:sol", title: "The Solar System" };
const mars: Shown = { scope: "u:k/sys:sol", title: "Mars, landing", screen: "players.land.screen.json", landing: { body: "u:k/sys:sol/body:4" } };
const tarn: Shown = { scope: "u:k/sys:tarn", title: "Tarn" };
const title = (b: Board, role: string, screen?: string) => {
  const r = resolve(b, role, screen);
  return r.held ? `held:${typeof r.held === "string" ? r.held : r.held.text}` : "off" in r.shown ? "off" : r.shown.title;
};

test("the first send to Everyone is the floor; once a role has its own line, Everyone is a layer that lifts", () => {
  let b = emptyBoard({ scope: "u:k/sys:kestrel", title: "Kestrel" });
  b = send(b, "everyone", sol);
  assert.equal(b.over.length, 0);
  assert.equal(title(b, "bridge"), "The Solar System");
  b = send(b, "role:telescope", mars);
  assert.equal(title(b, "telescope"), "Mars, landing");
  assert.equal(title(b, "bridge"), "The Solar System");
  b = send(b, "everyone", tarn);
  assert.equal(title(b, "telescope"), "Tarn", "a layer covers every role");
  assert.equal(title(b, "bridge"), "Tarn");
  b = lift(b);
  assert.equal(title(b, "telescope"), "Mars, landing", "Lift gives each role back what it had");
  assert.equal(title(b, "bridge"), "The Solar System");
});

test("a send to a role while a layer is on goes underneath, ready for when it lifts", () => {
  let b = send(send(emptyBoard(sol), "role:bridge", sol), "everyone", tarn);
  b = send(b, "role:bridge", mars);
  assert.equal(title(b, "bridge"), "Tarn");
  assert.equal(title(lift(b), "bridge"), "Mars, landing");
});

test("pressing again goes back one send; a line with nothing before it goes", () => {
  let b = send(emptyBoard(sol), "role:bridge", tarn);
  b = send(b, "role:bridge", mars);
  b = back(b, "role:bridge");
  assert.equal(title(b, "bridge"), "Tarn");
  b = back(b, "role:bridge");
  assert.equal(b.lines["role:bridge"], undefined);
  assert.equal(title(b, "bridge"), "The Solar System");
});

test("a hold shows only its card, never the source beneath; release gives back the latest", () => {
  let b = send(emptyBoard(sol), "role:bridge", tarn);
  b = hold(b, "role:bridge", "joke");
  const r = resolve(b, "bridge");
  assert.deepEqual(r, { shown: { off: true }, held: "joke" });
  b = send(b, "role:bridge", mars);
  assert.equal(title(b, "bridge"), "held:joke", "a held line takes the new source and stays held");
  b = release(b, "role:bridge");
  assert.equal(title(b, "bridge"), "Mars, landing");
});

test("holding a role with no line of its own, then releasing, leaves it following the table again", () => {
  let b = hold(emptyBoard(sol), "role:bridge", { text: "Stand by" });
  assert.equal(title(b, "bridge"), "held:Stand by");
  assert.equal(title(b, "telescope"), "The Solar System");
  b = release(b, "role:bridge");
  assert.equal(b.lines["role:bridge"], undefined);
  b = send(b, "everyone", tarn);
  assert.equal(title(b, "bridge"), "Tarn");
});

test("Hold all holds everything and Release all leaves earlier holds held", () => {
  let b = hold(send(emptyBoard(sol), "role:bridge", tarn), "role:telescope", "plain");
  b = holdAll(b, "blank");
  assert.equal(title(b, "bridge"), "held:blank");
  assert.equal(title(b, "telescope"), "held:blank");
  b = releaseAll(b);
  assert.equal(title(b, "bridge"), "Tarn");
  assert.equal(title(b, "telescope"), "held:plain");
});

test("screens: hello keeps the GM's role, its own line, back with its role, move and swap", () => {
  let b = screenHello(emptyBoard(sol), "k3f9", { name: "Mira's tablet", role: "bridge" });
  b = screenHello(b, "w1", { name: "Wall TV", role: "telescope" });
  b = moveScreen(b, "k3f9", "telescope");
  b = screenHello(b, "k3f9", { name: "Mira's tablet", role: "bridge" });
  assert.equal(b.screens.k3f9!.role, "telescope", "a returning screen keeps the role the GM gave it");
  b = send(b, "screen:k3f9", mars);
  assert.equal(title(b, "telescope", "k3f9"), "Mars, landing");
  assert.equal(title(b, "telescope", "w1"), "The Solar System");
  b = rejoin(b, "screen:k3f9");
  assert.equal(title(b, "telescope", "k3f9"), "The Solar System");
  b = swapScreens(b, "k3f9", "w1");
  assert.deepEqual([b.screens.k3f9!.role, b.screens.w1!.role], ["telescope", "telescope"]);
  b = moveScreen(b, "w1", "bridge");
  b = swapScreens(b, "k3f9", "w1");
  assert.deepEqual([b.screens.k3f9!.role, b.screens.w1!.role], ["bridge", "telescope"]);
});

test("a redirected role's sends land on the role it is on tonight, without loops", () => {
  let b = redirect(emptyBoard(sol), "telescope", "bridge");
  assert.equal(landing(b, "role:telescope"), "role:bridge");
  b = send(b, "role:telescope", mars);
  assert.equal(title(b, "bridge"), "Mars, landing");
  b = redirect(redirect(b, "bridge", "telescope"), "telescope", "bridge");
  assert.ok(["role:bridge", "role:telescope"].includes(landing(b, "role:telescope")));
  assert.deepEqual(redirect(b, "telescope", null).redirects.telescope, undefined);
});

test("signal: a screen's own dial wins over its role's; 0 removes it", () => {
  let b = setSignal(setSignal(emptyBoard(sol), "role:bridge", 0.5), "screen:k3f9", 0.1);
  assert.equal(signalOf(b, "bridge"), 0.5);
  assert.equal(signalOf(b, "bridge", "k3f9"), 0.1);
  b = setSignal(b, "screen:k3f9", 0);
  assert.equal(signalOf(b, "bridge", "k3f9"), 0.5);
  assert.equal(setSignal(b, "role:bridge", 7).signal["role:bridge"], 1);
});

test("an older share upgrades: off is a blank hold, a seat's own shown is its role's line", () => {
  const b = upgradeBoard({ off: true }, [{ id: "table" }, { id: "bridge", shown: tarn }]);
  assert.equal(title(b, "table"), "held:blank");
  assert.equal(b.lines["role:bridge"]!.source.title, "Tarn");
  const c = upgradeBoard(sol, [{ id: "bridge", shown: { off: true } }]);
  assert.equal(title(c, "bridge"), "held:blank");
  assert.equal(title(c, "table"), "The Solar System");
});

test("the board's own history: undo and redo step through tonight's changes; a new change drops redo", () => {
  const h = new BoardHistory(emptyBoard(sol));
  h.do(send(h.board, "everyone", tarn));
  h.do(hold(h.board, "role:bridge", "plain"));
  assert.equal(title(h.board, "bridge"), "held:plain");
  h.undo();
  assert.equal(title(h.board, "bridge"), "Tarn");
  h.undo();
  assert.equal(title(h.board, "bridge"), "The Solar System");
  assert.equal(h.canUndo, false);
  h.redo();
  assert.equal(title(h.board, "bridge"), "Tarn");
  h.do(send(h.board, "role:bridge", mars));
  assert.equal(h.canRedo, false);
});

test("boards are plain data: no operation changes the board it was given", () => {
  const b = send(emptyBoard(sol), "role:bridge", tarn);
  const before = JSON.stringify(b);
  for (const f of [(x: Board) => send(x, "everyone", mars), (x: Board) => hold(x, "role:bridge", "joke"), lift, (x: Board) => back(x, "role:bridge"), (x: Board) => holdAll(x, "blank"), (x: Board) => screenHello(x, "a", { name: "A", role: "bridge" })]) f(b);
  assert.equal(JSON.stringify(b), before);
  assert.doesNotThrow(() => structuredClone(b));
});

test("on the wire: a held role gets off with one card for all its screens; others get their place; screens their own", async () => {
  const { boardWire } = await import("../src/board.ts");
  let b = screenHello(emptyBoard(sol), "k3f9", { name: "Mira", role: "bridge" });
  b = screenHello(b, "w1", { name: "Wall", role: "telescope" });
  b = send(b, "screen:w1", mars);
  b = hold(b, "role:bridge", "joke");
  let n = 0;
  const w = boardWire(b, ["table", "bridge", "telescope"], () => `joke ${++n}`);
  assert.deepEqual(w.shown, sol);
  // A joke says it is one (PC5): it stands alone, so no waiting line is added under it.
  assert.deepEqual(w.roles.bridge, { off: true, card: "joke 1", kind: "joke" });
  assert.deepEqual(w.screens.k3f9, { off: true, card: "joke 1", kind: "joke" }, "the same words on every screen of the role");
  assert.deepEqual(w.roles.telescope, sol);
  assert.deepEqual(w.screens.w1, mars);
  assert.deepEqual(boardWire(holdAll(b, "blank"), ["table"]).roles.table, { off: true });
});

test("the dial (PV1): Adjust by default; a role moves its screens, one screen may differ; a stop other than Adjust goes on the wire", async () => {
  const { setFreedom, freedomOf, boardWire } = await import("../src/board.ts");
  let b = screenHello(screenHello(emptyBoard(sol), "w", { name: "Wall", role: "bridge" }), "m", { name: "Mira", role: "bridge" });
  assert.equal(freedomOf(b, "bridge", "w"), "adjust");
  b = setFreedom(b, "screen:m", "look");
  b = setFreedom(b, "role:bridge", "watch");
  assert.equal(freedomOf(b, "bridge", "m"), "watch");
  assert.equal(b.freedom?.["screen:m"], undefined, "the role's stop clears its screens' own");
  b = setFreedom(b, "screen:w", "roam");
  assert.deepEqual([freedomOf(b, "bridge", "w"), freedomOf(b, "bridge", "m")], ["roam", "watch"]);
  // A screen set back to its role's stop keeps none of its own.
  assert.equal(setFreedom(b, "screen:w", "watch").freedom?.["screen:w"], undefined);
  const wire = boardWire(b, ["bridge"]);
  assert.equal((wire.screens.m as { freedom?: string }).freedom, "watch");
  assert.equal((wire.screens.w as { freedom?: string }).freedom, "roam");
  assert.equal((wire.shown as { freedom?: string }).freedom, undefined, "Adjust is left unsaid");
  // Everyone moves every role and screen.
  const e = setFreedom(b, "everyone", "look");
  assert.deepEqual([freedomOf(e, "bridge", "w"), freedomOf(e, "bridge", "m"), freedomOf(e, "")], ["look", "look", "look"]);
  assert.deepEqual(setFreedom(e, "everyone", "adjust").freedom, {});
});

test("driving: the destination goes to Watch and follows the GM without new undo steps; turning it off Watch lets go", async () => {
  const { setFreedom, drive, driveTo, freedomOf } = await import("../src/board.ts");
  let b = screenHello(emptyBoard(sol), "w", { name: "Wall", role: "bridge" });
  b = drive(b, "screen:w");
  assert.equal(b.driving, "screen:w");
  assert.equal(freedomOf(b, "bridge", "w"), "watch");
  b = driveTo(b, tarn);
  assert.equal(title(b, "bridge", "w"), "Tarn");
  assert.equal(title(b, "bridge"), "The Solar System");
  b = driveTo(b, mars);
  assert.equal(title(b, "bridge", "w"), "Mars, landing");
  b = setFreedom(b, "screen:w", "look");
  assert.equal(b.driving, undefined);
  assert.equal(title(b, "bridge", "w"), "Mars, landing", "let go: it stays where it was left");
  let e = drive(send(send(emptyBoard(sol), "role:bridge", tarn), "everyone", mars), "everyone");
  e = driveTo(e, sol);
  assert.equal(title(e, "bridge"), "The Solar System", "driving Everyone moves its top layer");
  assert.equal(drive(e, null).driving, undefined);
});

test("a photograph (PV2) goes only to screens whose role sees as the audience it was taken through; the rest are told", async () => {
  const { boardWire } = await import("../src/board.ts");
  const photo = { picture: "data:image/jpeg;base64,AAAA", audience: "everyone", taken: "21:43", what: "Cutaway" };
  const cut: Shown = { scope: "u:k/sys:sol", title: "Mars, Cutaway", instrument: "sse.workspace.gm.cutaway", photo };
  let b = screenHello(screenHello(emptyBoard(sol), "w", { name: "Wall", role: "bridge" }), "f", { name: "Fog", role: "scouts" });
  b = send(b, "everyone", cut);
  const aud: Record<string, string> = { "": "everyone", bridge: "everyone", scouts: "scouts", gmish: "gm" };
  const w = boardWire(b, ["bridge", "scouts", "gmish"], undefined, undefined, (r) => aud[r] ?? "nobody");
  assert.deepEqual((w.shown as { photo?: unknown }).photo, photo);
  assert.deepEqual((w.screens.w as { photo?: unknown }).photo, photo, "a role that sees as the table gets it");
  assert.equal((w.screens.f as { photo?: unknown }).photo, undefined, "a role that knows other things does not");
  assert.equal((w.screens.f as { photo_withheld?: string }).photo_withheld, "Cutaway");
  assert.equal((w.roles.scouts as { photo?: unknown }).photo, undefined);
  assert.deepEqual((w.roles.gmish as { photo?: unknown }).photo, photo, "a Full control role sees everything anyway");
  // Without an audience said, only the table's own audience may have it.
  assert.equal((boardWire(b, ["bridge"]).roles.bridge as { photo?: unknown }).photo !== undefined, true);
});

test("the GM's own view (PV2) goes to no player until the GM lets it go, then to every screen", async () => {
  const { boardWire } = await import("../src/board.ts");
  const own = { picture: "data:image/jpeg;base64,AAAA", audience: "gm", taken: "21:43", what: "Sky from here" };
  const sky = (photo: typeof own & { gm_view?: boolean }): Shown => ({ scope: "u:k/sys:sol", title: "Mars, Sky from here", instrument: "sse.workspace.gm.window", photo });
  const aud: Record<string, string> = { "": "everyone", bridge: "everyone", scouts: "scouts" };
  const held = boardWire(send(emptyBoard(sol), "everyone", sky(own)), ["bridge", "scouts"], undefined, undefined, (r) => aud[r] ?? "nobody");
  for (const r of ["bridge", "scouts"]) assert.equal((held.roles[r] as { photo?: unknown }).photo, undefined, `${r} does not get the GM's own view`);
  assert.equal((held.roles.bridge as { photo_withheld?: string }).photo_withheld, "Sky from here");
  const let_ = boardWire(send(emptyBoard(sol), "everyone", sky({ ...own, gm_view: true })), ["bridge", "scouts"], undefined, undefined, (r) => aud[r] ?? "nobody");
  for (const r of ["bridge", "scouts"]) assert.equal((let_.roles[r] as { photo?: { gm_view?: boolean } }).photo?.gm_view, true, `${r} gets it once let go`);
});

test("a clean output (PB8) is a screen like any other, marked Output; its link has no controls", async () => {
  const { outputLink } = await import("../src/seats.ts");
  const b = screenHello(emptyBoard({ scope: "k" }), "scr-out1", { name: "Output", role: "stream", output: true });
  assert.deepEqual(b.screens["scr-out1"], { name: "Output", role: "stream", output: true });
  assert.deepEqual(screenHello(b, "scr-x", { name: "Wall", role: "table" }).screens["scr-x"], { name: "Wall", role: "table" });
  const join = "https://v4.example/players.html?join=abc&seat=stream";
  assert.equal(outputLink(join), "https://v4.example/players.html?join=abc&seat=stream&clean=1&name=Output");
  assert.equal(outputLink(join, true), "https://v4.example/players.html?join=abc&seat=stream&clean=1&name=Output&ground=none");
});
