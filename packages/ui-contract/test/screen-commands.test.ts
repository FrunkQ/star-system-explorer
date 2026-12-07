// DR3a: the screen's one command table and its door (drive API design 4.1, 4.2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { OBJECT_ACTIONS } from "../src/actions.ts";
import { SCREEN_COMMANDS, checkArgs, commandById, commandForKey, describeCommands, driveCommand, keyName, type ScreenSeat, type SeatState } from "../src/screen-commands.ts";
import { startSteps } from "../src/start.ts";

/** A seat that writes down every move it is asked for, with a state the test can set. */
function fakeSeat(over: Partial<SeatState> = {}) {
  const calls: string[] = [];
  const state: SeatState = {
    desk: "explore",
    selection: null,
    scale: "system",
    filled: false,
    canFill: false,
    clipArmed: false,
    action: () => ({ desk: "explore", sharing: false, canDescribe: false, canCut: false }),
    target: (a) => (a.startsWith("u:") ? { address: a, kind: "planet", label: "Tarn" } : null),
    ...over,
  };
  const log =
    (name: string) =>
    (...xs: unknown[]) => {
      calls.push(`${name}(${xs.map((x) => JSON.stringify(x)).join(",")})`);
      return name === "postcard" ? null : undefined;
    };
  const seat = new Proxy({} as ScreenSeat, { get: (_t, k) => (k === "state" ? () => state : log(String(k))) });
  return { seat, calls, state };
}

test("every command has a unique id, words and well-formed arguments", () => {
  const ids = SCREEN_COMMANDS.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of SCREEN_COMMANDS) {
    assert.ok(c.words.length > 10, c.id);
    assert.match(c.id, /^[a-z_]+(\.[a-z_]+)?$/, c.id);
    const names = c.args.map((a) => a.name);
    assert.equal(new Set(names).size, names.length, c.id);
    for (const a of c.args) assert.ok(a.words.length, `${c.id}.${a.name}`);
  }
});

test("no key runs two commands, and every key's arguments fit its command", () => {
  const seen = new Map<string, string>();
  for (const c of SCREEN_COMMANDS)
    for (const k of c.keys ?? []) {
      assert.ok(!seen.has(k.key), `${k.key} is claimed by ${seen.get(k.key)} and ${c.id}`);
      seen.set(k.key, c.id);
      assert.equal(checkArgs(c, k.args ?? {}), null, `${c.id} on ${k.key}`);
    }
});

test("the keys are the chart room's keys as they were before the table (no key changed)", () => {
  // The key map App.svelte held by hand until DR3a, with each key's command.
  const before: Record<string, [string, Record<string, unknown>?]> = {
    e: ["desk", { desk: "build" }],
    a: ["add"],
    r: ["desk", { desk: "run" }],
    p: ["physics"],
    v: ["desk", { desk: "explore" }],
    d: ["depth"],
    n: ["theme"],
    t: ["focus_ruler"],
    c: ["focus_chart"],
    "]": ["cycle", { by: 1 }],
    "[": ["cycle", { by: -1 }],
    l: ["lens"],
    b: ["bookmarks"],
    f: ["fill"],
    ".": ["frame"],
    "/": ["find"],
    "?": ["help", { page: "keys" }],
    Escape: ["back"],
    "Control+Z": ["undo"],
    "Control+Shift+Z": ["redo"],
    "Control+Y": ["redo"],
    "Control+O": ["campaign", { pick: true }],
  };
  for (const [key, [id, args]] of Object.entries(before)) {
    const hit = commandForKey(key);
    assert.ok(hit, key);
    assert.equal(hit.command.id, id, key);
    assert.deepEqual(hit.args, args ?? {}, key);
  }
  const caught = SCREEN_COMMANDS.flatMap((c) => (c.keys ?? []).filter((k) => !k.clipboard).map((k) => k.key));
  assert.deepEqual(caught.sort(), Object.keys(before).sort(), "no key is caught that was not caught before");
});

test("a key press names its key as the table writes it", () => {
  assert.equal(keyName({ key: "e" }), "e");
  assert.equal(keyName({ key: "?", shiftKey: true }), "?");
  assert.equal(keyName({ key: "z", ctrlKey: true }), "Control+Z");
  assert.equal(keyName({ key: "Z", metaKey: true, shiftKey: true }), "Control+Shift+Z");
  assert.equal(keyName({ key: "e", altKey: true }), null);
  // The browser's own clipboard keys are listed for Help and the menu, never caught as keys.
  assert.equal(commandForKey("Control+C"), undefined);
  assert.equal(commandForKey("Control+V"), undefined);
});

test("every key the object menu prints is a key of the table", () => {
  const all = SCREEN_COMMANDS.flatMap((c) => (c.keys ?? []).map((k) => k.key.toLowerCase()));
  for (const a of OBJECT_ACTIONS) if (a.key) assert.ok(all.includes(a.key.toLowerCase()), `${a.id}'s key ${a.key}`);
});

test("every object action is a command, object.<id>, with the object as its one argument", () => {
  for (const a of OBJECT_ACTIONS) {
    const c = commandById(`object.${a.id}`);
    assert.ok(c, a.id);
    assert.deepEqual(
      c.args.map((x) => x.name),
      ["address"],
    );
  }
});

test("the door refuses an unknown command, a missing or wrong argument, and a why-not, in words", async () => {
  const { seat, calls } = fakeSeat();
  assert.deepEqual(await driveCommand(seat, "fly_away"), { status: "refused", why: "There is no command called fly_away" });
  assert.equal((await driveCommand(seat, "desk")).status, "refused");
  const r = await driveCommand(seat, "desk", { desk: "kitchen" });
  assert.equal(r.status, "refused");
  assert.equal(r.status === "refused" && r.arg, "desk");
  assert.equal((await driveCommand(seat, "desk", { desk: "run", extra: 1 })).status, "refused");
  // Frame with nothing selected and none named; Add off the Edit desk; Fill off the Play desk.
  assert.deepEqual(await driveCommand(seat, "frame"), { status: "refused", why: "Select something to frame" });
  assert.equal((await driveCommand(seat, "add")).status, "refused");
  assert.equal((await driveCommand(seat, "fill")).status, "refused");
  assert.deepEqual(calls, [], "nothing ran");
});

test("the door runs a command in the same tick it is asked", () => {
  const { seat, calls } = fakeSeat();
  void driveCommand(seat, "desk", { desk: "run" });
  assert.deepEqual(calls, ['desk("run")']);
});

test("an object command selects the object first, then does the menu's action", async () => {
  const { seat, calls } = fakeSeat();
  assert.deepEqual(await driveCommand(seat, "object.frame", { address: "u:k/sys:1/body:3" }), { status: "done" });
  assert.deepEqual(await driveCommand(seat, "object.enter", { address: "u:k/sys:1/body:3" }), { status: "done" });
  assert.deepEqual(calls, ['select("u:k/sys:1/body:3")', 'camera("u:k/sys:1/body:3","frame")', 'select("u:k/sys:1/body:3")', 'world("u:k/sys:1/body:3")', 'screen("cutaway")']);
});

test("an object command keeps the menu's why-not", async () => {
  const { seat, calls } = fakeSeat();
  const r = await driveCommand(seat, "object.send", { address: "u:k/sys:1/body:3" });
  assert.deepEqual(r, { status: "refused", why: "Share with the players first (on the Play desk)" });
  assert.deepEqual(calls, []);
});

test("Escape steps back: the picture alone, then the selection, then up", async () => {
  const filled = fakeSeat({ filled: true, selection: "x" });
  await driveCommand(filled.seat, "back");
  assert.deepEqual(filled.calls, ["fill(false)"]);
  const sel = fakeSeat({ selection: "x" });
  await driveCommand(sel.seat, "back");
  assert.deepEqual(sel.calls, ["select(null)"]);
  const world = fakeSeat({ scale: "world" });
  await driveCommand(world.seat, "back");
  assert.deepEqual(world.calls, ["system()"]);
  const galaxy = fakeSeat({ scale: "galaxy" });
  await driveCommand(galaxy.seat, "back");
  assert.deepEqual(galaxy.calls, ["upAStep()"]);
});

test("a run that finds it cannot go on refuses with its words", async () => {
  const { seat } = fakeSeat();
  const s = new Proxy(seat, { get: (t, k) => (k === "postcard" ? () => "A postcard needs a date" : Reflect.get(t, k)) });
  assert.deepEqual(await driveCommand(s, "postcard", { id: "b1" }), { status: "refused", why: "A postcard needs a date" });
});

test("a start line is the commands its presses were", () => {
  const o = { onWorkshop: (s: string) => s === "builder", world: "u:k/sys:1/body:3" };
  assert.deepEqual(startSteps({ door: "sol", then: "ahead" }, o), [{ command: "sol", args: { then: "ahead" } }]);
  assert.deepEqual(startSteps({ door: "starter", starter: "sirius" }, o), [{ command: "starter", args: { id: "sirius" } }]);
  assert.deepEqual(startSteps({ screen: "builder" }, o), [
    { command: "workshop", args: {} },
    { command: "screen", args: { screen: "builder" } },
  ]);
  assert.deepEqual(startSteps({ screen: "voyages" }, o), [
    { command: "system", args: {} },
    { command: "screen", args: { screen: "voyages" } },
  ]);
  assert.deepEqual(startSteps({ world: "globe" }, o), [
    { command: "world", args: { address: "u:k/sys:1/body:3" } },
    { command: "screen", args: { screen: "globe" } },
  ]);
  assert.deepEqual(startSteps({ dialog: "ask", orac: "a moon" }, o), [{ command: "agents", args: { orac: "a moon" } }]);
  assert.deepEqual(startSteps({ control: "light" }, o), [{ command: "view_more", args: {} }]);
  assert.deepEqual(startSteps({ dialog: "find" }, o), [], "a line naming nothing built does nothing, as before");
  for (const a of [{ door: "sol" }, { door: "grow" }, { door: "bring" }, { desk: "run" as const }, { dialog: "share" }, { control: "sound" }, { link: "https://example.org" }]) {
    for (const st of startSteps(a, o)) {
      const c = commandById(st.command);
      assert.ok(c, st.command);
      assert.equal(checkArgs(c, st.args), null, st.command);
    }
  }
});

test("the table describes itself as data", () => {
  const d = describeCommands();
  assert.equal(d.length, SCREEN_COMMANDS.length);
  const desk = d.find((c) => c.id === "desk")!;
  assert.deepEqual(desk.keys, ["v", "e", "r"]);
  assert.equal(desk.args[0]!.kind, "explore | build | run");
});
