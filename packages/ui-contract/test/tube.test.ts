// The campaign's old screens (tube.ts): the pairs hold up, any one colour reads, and a kept choice reads back whole.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPalette, contrastOf, SHIPPED_PALETTES } from "../src/atlas/kit.ts";
import { DEFAULT_OLD_SCREENS, glassAt, oldScreensArgs, readOldScreens, TUBE_KINDS, TUBE_PAIRS, tubeInks, tubePalette, type OldScreens } from "../src/tube.ts";
import { SCREEN_COMMANDS, driveCommand } from "../src/screen-commands.ts";

const D = DEFAULT_OLD_SCREENS;
const worn = (s: Partial<OldScreens>) => tubeInks({ ...D, ...s });

test("every pair reads on its own tube, both inks, in every kind of screen", () => {
  assert.equal(new Set(TUBE_PAIRS.map((p) => p.id)).size, TUBE_PAIRS.length);
  for (const p of TUBE_PAIRS)
    for (const kind of TUBE_KINDS) {
      const t = worn({ kind, ink: p.ink, second: p.second });
      assert.equal(t.ink, p.ink, `${p.id}: the ink is used as it is`);
      assert.equal(t.target, p.second, `${p.id}: the second ink is used as it is`);
      for (const c of [t.ink, t.target, t.alert]) assert.ok(contrastOf(c, t.ground)! >= 4.5, `${p.id} ${kind}: ${c} on ${t.ground}`);
      assert.deepEqual(checkPalette(tubePalette({ ...D, kind, ink: p.ink, second: p.second })), [], p.id);
    }
});

test("one colour alone may be any colour: a dark one is lifted until it reads, and a warning is the same ink, brighter", () => {
  for (const ink of ["#0000FF", "#101010", "#200000", "#FFFFFF", "#7A00FF", "#00FF00"]) {
    const t = worn({ ink, second: null });
    assert.ok(contrastOf(t.ink, t.ground)! >= 6, `${ink} reads`);
    assert.equal(t.alert, t.target);
    assert.ok(contrastOf(t.alert, t.ground)! >= contrastOf(t.ink, t.ground)!, `${ink}: the warning is no dimmer`);
    assert.deepEqual(checkPalette(tubePalette({ ...D, ink, second: null })), [], ink);
  }
});

test("an alert is called red only where its ink is red", () => {
  assert.equal(worn({}).alertWords, "Red alert");
  assert.equal(worn({ ink: "#FFB547", second: "#7FD4FF" }).alertWords, "Alert");
  assert.equal(worn({ ink: "#8FE3FF", second: "#FF8A3D" }).alertWords, "Alert", "orange is not red");
  const c = worn({ kind: "colour-vector", ink: "#FFB547", second: "#7FD4FF" });
  assert.equal(c.alertWords, "Red alert", "a colour vector screen can always draw red");
  assert.equal(c.target, "#7FD4FF");
});

test("a kept choice reads back; what is missing or wrong is the usual one", () => {
  assert.deepEqual(readOldScreens(undefined), D);
  assert.deepEqual(readOldScreens({ kind: "plasma", ink: "green", level: 9 }), D);
  const s: OldScreens = { kind: "vector", ink: "#B79CFF", second: null, level: 0 };
  assert.deepEqual(readOldScreens(JSON.parse(JSON.stringify(s))), s);
  assert.equal(glassAt(D.level), 0.4, "the usual level gives the glass there always was");
});

test("the command sets each part and leaves the rest; its arguments say a change back whole", async () => {
  assert.ok(SCREEN_COMMANDS.some((c) => c.id === "old_screens"));
  const got: Partial<OldScreens>[] = [];
  const seat = { oldScreens: (c: Partial<OldScreens>) => void got.push(c) } as never;
  const ask = async (args: Record<string, string | number>) => {
    assert.deepEqual(await driveCommand(seat, "old_screens", args), { status: "done" });
    return got.at(-1);
  };
  assert.deepEqual(await ask({ pair: "amber-ice" }), { ink: "#FFB547", second: "#7FD4FF" });
  assert.deepEqual(await ask({ kind: "vector" }), { kind: "vector" });
  assert.deepEqual(await ask({ ink: "#123abc", second: "none" }), { ink: "#123ABC", second: null });
  const change: Partial<OldScreens> = { kind: "colour-vector", ink: "#3DF5F0", second: null, level: 0.2 };
  assert.deepEqual(await ask(oldScreensArgs(change)), change);
});

test("the kits' own palettes draw a pair's inks as the pair does", () => {
  for (const p of SHIPPED_PALETTES) {
    const pair = TUBE_PAIRS.find((x) => x.ink === p.tokens.ink);
    if (pair && p.tokens.alert) assert.equal(p.tokens.alert, pair.second, p.id);
  }
});
