// The three desks as data (TM1): the records, shows(), the shell's parts, the rail's desks and the per-desk memory keys.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DESKS, SHIPPED_DESKS, SHELL_PARTS, checkDesk, checkDesks, deskDoc, deskKeeps, deskMemoryKey, deskWords, isDesk, partShows, shellPart, shows } from "../src/desk.ts";
import { DESK_WORDS } from "../src/actions.ts";
import { eyesShow } from "../src/known.ts";
import { checkScreen, railOf, type ScreenDoc } from "../src/screen.ts";
import { controlLines } from "../src/part-controls.ts";

test("the three shipped desks are valid records, in the switch's order, with the design's three answers", () => {
  assert.deepEqual(SHIPPED_DESKS.map((d) => d.id), [...DESKS]);
  for (const d of SHIPPED_DESKS) assert.deepEqual(checkDesk(d), [], d.id);
  assert.deepEqual(SHIPPED_DESKS.map((d) => [d.label, d.writes, d.time]), [
    ["Explore", "try", "look"],
    ["Edit", "campaign", "set"],
    ["Play", "play", "clock"],
  ]);
  // The keys are distinct, and the menu's desk words come from the same records.
  assert.equal(new Set(SHIPPED_DESKS.map((d) => d.key)).size, 3);
  assert.deepEqual(DESK_WORDS, { explore: "Explore", build: "Edit", run: "Play" });
});

test("only Edit keeps changes today, and each desk opens with its lens (Explore: the device's)", () => {
  assert.deepEqual(DESKS.filter(deskKeeps), ["build"]);
  assert.equal(deskDoc("explore").lens, undefined);
  assert.equal(deskDoc("build").lens, "building");
  assert.equal(deskDoc("run").lens, "running");
});

test("a desk record is checked word by word", () => {
  assert.deepEqual(checkDesk(null), ["a desk must be an object"]);
  const bad = checkDesk({ schema: "sse.desk/2", id: "play", label: "", key: "rr", hint: "x", line: "y", writes: "keep", time: "now", lens: "" });
  assert.equal(bad.length, 7);
  assert.match(bad.join("; "), /unknown desk play/);
  assert.ok(isDesk("run") && !isDesk("Run") && !isDesk(undefined));
});

test("shows(): left out means every desk; a list means those desks only", () => {
  for (const d of DESKS) assert.ok(shows({}, d) && shows(undefined, d));
  assert.deepEqual(DESKS.filter((d) => shows({ desks: ["build", "run"] }, d)), ["build", "run"]);
  assert.equal(deskWords({}), "");
  assert.equal(deskWords({ desks: ["build", "run"] }), "Edit and Play");
  assert.equal(deskWords({ desks: ["run"] }), "Play");
  assert.deepEqual(checkDesks(undefined, "x"), []);
  assert.equal(checkDesks([], "x").length, 1);
  assert.deepEqual(checkDesks(["run", "play", "run"], "x"), ["x: unknown desk play", "x: a desk is listed twice"]);
});

test("the shell's parts say which desks each is on now", () => {
  const ids = SHELL_PARTS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of SHELL_PARTS) {
    assert.ok(p.words.length, p.id);
    assert.deepEqual(checkDesks(p.desks, p.id), []);
    for (const c of p.controls ?? []) assert.deepEqual(checkDesks(c.desks, `${p.id}.${c.id}`), []);
  }
  // The eyes are Build's and Run's (the SV ruling); the depth dial is off Play (TM2b); the rail is each level's list on every
  // desk (UF1b).
  assert.deepEqual(SHELL_PARTS.filter((p) => p.desks).map((p) => [p.id, p.desks]), [
    ["stepper", ["run"]],
    ["big-screen", ["run"]],
    ["depth", ["explore", "build"]],
    ["eyes", ["build", "run"]],
    ["ruler", ["explore", "build"]],
    ["clock", ["run"]],
    ["light", ["explore", "build"]],
    ["fill-screen", ["run"]],
    ["card-sheet", ["run"]],
  ]);
  // The stage's edit tools are Build's; Select and Keyboard shortcuts are off Play; the ruler is on every desk until TM3.
  assert.deepEqual(DESKS.filter((d) => partShows("tools", d, "cut")), ["build"]);
  assert.deepEqual(DESKS.filter((d) => partShows("tools", d, "select")), ["explore", "build"]);
  assert.deepEqual(DESKS.filter((d) => partShows("tools", d, "keys")), ["explore", "build"]);
  // On Run the clock takes the ruler's place, and Light goes with the ruler (TM3a, design 7.3); Sound stays.
  assert.deepEqual(DESKS.map((d) => [partShows("ruler", d), partShows("clock", d)]), [[true, false], [true, false], [false, true]]);
  assert.ok(DESKS.every((d) => partShows("sound", d)));
  // On Run the status line says whether the campaign is kept, without the seat or the engine's numbers.
  assert.deepEqual(["seat", "kept", "engine"].map((c) => partShows("status-line", "run", c)), [false, true, false]);
  assert.ok(["seat", "kept", "engine"].every((c) => partShows("status-line", "explore", c) && partShows("status-line", "build", c)));
  assert.throws(() => shellPart("teleporter"), /no shell part teleporter/);
  assert.throws(() => partShows("tools", "run", "measure"), /no control measure/);
  // The eyes read their desks from the part, as they did by name.
  assert.deepEqual(DESKS.map((d) => eyesShow(d, true)), [false, true, true]);
  assert.equal(eyesShow(undefined, true), false);
  assert.equal(eyesShow("build", false), false);
});

test("a part's control line names its desks when it is not on all three", () => {
  assert.equal(controlLines(shellPart("tools").controls!.filter((c) => c.id === "select" || c.id === "copy")), "- select (button, on by default, on Explore and Edit only): Select\n- copy (button, on by default, on Edit only): Copy");
});

const screens: Record<string, Pick<ScreenDoc, "rail">> = {
  sky: { rail: [{ scale: "world", group: "look", label: "Sky from here", order: 1 }] },
  life: { rail: [{ scale: "world", group: "understand", label: "Life", order: 1, desks: ["explore", "build"] }] },
};

test("a rail entry with desks is listed on those desks only; without a desk the rail lists everything", () => {
  const lines = (desk?: "explore" | "build" | "run") => railOf(screens, "world", () => true, desk).flatMap((g) => g.lines.map((l) => l.screen));
  assert.deepEqual(lines(), ["sky", "life"]);
  assert.deepEqual(lines("build"), ["sky", "life"]);
  assert.deepEqual(lines("run"), ["sky"]);
});

test("a screen's rail entry with a bad desks field is refused", () => {
  const doc = { schema: "sse.screen/1", id: "s", label: "S", audience: "gm", layout: "grid", theme: "t", symbology: "s", vocab: "plain", items: [], rail: [{ scale: "world", group: "look", label: "S", order: 1, desks: ["play"] }] } as unknown as ScreenDoc;
  const r = checkScreen(doc, []);
  assert.ok(!r.ok && r.errors.includes("rail world: unknown desk play"), JSON.stringify(r));
});

test("each desk remembers its view and ruler span per level, and its depth per desk", () => {
  assert.equal(deskMemoryKey("run", "view", "system"), "desk.run.system.view");
  assert.equal(deskMemoryKey("build", "ruler-span", "galaxy"), "desk.build.galaxy.ruler-span");
  assert.equal(deskMemoryKey("run", "depth"), "desk.run.depth");
  assert.throws(() => deskMemoryKey("run", "view"), /per level/);
  assert.throws(() => deskMemoryKey("run", "depth", "world"), /per desk/);
  // The keys never collide with the device's existing desk keys ("desk", "desk-lens").
  assert.ok(!["desk", "desk-lens"].includes(deskMemoryKey("explore", "depth")));
});

test("remembered per desk (TM6): a desk's own value first, else the latest anywhere; kept under both keys", async () => {
  const { deskLevelOf, recallForDesk, keepForDesk } = await import("../src/desk.ts");
  assert.equal(deskLevelOf("system"), "system");
  assert.equal(deskLevelOf("workshop"), null);
  const store = new Map<string, string>([["view", "latest"], ["desk.run.system.view", "run-system"], ["depth", "science"], ["view-by-level", "1"]]);
  const load = (k: string) => store.get(k) ?? null;
  assert.deepEqual(recallForDesk(load, "run", "view", "system"), { value: "run-system", own: true });
  assert.deepEqual(recallForDesk(load, "run", "view", "world"), { value: "latest", own: false });
  assert.deepEqual(recallForDesk(load, "build", "view", "system"), { value: "latest", own: false });
  assert.deepEqual(recallForDesk(load, "run", "view", null), { value: "latest", own: false }, "the Workshop has no level: the plain key");
  assert.deepEqual(recallForDesk(load, "explore", "depth"), { value: "science", own: false });
  assert.deepEqual(keepForDesk("run", "view", "world"), ["desk.run.world.view", "desk.run.view", "view"]);
  assert.deepEqual(keepForDesk("run", "view", null), ["view"]);
  assert.deepEqual(keepForDesk("build", "depth"), ["desk.build.depth", "depth"]);
});

test("one view follows through every level unless each level keeps its own", async () => {
  const { recallForDesk, keepForDesk, viewByLevel, VIEW_BY_LEVEL } = await import("../src/desk.ts");
  const store = new Map<string, string>();
  const load = (k: string) => store.get(k) ?? null;
  const pick = (level: "web" | "system", v: string) => keepForDesk("explore", "view", level, viewByLevel(load)).forEach((k) => store.set(k, v));
  const at = (level: "web" | "system" | "world", desk: "explore" | "run" = "explore") => recallForDesk(load, desk, "view", level).value;
  assert.equal(viewByLevel(load), false, "off until asked for");
  pick("web", "true");
  assert.deepEqual([at("web"), at("system"), at("world")], ["true", "true", "true"]);
  pick("system", "chart");
  assert.equal(at("web"), "chart", "the latest pick, everywhere");
  store.set(VIEW_BY_LEVEL, "1");
  pick("web", "true");
  pick("system", "3d");
  assert.deepEqual([at("web"), at("system")], ["true", "3d"]);
  store.set(VIEW_BY_LEVEL, "");
  pick("system", "3d");
  assert.equal(at("web"), "3d", "off again: one view");
  store.set(VIEW_BY_LEVEL, "1");
  assert.equal(at("web"), "true", "each level's own is still there when it comes back");
  store.set(VIEW_BY_LEVEL, "");
  store.set("desk.run.view", "wireframe");
  assert.deepEqual([at("web", "run"), at("web")], ["wireframe", "3d"], "each desk has its own one view");
});

test("the ruler opens by desk and level (top-level 12.1), and keeps the GM's span", async () => {
  const { rulerOpens, keepRulerSpan } = await import("../src/desk.ts");
  assert.equal(rulerOpens("explore", "system", null), "week", "Explore at a system: human time");
  assert.equal(rulerOpens("explore", "world", null), "week");
  assert.equal(rulerOpens("explore", "galaxy", null), null, "Explore above the system: the whole history");
  assert.equal(rulerOpens("build", "system", null), null, "Build: the full ruler");
  assert.equal(rulerOpens("explore", null, null), null, "the Workshop: the whole history");
  assert.equal(rulerOpens("build", "system", keepRulerSpan(1000)), 1000, "a kept span comes back");
  assert.equal(rulerOpens("explore", "system", keepRulerSpan(null)), null, "a kept whole history comes back");
  assert.equal(rulerOpens("explore", "system", "nonsense"), "week", "an odd kept value falls back to the default");
  assert.equal(keepRulerSpan(Infinity), "whole");
});

test("a start-sheet verb lands on a desk that has what it opens (TM9c): the desk in front first, else Explore, Edit, Play", async () => {
  const { deskFor } = await import("../src/desk.ts");
  const { screenOnDesk } = await import("../src/screen.ts");
  const life = { rail: [{ scale: "world", group: "understand", label: "Life", order: 1, desks: ["explore", "build"] }] } as Pick<ScreenDoc, "rail">;
  const sky = { rail: [{ scale: "world", group: "look", label: "Sky", order: 1 }] } as Pick<ScreenDoc, "rail">;
  assert.deepEqual(DESKS.map((d) => screenOnDesk(life, d)), [true, true, false]);
  assert.ok(DESKS.every((d) => screenOnDesk(sky, d) && screenOnDesk({}, d)), "no desks: every desk; no rail entry: every desk");
  assert.equal(deskFor("run", (d) => screenOnDesk(life, d)), "explore", "Life from Play lands on Explore");
  assert.equal(deskFor("build", (d) => screenOnDesk(life, d)), "build", "the desk in front keeps it when it has it");
  assert.equal(deskFor("run", (d) => screenOnDesk(sky, d)), "run");
  assert.equal(deskFor("explore", (d) => d === "run"), "run", "only Run has it: Run");
  assert.equal(deskFor("build", () => false), "build", "nowhere: stay");
  assert.equal(deskFor("run", (d) => partShows("light", d)), "explore", "Light is off Play");
});

test("See as on Play: three kinds only (design 3.1): Game master, The table, each role", async () => {
  const { SHIPPED_LENSES, playerLenses, tableLenses } = await import("../src/lens.ts");
  const plan = { audiences: [{ id: "everyone", label: "Everyone" }, { id: "crew", label: "The crew" }] } as never;
  const setup = { views: [{ id: "scan", label: "Scanner" }] } as never;
  const all = [...SHIPPED_LENSES, ...playerLenses(setup, plan)];
  assert.deepEqual(tableLenses(all).map((l) => [l.id, l.label]), [["running", "Game master"], ["players", "As the table sees it"], ["players.crew", "As The crew sees it"]]);
  assert.ok(all.some((l) => l.id === "view.scan") && !tableLenses(all).some((l) => l.id === "view.scan"), "a data view is not a role");
  assert.equal(all.find((l) => l.id === "running")!.label, "Running", "the shipped lens keeps its own name");
  assert.deepEqual(DESKS.map((d) => [partShows("see-as", d, "every-lens"), partShows("see-as", d, "make")]), [[true, true], [true, true], [false, false]]);
});

test("a screen that makes what it needs is on the rail where it is made, and elsewhere only once there is one", () => {
  const plans = { plans: { rail: [{ scale: "system" as const, group: "travel" as const, label: "Plans", order: 1, desks: ["explore" as const, "build" as const], needs: ["scenarios"], made_on: ["build" as const] }] } };
  const on = (desk: "explore" | "build" | "run", has: boolean) => railOf(plans, "system", () => has, desk).flatMap((g) => g.lines).length;
  assert.deepEqual([on("explore", false), on("build", false), on("run", false), on("explore", true), on("run", true)], [0, 1, 0, 1, 0]);
});
