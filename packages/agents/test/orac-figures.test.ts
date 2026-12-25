// FG1 for Orac: "storms twice as often" through the one door. He finds the figure in plain words, the kernel checks the
// change as a load would, warns where it redraws, and Accept adopts it with one Undo; a change that moves a check of
// the physics opens as the draft instead.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../../ui-contract/src/session.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import { draftOf, setDraft } from "../../ui-contract/src/index.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";
import { plainWorkspace } from "../../ui-contract/test/workspace.ts";
import { figureEntries, figureLookup, settingTarget } from "../src/orac-figures.ts";
import { runOrac } from "../src/orac.ts";
import type { Ask } from "../src/loop.ts";

const root = new URL("../../../", import.meta.url);
const packs = ["base-physics", "base-reference", "base-weather"].map((p) => JSON.parse(readFileSync(new URL(`packs/${p}/pack.json`, root), "utf8")));
const universe = JSON.parse(readFileSync(new URL("packages/shell/src/documents/kestrel.scene.json", root), "utf8")).universe;
const STORMS = "weather_formations/tropical.per_year_earth";
const QUIET = "block:sse.heat.active_geology_lifetime/q_crit";
const fence = (o: unknown) => "```json\n" + JSON.stringify(o) + "\n```";

test("Orac turns the storms up: found in plain words, checked, warned about, adopted on Accept, taken back by Undo", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), universe, packs, k.scratch);
    const ws = plainWorkspace();
    const value = async (id: string) => {
      const r = await s.figures({ ids: [id] });
      return r.ok ? r.result.rows[0]!.value : NaN;
    };
    const told: string[] = [];
    const replies = [
      fence({ find: "how often tropical storms happen" }),
      fence({ note: "Twice as many.", make: [{ kind: "setting", title: "Twice the tropical storms", doc: { changes: [{ figure: STORMS, times: 2 }] } }] }),
    ];
    const ask: Ask = async (turns) => (told.push(turns.at(-1)!.content), { ok: true, text: replies.shift()!, tokens_in: 1, tokens_out: 1 });
    const r = await runOrac({ request: "Storms twice as often", targets: [settingTarget(s, ws)], catalogue: figureEntries(s), live: figureLookup(s), ask });
    assert.equal(r.ok, true, r.message);
    assert.match(told[1]!, /figure:weather_formations\/tropical\.per_year_earth = 80 per year: How often tropical storms form/);

    const { target, value: v } = r.passed[0]!.value!;
    assert.match(target.summary(v), /80 to 160 per year/);
    assert.match(target.warns!(v)[0]!, /^Redraws: Storms already drawn/);
    assert.equal(await value(STORMS), 80, "nothing changes before Accept");

    // A draft the GM has open is left alone.
    setDraft(ws, [{ set: "weather_formations/tropical.life_days", value: 9 }] as never, "mine");
    assert.equal(await target.accept(JSON.parse(JSON.stringify(v))), null);
    assert.equal(await value(STORMS), 160);
    assert.equal(ws.changes!.adopted.length, 1);
    assert.equal(ws.changes!.adopted[0]!.said, "Twice the tropical storms");
    assert.equal(draftOf(ws).items.length, 1);

    const undo = target.undo!(JSON.parse(JSON.stringify(v)))!;
    assert.equal(await undo(), null);
    assert.equal(await value(STORMS), 80, "the shipped number is back");
    assert.equal(ws.changes!.adopted.length, 0);
    assert.equal(await undo(), "It is already taken back.");
  } finally {
    await k.close();
  }
});

test("a change that moves a check opens as the draft; what cannot be done is refused in words Orac can act on", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), universe, packs, k.scratch);
    const ws = plainWorkspace();
    const t = settingTarget(s, ws);
    const made = { kind: "setting", doc: null, title: "Worlds go quiet sooner" };
    const says = async (changes: unknown[]) => (await t.check({ changes }, made)).problems.join("\n");
    assert.match(await says([]), /at least one figure/);
    assert.match(await says([{ figure: "weather/nope", to: 1 }]), /there is no figure weather\/nope: search with find/);
    assert.match(await says([{ figure: STORMS }]), /needs to \(a number\) or times/);
    assert.match(await says([{ figure: `figure:${STORMS}`, to: 80 }]), /already 80/);
    assert.match(await says([{ figure: "patch_model/sun_radius_kpc", times: 2 }]), /cannot be changed yet/);
    assert.match(await says([{ figure: QUIET, to: 50 }]), /outside its range/);

    const c = await t.check({ changes: [{ figure: QUIET, times: 1.6 }] }, made);
    assert.deepEqual(c.problems, []);
    assert.match(t.warns!(c.value!).at(-1)!, /moves \d+ of the physics' own checks/);
    assert.equal(t.undo!(c.value!), null);
    assert.equal(await t.accept(c.value!), null);
    assert.equal(ws.changes!.adopted.length, 0, "opened, not adopted");
    assert.equal(draftOf(ws).items.length, 1);
    assert.match((await t.accept(c.value!))!, /There is a draft open/);

    const live = figureLookup(s);
    assert.match((await live.need("figures"))!, /figures:weather_formations\/ \d+/);
    assert.match((await live.need("figures:block:sse.heat."))!, /figure:block:sse\.heat\.active_geology_lifetime\/q_crit = 0\.019/);
    assert.equal(await live.need("guide:method"), null, "other keys are the catalogue's");
  } finally {
    await k.close();
  }
});
