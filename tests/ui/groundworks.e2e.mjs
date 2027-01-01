// DG1 in a real browser, against the built shell (scripts/build-shell.sh first). Usage: node tests/ui/groundworks.e2e.mjs
// [chromium firefox webkit] [--screens <dir>]. On the ground of Earth: a press on the ground says it is natural; Shape the
// ground, pick Dig, press, and the pit is drawn before anything is written, with the rock it moves; Keep it writes one
// deed; a press in it then says artificial, dug out; the game master passes it off as natural and still reads the truth;
// Undo takes that back, and taking the work away gives back the ground that was there. DM1: in a valley the kernel finds,
// a press on the river draws the shortest wall across it and says what lake it holds; kept, a press on it says a dam.
// LB1: before any of it, a landing on the Moon on Edit marks the ground, and one Undo takes the mark away; GV2b: so do the
// ruts of a vehicle driven there.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { go, more } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, settled, shooter } from "./harness.mjs";
keepGlobe();

const { screens, engines } = cli();
const server = await serve();
const shot = shooter(screens);
const S = "[data-surface]";
const tmp = mkdtempSync(join(tmpdir(), "groundworks-"));

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    collectErrors(gm, errors);
    // The kernel's worker, to ask it where a valley holds a dam: no screen lists them yet.
    await gm.addInitScript(() => {
      const Plain = window.Worker;
      window.Worker = class extends Plain {
        postMessage(m, t) {
          if (m?.kind === "call" && /"op":"survey_surface"/.test(m.request)) window.__kernel = { worker: this, ask: JSON.parse(m.request) };
          super.postMessage(m, t);
        }
      };
      let next = 1e9;
      const asked = (question) => new Promise((done) => {
        const { worker, ask } = window.__kernel;
        const id = next++;
        worker.addEventListener("message", (e) => e.data?.id === id && e.data.response && done(JSON.parse(e.data.response)));
        worker.postMessage({ kind: "call", id, request: JSON.stringify(question(ask)) });
      });
      window.__dams = () => asked((ask) => ({ op: "read_dams", system: ask.system, body: ask.body, quick: true, height_m: 60, most: 1 }));
      window.__works = () => asked((ask) => ({ op: "groundworks_on", world: ask.body }));
    });
    await startAt(gm, server.base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await go(gm, "system");
    await more(gm, "Make a system");
    const dlg = gm.getByRole("dialog", { name: "Make a system" });
    await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
    await dlg.getByRole("button", { name: "Try a sample save" }).click();
    await dlg.getByLabel("Import report").waitFor({ timeout: 8000 });
    await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
    const earth = gm.locator('.area-chart .body[aria-label^="Earth"]').first();
    await earth.waitFor({ timeout: 15000 });
    await earth.locator(".hit").click();
    await go(gm, "surface");
    await gm.waitForSelector(`${S} [data-landmark-row]`, { timeout: 30000 });

    // LB1: what a landing does to the ground is kept on Edit, as one deed.
    const desk = (label) => gm.getByRole("button", { name: label, exact: true }).first().click();
    const onEarth = await gm.evaluate(() => ((window.__earth = window.__kernel), location.hash));
    await gm.evaluate((h) => (location.hash = `${h.split("?")[0].replace("earth~", "moon~")}?site=0,0`), onEarth);
    await gm.waitForSelector(`${S}[data-verdict^='landed']`, { timeout: 30000 });
    await desk("Edit");
    await gm.locator("[data-land]").click();
    await gm.waitForSelector(`${S}[data-phase='flying']`, { timeout: 30000 });
    await gm.locator("[data-skip]").click();
    const mark = gm.locator("[data-landing-mark='kept']");
    await mark.waitFor({ timeout: 45000 });
    console.log(`  the landing: ${await mark.innerText()}`);
    assert.match(await mark.innerText(), /^The engines swept the ground/);
    const marks = async () => (await gm.evaluate(() => window.__works())).groundworks.filter((g) => g.kind === "landing mark").length;
    assert.ok((await marks()) >= 2, "the swept ground and the feet's dents are in the record");
    await shot(gm, "lb1-mark");
    await gm.keyboard.press("Control+z");
    await mark.waitFor({ state: "detached", timeout: 20000 });
    assert.equal(await marks(), 0, "one Undo took all of it away");

    // GV2b: a vehicle driven here leaves its ruts in the record, for whoever knows of it, and one Undo takes them away.
    await more(gm, "Campaign…");
    const packs = gm.getByRole("dialog", { name: "Campaign" });
    for (const p of ["starship-parts", "mothership-ships"]) {
      const file = join(tmp, `${p}.json`);
      execFileSync("node", ["scripts/pack.mjs", "bundle", `store-packs/${p}`, file]);
      await packs.getByLabel("File", { exact: true }).setInputFiles(file);
      await packs.locator("[data-pack-check]").waitFor({ timeout: 30000 });
      await packs.getByRole("button", { name: "Add it to this campaign" }).click();
      await packs.getByText(/^Added\./).waitFor({ timeout: 60000 });
    }
    await packs.getByRole("button", { name: "Close", exact: true }).click();
    await gm.locator("[data-put-here]").click();
    const form = gm.locator("[data-add-construct]");
    await form.locator('[data-construct-design="fan.mothership-ships.comoco-sawtooth"]').click({ timeout: 30000 });
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 30000 });
    await gm.locator("[data-drive]").click({ timeout: 60000 });
    await gm.locator("[data-driving='on']").waitFor({ timeout: 30000 });
    await gm.locator("[data-ground]").focus();
    await gm.keyboard.down("ArrowUp");
    await gm.waitForFunction(() => Number(/([\d.]+) m driven/.exec(document.querySelector("[data-driving='on']")?.textContent ?? "")?.[1]) > 15, null, { timeout: 60000 }).catch(async () => assert.fail(`it does not go: ${await gm.locator("[data-driving]").innerText()}`));
    await gm.keyboard.up("ArrowUp");
    await gm.waitForSelector(`${S}[data-ruts]`, { timeout: 10000 });
    await gm.locator("[data-drive-out]").click();
    const tracks = async () => (await gm.evaluate(() => window.__works())).groundworks.filter((g) => g.kind === "wheel tracks");
    let left = [];
    for (let i = 0; i < 60 && !left.length; i++) (await gm.waitForTimeout(500), (left = await tracks()));
    assert.ok(left.length >= 1 && left.every((g) => g.shape.ruts_m > 1 && g.shape.change.by_m < 0 && g.made_for), `its ruts are kept: ${JSON.stringify(left).slice(0, 300)}`);
    await shot(gm, "gv2b-tracks");
    await gm.keyboard.press("Control+z");
    await gm.waitForSelector(`${S}:not([data-ruts])`, { timeout: 20000 });
    assert.equal((await tracks()).length, 0, "one Undo took the tracks away");
    await desk("Explore");
    await gm.evaluate((h) => ((window.__kernel = window.__earth), (location.hash = h)), onEarth);
    await gm.waitForSelector(`${S} [data-landmark-row^='peak']`, { timeout: 30000 });

    await gm.locator("[data-landmark-row^='peak']").first().click();
    await gm.waitForSelector(`${S}:not([data-verdict=''])`, { timeout: 15000 });
    await gm.locator("[data-land]").click();
    await gm.waitForSelector(`${S}[data-phase='flying']`, { timeout: 30000 });
    await gm.locator("[data-skip]").click();
    await gm.waitForSelector(`${S}[data-phase='down']`, { timeout: 30000 });
    await gm.locator("[data-drone]").check();
    await gm.waitForTimeout(1500);

    const box = await gm.locator("[data-ground]").boundingBox();
    const press = (u, v) => gm.mouse.click(box.x + box.width * u, box.y + box.height * v);
    const title = gm.locator("[data-spot-title]");
    const spot = [0.45, 0.66];
    await press(...spot);
    await title.waitFor({ timeout: 5000 });
    assert.equal(await title.innerText(), "Natural ground");
    assert.equal(await gm.locator("[data-spot-away]").count(), 0, "nothing to take away");
    await shot(gm, "dg1-natural");

    // Dig: drawn at once, written only when it is kept.
    const writes = () => gm.locator("[data-revision]").first().getAttribute("data-revision");
    const bare = await writes();
    await gm.locator("[data-shape-ground]").click();
    assert.equal(await title.count(), 0, "the label makes way for the tools");
    await gm.locator("[data-ground-tool='dig']").click();
    assert.match(await gm.locator("[data-ground-says]").innerText(), /Press the ground/);
    const t0 = Date.now();
    await press(...spot);
    await gm.waitForFunction(() => /digs out/.test(document.querySelector("[data-ground-says]")?.textContent ?? ""), null, { timeout: 5000 });
    console.log(`  press to rock moved: ${Date.now() - t0} ms: ${await gm.locator("[data-ground-says]").innerText()}`);
    assert.equal(await writes(), bare, "nothing is written until it is kept");
    await gm.waitForTimeout(1500);
    await shot(gm, "dg1-digging");
    await gm.locator("[data-ground-name]").fill("Survey pit");
    await gm.locator("[data-ground-keep]").click();
    const t1 = Date.now();
    await gm.waitForFunction(() => /Press the ground/.test(document.querySelector("[data-ground-says]")?.textContent ?? ""), null, { timeout: 10000 });
    console.log(`  keep to kept: ${Date.now() - t1} ms`);
    await gm.waitForFunction((h) => document.querySelector("[data-revision]")?.getAttribute("data-revision") !== h, bare, { timeout: 10000 });
    await gm.locator("[data-ground-tools-close]").click();

    // The label: artificial, dug out; then passed off as natural, which the game master still sees through.
    await press(...spot);
    await gm.waitForFunction(() => /^Artificial: dug out, [\d.]+ m$/.test(document.querySelector("[data-spot-title]")?.textContent ?? ""), null, { timeout: 10000 }).catch(async () => assert.fail(`a press in the pit says: ${await gm.locator("[data-ground-spot]").innerText()}`));
    assert.match(await gm.locator("[data-ground-spot]").innerText(), /Survey pit/);
    await shot(gm, "dg1-artificial");
    await gm.locator("[data-spot-natural]").check();
    await gm.locator("[data-spot-natural-name]").waitFor({ timeout: 10000 });
    await gm.locator("[data-spot-natural-name]").fill("Old Hollow");
    await gm.locator("[data-spot-natural-name]").press("Enter");
    await gm.getByText("Players are told it is a natural feature, Old Hollow.").waitFor({ timeout: 10000 });
    assert.match(await title.innerText(), /^Artificial: dug out/);
    await shot(gm, "dg1-natural-for-players");

    // Take it away: the ground is natural again; one Undo brings the work back.
    await gm.locator("[data-spot-away]").click();
    await gm.waitForFunction(() => document.querySelector("[data-spot-title]")?.textContent === "Natural ground", null, { timeout: 10000 });
    await gm.keyboard.press("Control+z");
    await gm.waitForFunction(() => /^Artificial: dug out/.test(document.querySelector("[data-spot-title]")?.textContent ?? ""), null, { timeout: 10000 });

    // The baked ground, which Wireframe and True draw, holds the same pit.
    await gm.locator("[data-spot-close]").click();
    await gm.locator('[data-frame-chip="View style"]').click();
    await gm.locator("[data-chip-tray]").getByRole("group", { name: "View style" }).getByRole("button", { name: "Wireframe" }).first().click();
    await gm.waitForTimeout(6000);
    await press(...spot);
    await gm.waitForFunction(() => /^Artificial: dug out/.test(document.querySelector("[data-spot-title]")?.textContent ?? ""), null, { timeout: 10000 });
    await shot(gm, "dg1-wireframe");

    // DM1: land in a valley that holds a wall, on its river below the wall's place, and build one there.
    const found = await gm.evaluate(() => window.__dams());
    const place = found.dams?.dams?.[0];
    assert.ok(place, `Earth has a valley for a 60 m wall: ${JSON.stringify(found).slice(0, 300)}`);
    const landAt = async ([la, lo]) => {
      await gm.evaluate(([y, x]) => (location.hash = `${location.hash.split("?")[0]}?site=${y.toFixed(5)},${x.toFixed(5)}&time=midday`), [la, lo]);
      await gm.locator("[data-land]").click({ timeout: 30000 });
      await gm.waitForSelector(`${S}[data-phase='flying']`, { timeout: 30000 });
      await gm.locator("[data-skip]").click();
      await gm.waitForSelector(`${S}[data-phase='down']`, { timeout: 30000 });
    };
    await landAt(place.foot);
    await gm.locator("[data-drone]").check();
    // Ground just landed on is still being read and drawn, and on a slow machine that holds the page for seconds: what is
    // timed below is the dam and the keeping of it, not the end of the landing.
    await settled(gm);
    await gm.locator("[data-shape-ground]").click();
    await gm.locator("[data-ground-tool='dam']").click();
    await press(0.5, 0.7);
    const t2 = Date.now();
    // The kernel answers in about 0.3 s, but its one queue may still be reading the ground's plants after a landing.
    await gm.waitForFunction(() => /^A wall .* holds back a lake/.test(document.querySelector("[data-ground-says]")?.textContent ?? ""), null, { timeout: 90000 }).catch(async () => assert.fail(`the dam tool says: ${await gm.locator("[data-ground-says]").innerText()}`));
    console.log(`  press to dam: ${Date.now() - t2} ms: ${await gm.locator("[data-ground-says]").innerText()}`);
    assert.match(await gm.locator("[data-ground-says]").innerText(), /^A wall (5[89]|6[0-2])(\.\d)? m high/, "its height is counted from the river");
    await settled(gm);
    await gm.locator("[data-ground-name]").fill("Low Dam");
    const before = await writes();
    await gm.locator("[data-ground-keep]").click();
    await gm.waitForFunction((h) => document.querySelector("[data-revision]")?.getAttribute("data-revision") !== h, before, { timeout: 10000 });
    await gm.waitForSelector(`${S}[data-dams='1']`, { timeout: 45000 });
    await gm.locator("[data-ground-tools-close]").click();
    await shot(gm, "dm1-dam");

    // Stand on the wall: the walk is on its walkway, well over the valley's own ground. The link stands the eye at the
    // site itself (`over=0`), so where the walk is does not hang on which craft is flown or how large it is.
    const standAt = async ([la, lo]) => {
      await gm.evaluate(([y, x]) => (location.hash = `${location.hash.split("?")[0]}?site=${y.toFixed(5)},${x.toFixed(5)}&time=midday&over=0`), [la, lo]);
      await gm.waitForTimeout(1000);
      await gm.waitForSelector(`${S}[data-phase='down']`, { timeout: 30000 });
      await gm.locator("[data-drone]").uncheck();
      await settled(gm);
      const page = await gm.locator("body").innerText();
      assert.ok(/Scouting: no landing was flown/.test(page) && !/Lands safely/.test(page), "an address with `over` typed on the ground stands there, and lands no craft");
    };
    const wall = (await gm.evaluate(() => window.__works())).groundworks.find((g) => g.shape.freeboard_m !== undefined);
    assert.ok(wall, "the wall is kept as a dam");
    const line = wall.shape.line;
    // The way along its top is 8 m wide and a link carries a place to about 10 m, so of the spots along the wall's middle,
    // where it is highest, the one is taken whose link stands nearest the wall's own line.
    const east = 1 / (111195 * Math.cos((line[0][0] * Math.PI) / 180));
    const spots = line.slice(6, 10).flatMap((p, i) => Array.from({ length: 10 }, (_, k) => [0, 1].map((c) => p[c] + (k / 10) * (line[i + 7][c] - p[c]))));
    // A dam is bowed toward its lake, so from the straight between its ends to its middle is the way to the water (north, east).
    const mid = line[Math.floor(line.length / 2)];
    const bow = [0, 1].map((c) => (mid[c] - (line[0][c] + line.at(-1)[c]) / 2) / (c ? east : 1 / 111195));
    const lakeward = bow.map((m) => m / Math.hypot(...bow));
    const sites = (shift_m) => spots.map(([la, lo]) => {
      const to = [la + (shift_m * lakeward[0]) / 111195, lo + shift_m * lakeward[1] * east];
      const at = to.map((x) => +x.toFixed(4));
      return { at, off: Math.hypot((at[0] - to[0]) * 111195, (at[1] - to[1]) / east) };
    });
    const nearest = (shift_m) => sites(shift_m).reduce((best, x) => (x.off < best.off ? x : best)).at;
    await standAt(nearest(0));
    // The height is told from the site's own ground, which moves a few metres when the fine ground arrives.
    const height = (text) => Number(/(\d+) m above the site/.exec(text)?.[1]);
    let stands = "";
    for (let i = 0; i < 20; i++) {
      stands = await gm.locator(S).innerText();
      if (height(stands) >= 30 && height(stands) <= 62) break;
      await gm.waitForTimeout(1000);
    }
    await shot(gm, "dm1-walkway");
    const over = height(stands);
    assert.ok(over >= 30 && over <= 62, `the walk stands on the walkway: ${stands.slice(0, 200)}`);

    // Then 12 m from the wall, on the lake, turned to face it: straight ahead is the wall's face, 3 m of it over the
    // water, and a press there says a dam.
    await standAt(nearest(12));
    const toWall = (Math.atan2(-lakeward[1], -lakeward[0]) * 180) / Math.PI;
    const heading = async () => Number(/(\d+)°/.exec(await gm.locator(S).innerText())?.[1]);
    const off = async () => ((((toWall - (await heading())) % 360) + 540) % 360) - 180;
    // The button is held until it faces there, as a person holds it: a walk turns by the frames drawn while it is held, so
    // on a slow machine a short press turns it by next to nothing.
    for (let i = 0; i < 20; i++) {
      const turn = await off();
      if (Math.abs(turn) <= 12) break;
      await gm.getByRole("button", { name: turn > 0 ? "Turn right" : "Turn left" }).hover();
      await gm.mouse.down();
      for (const till = Date.now() + 15000; Date.now() < till; ) {
        const left = await off();
        if (Math.abs(left) <= 12 || Math.sign(left) !== Math.sign(turn)) break;
      }
      await gm.mouse.up();
      await gm.waitForTimeout(300);
    }
    assert.ok(Math.abs(await off()) <= 12, `the walk has turned to the wall: ${await heading()}°`);
    await settled(gm);
    await press(0.4, 0.5);
    await gm.waitForFunction(() => /^Artificial: a dam/.test(document.querySelector("[data-spot-title]")?.textContent ?? ""), null, { timeout: 10000 }).catch(async () => assert.fail(`a press on the wall says: ${await gm.locator("[data-ground-spot]").innerText()}`));
    await shot(gm, "dm1-dam-says");
    // Lower in the picture, clear of that label, is the lake the walk stands on, not the bed 50 m under it.
    await press(0.85, 0.8);
    await gm.waitForFunction(() => /^Artificial: a lake, \d+ m deep here$/.test(document.querySelector("[data-spot-title]")?.textContent ?? ""), null, { timeout: 10000 }).catch(async () => assert.fail(`a press on the lake says: ${await gm.locator("[data-ground-spot]").innerText()}`));

    assert.deepEqual(errors, [], `${name}: no page errors`);
    console.log(`${name}: ok`);
    await browser.close();
  }
} finally {
  server.kill();
}
