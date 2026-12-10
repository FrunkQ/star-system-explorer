// PV1 and PV2 (what players see design 4.1 to 4.3): a send carries the whole record, the instrument's live part goes in
// the sent box of the role's layout, a photograph or the nearest live part stands in for the rest, and the dial decides
// which declared controls are drawn.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkReach, livePart, nearestPart, sentBox, sentPart, withReach, withSentPart, reachWords, type PlayersReach } from "../src/players-reach.ts";
import { addedAt, controlsAt, reaches } from "../src/freedom.ts";
import { sendOf, type Shown } from "../src/seat.ts";
import type { ScreenDoc } from "../src/screen.ts";
import type { PartControl } from "../src/part-controls.ts";

const CHART: PlayersReach = { seat: "live", part: "sse.view.chart", by_style: { "3d": "sse.view.system-3d" } };
const reachOf = (i: string): PlayersReach | undefined => (i === "sse.workspace.gm" ? CHART : i === "sse.workspace.gm.body" ? { seat: "live", screen: "players.orbit.screen.json" } : i === "sse.workspace.gm.cutaway" ? { seat: "still" } : undefined);

test("a send is the bookmark's whole record: instrument, view, camera and selection travel, the name and stamp stay home", () => {
  const b = { schema: "sse.bookmark/2", id: "b1", name: "Mars", stamp: "data:image/png;base64,AA", scope: "u:k/sys:sol", at_yr: 2026, instrument: "sse.workspace.gm", view: { style: "3d" }, selected: "u:k/sys:sol/body:4", pose: { about: "x" } } as never;
  const s = sendOf(b, { title: "Mars" });
  assert.deepEqual(Object.keys(s).sort(), ["at_yr", "instrument", "pose", "scope", "selected", "title", "view"]);
  assert.equal((s as { stamp?: string }).stamp, undefined);
});

test("the wire names the live part for the view style, or the instrument's own players' screen; stills and tools add nothing", () => {
  const sys: Shown = { scope: "u:k/sys:sol", instrument: "sse.workspace.gm", view: { style: "chart" } as never };
  assert.equal((withReach(sys, reachOf) as { part?: string }).part, "sse.view.chart");
  assert.equal((withReach({ ...sys, view: { style: "3d" } as never }, reachOf) as { part?: string }).part, "sse.view.system-3d");
  assert.equal((withReach({ scope: "u:k/sys:sol", instrument: "sse.workspace.gm.body" }, reachOf) as { screen?: string }).screen, "players.orbit.screen.json");
  assert.equal((withReach({ scope: "u:k/sys:sol", instrument: "sse.workspace.gm.body", screen: "players.land.screen.json" }, reachOf) as { screen?: string }).screen, "players.land.screen.json", "a send that names its screen keeps it");
  const cut = withReach({ scope: "u:k/sys:sol", instrument: "sse.workspace.gm.cutaway", scale: "world" }, reachOf);
  assert.equal((cut as { part?: string }).part, undefined);
  assert.equal(sentPart(cut), "sse.view.body", "a still without a photograph: the nearest live part at its scale");
  assert.equal(sentPart({ ...cut, photo: { picture: "data:image/jpeg;base64,AA", audience: "everyone", taken: "21:43", what: "Cutaway" } } as Shown), "sse.view.still");
  assert.equal(sentPart({ scope: "u:k/sys:sol", title: "older" }), null, "a send with no instrument leaves the layout alone");
  assert.equal(nearestPart({ scale: "galaxy" }), "sse.view.chart");
});

test("the sent box takes the part; the layout round it stays, and only controls the new part declares are kept", () => {
  const doc = { schema: "sse.screen/1", id: "x", label: "x", audience: "players", layout: "grid", theme: "t", symbology: "s", vocab: "plain", items: [{ view: "sse.view.picture", area: "a" }, { view: "sse.view.chart", area: "b", controls: { select: false } }, { view: "sse.view.card", area: "c" }] } as ScreenDoc;
  const fills = (v: string) => ["sse.view.chart", "sse.view.system-3d", "sse.view.picture"].includes(v);
  assert.equal(sentBox(doc, fills), 1, "never a picture box");
  const next = withSentPart(doc, "sse.view.system-3d", fills, (v) => (v === "sse.view.system-3d" ? ["turn"] : []));
  assert.deepEqual(next.items[1], { view: "sse.view.system-3d", area: "b", controls: {} });
  assert.deepEqual(next.items[2], doc.items[2]);
  assert.equal(withSentPart(doc, "sse.view.chart", fills, () => []), doc, "already drawing it");
  const marked = { ...doc, items: doc.items.map((i, k) => (k === 2 ? { ...i, sent: true } : i)) };
  assert.equal(sentBox(marked, fills), 2, "a box marked sent wins");
});

test("the dial: a control is drawn when its rung is at or under the stop and the layout left it on", () => {
  const controls: PartControl[] = [
    { id: "select", words: "Pick", kind: "button", default: true, rung: "look" },
    { id: "sort", words: "Sort", kind: "button", default: true },
    { id: "leave", words: "Step out", kind: "link", default: true, rung: "roam" },
  ];
  const on = { select: true, sort: true, leave: true };
  assert.deepEqual(controlsAt(controls, on, "watch"), { select: false, sort: false, leave: false });
  assert.deepEqual(controlsAt(controls, on, "look"), { select: true, sort: false, leave: false });
  assert.deepEqual(controlsAt(controls, on, "adjust"), { select: true, sort: true, leave: false });
  assert.deepEqual(controlsAt(controls, on, "roam"), { select: true, sort: true, leave: true });
  assert.deepEqual(controlsAt(controls, { ...on, sort: false }, "roam").sort, false, "off in the layout stays off at every stop");
  assert.ok(reaches("adjust", "roam") && !reaches("roam", "adjust"));
  assert.deepEqual(addedAt(controls, "adjust"), ["Sort"]);
});

test("a screen's players field is checked; the Live card says how a view goes", () => {
  assert.deepEqual(checkReach({ seat: "live" }), ["a live screen names the players' part or screen that draws it"]);
  assert.deepEqual(checkReach({ seat: "gm" }), ["a GM tool says why it is not sent (players.why)"]);
  assert.deepEqual(checkReach({ seat: "nope" }), ['players.seat must be live, still or gm, not "nope"']);
  assert.deepEqual(checkReach({ seat: "live", by_style: { sideways: "x" } }), ["players.by_style.sideways is not a view style and a part"]);
  assert.equal(livePart({ seat: "still" }, "chart"), null);
  assert.match(reachWords({ seat: "still" }, { what: "Cutaway", seenAs: "The table" }), /once one is taken/);
  assert.match(reachWords({ seat: "still", sees_as: true }, { what: "Cutaway", photo: { taken: "21:43", audience: "everyone" }, seenAs: "The table" }), /taken at 21:43, seen as The table/);
  // An instrument that does not draw through See as: its photograph is the GM's own view, held, and the words say so.
  assert.match(reachWords({ seat: "still" }, { what: "Cutaway", photo: { taken: "21:43", audience: "everyone" }, seenAs: "The table" }), /your own view.*no player gets it.*does not draw through See as yet/);
  assert.match(reachWords({ seat: "still" }, { what: "Cutaway", photo: { taken: "21:43", audience: "gm", gm_view: true }, seenAs: "x" }), /because you let it/);
  assert.deepEqual(checkReach({ seat: "still", sees_as: "yes" }), ["players.sees_as must be true or false"]);
  assert.match(reachWords({ seat: "gm", why: "A tool." }, { what: "Packs", seenAs: "x" }), /is not sent: A tool\./);
});
