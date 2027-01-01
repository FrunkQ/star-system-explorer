// DG2 in a real browser, against the built shell (scripts/build-shell.sh first). Usage: node tests/ui/hollows.e2e.mjs
// [chromium firefox webkit] [--screens <dir>]. Land over a lava tube the kernel finds on the sample Moon. With a tool that
// works under the ground in hand, lines on the ground show where the tube runs; a press over it with Shaft comes down into
// it, with the rock it takes, and nothing is written until it is kept. A press there then says a shaft; the game master
// goes inside it, reads that they are in a cave, and comes back up. Widen and Tunnel meet the same tube. Undo and "Take
// this work away" give back the ground.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, settled, shooter } from "./harness.mjs";
keepGlobe();

const { screens, engines } = cli();
const server = await serve();
const shot = shooter(screens);
const S = "[data-surface]";

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    collectErrors(gm, errors);
    // The kernel's worker, to ask it where the Moon has lava tubes: no screen lists them.
    await gm.addInitScript(() => {
      const Plain = window.Worker;
      window.Worker = class extends Plain {
        postMessage(m, t) {
          if (m?.kind === "call" && /"op":"survey_surface"/.test(m.request)) window.__kernel = { worker: this, ask: JSON.parse(m.request) };
          super.postMessage(m, t);
        }
      };
      let next = 1e9;
      window.__asked = (more) => new Promise((done) => {
        const { worker, ask } = window.__kernel;
        const id = next++;
        worker.addEventListener("message", (e) => e.data?.id === id && e.data.response && done(JSON.parse(e.data.response)));
        worker.postMessage({ kind: "call", id, request: JSON.stringify({ system: ask.system, body: ask.body, ...more }) });
      });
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
    await gm.locator('.area-chart .body[aria-label^="Earth"]').first().waitFor({ timeout: 15000 });
    await gm.locator(".place [data-picker-chip]").click();
    await gm.locator("[data-picker-find]").fill("moon");
    await gm.locator("[data-picker-pop] .tree li").filter({ has: gm.locator(".name", { hasText: /^Moon/ }) }).first().locator("[data-pick]").first().click();
    await go(gm, "surface");
    await gm.waitForSelector(`${S} [data-landmark-row]`, { timeout: 30000 });
    // A place over the middle of a roofed stretch: rock over the tube, and room to press on both sides.
    const site = await gm.evaluate(async () => {
      const { survey } = await window.__asked({ op: "survey_surface", quick: true, limit: 1 });
      const deg = 180 / Math.PI;
      const long = (p, s) => Math.hypot(p.nodes[s.to].x_m - p.nodes[s.from].x_m, p.nodes[s.to].y_m - p.nodes[s.from].y_m);
      for (const f of survey.tubes) {
        const r = await window.__asked({ op: "survey_caves", lat_deg: Math.asin(f.dir[2]) * deg, lon_deg: Math.atan2(f.dir[1], f.dir[0]) * deg, radius_km: 25 });
        for (const p of r.caves?.caves?.passages ?? [])
          for (const [i, s] of p.segments.entries()) {
            const n = p.segments[i + 1];
            if (n && s.roofed !== false && n.roofed !== false && long(p, s) + long(p, n) > 1.5 * s.width_m) return { at: [p.nodes[s.to].lat_deg, p.nodes[s.to].lon_deg], width_m: s.width_m, height_m: s.height_m };
          }
      }
      return null;
    });
    assert.ok(site, "the Moon has a roofed lava tube");
    console.log(`  a tube ${site.width_m.toFixed(0)} m wide and ${site.height_m.toFixed(0)} m high at ${site.at}`);
    await gm.evaluate(([la, lo]) => (location.hash = `${location.hash.split("?")[0]}?site=${la.toFixed(6)},${lo.toFixed(6)}&time=midday`), site.at);
    await gm.locator("[data-land]").click({ timeout: 30000 });
    await gm.waitForSelector(`${S}[data-phase='flying']`, { timeout: 30000 });
    await gm.locator("[data-skip]").click();
    await gm.waitForSelector(`${S}[data-phase='down']`, { timeout: 30000 });
    await gm.locator("[data-drone]").check();
    // The caves are drawn with the baked ground, which Wireframe and True have.
    await gm.locator('[data-frame-chip="View style"]').click();
    await gm.locator("[data-chip-tray]").getByRole("group", { name: "View style" }).getByRole("button", { name: "Wireframe" }).first().click();
    await settled(gm);

    // Each laying of the ground is a pause: once for the flight, again as its fine tiles, its caves and its character
    // come in, and once a change of tier; not once a frame while the tiles are on their way (it was, 29 Dec 2026).
    const laid = Number(await gm.locator("[data-surface]").getAttribute("data-ground-laid"));
    assert.ok(laid >= 1 && laid <= 6, `the ground was laid ${laid} times on the way down`);
    if (process.env.SSE_DEBUG) console.log(`  the ground was laid ${laid} times`);
    const says = () => gm.locator("[data-ground-says]").innerText();
    const saying = (re) => gm.waitForFunction((t) => new RegExp(t).test(document.querySelector("[data-ground-says]")?.textContent ?? ""), re.source, { timeout: 20000 }).catch(async () => assert.fail(`the tools say "${await says()}", not ${re}`));
    const writes = () => gm.locator("[data-revision]").first().getAttribute("data-revision");
    const title = gm.locator("[data-spot-title]");
    await gm.locator("[data-shape-ground]").click();
    assert.equal(await gm.locator("[data-hollow-lines]").count(), 0, "no lines for a tool that works on top");
    await gm.locator("[data-ground-tool='shaft']").click();
    await gm.locator("[data-natural-caves]").waitFor({ state: "attached", timeout: 30000 });
    // A place over the tube, in the picture and clear of the bars: between its two walls as drawn.
    const box = await gm.locator("[data-ground]").boundingBox();
    const overTube = () => gm.evaluate(([w, h]) => {
      const runs = document.querySelector("[data-natural-caves]").getAttribute("d").split("M").filter(Boolean).map((r) => r.split("L").map((p) => p.split(" ").map(Number)));
      // The tools stand over the foot of the picture, from a fifth of the way across; the rail over its left edge.
      const inView = ([x, y]) => (x > 0.08 * w && x < 0.24 * w && y > 0.62 * h && y < 0.95 * h) || (x > 0.25 * w && x < 0.95 * w && y > 0.58 * h && y < 0.64 * h);
      const spots = [];
      for (let i = 0; i + 1 < runs.length; i++) for (let k = 0; k < Math.min(runs[i].length, runs[i + 1].length); k++) {
        const m = [(runs[i][k][0] + runs[i + 1][k][0]) / 2, (runs[i][k][1] + runs[i + 1][k][1]) / 2];
        if (inView(m)) spots.push(m);
      }
      return spots;
    }, [box.width, box.height]);
    // Which way it runs is the Moon's own: turn round until it is clear of the tools.
    let over = await overTube();
    for (let turns = 0; !over.length && turns < 24; turns++) {
      await gm.getByRole("button", { name: "Turn left" }).click({ delay: 250 });
      await settled(gm);
      over = await overTube();
    }
    await shot(gm, "dg2-lines");
    assert.ok(over.length, "the tube's lines cross the ground in view");
    const press = ([x, y]) => gm.mouse.click(box.x + x, box.y + y);
    let spot = null;
    for (const o of over) {
      await press(o);
      await gm.waitForTimeout(300);
      if (/comes down into the cave/.test(await says())) {
        spot = o;
        break;
      }
    }
    assert.ok(spot, `a shaft comes down into the cave: ${await says()}`);
    const bare = await writes();
    assert.match(await says(), /^This digs out [\d,.]+ m³\. It comes down into the cave\.$/);
    await gm.waitForTimeout(1500);
    await shot(gm, "dg2-shaft-in-hand");
    assert.equal(await writes(), bare, "nothing is written until it is kept");
    await gm.locator("[data-ground-name]").fill("Way in");
    await gm.locator("[data-ground-keep]").click();
    await gm.waitForFunction((h) => document.querySelector("[data-revision]")?.getAttribute("data-revision") !== h, bare, { timeout: 10000 });

    // Widening the same tube, and a tunnel in from the ground: each finds it.
    await gm.locator("[data-ground-tool='widen']").click();
    await press(spot);
    await saying(/digs out .*It was [\d,.]+ m wide and [\d,.]+ m high\./);
    await gm.locator("[data-ground-clear]").click();
    await gm.locator("[data-ground-tool='tunnel']").click();
    await press([box.width * 0.9, box.height * 0.64]);
    await press(spot);
    await saying(/It starts (at the ground|in a cave) and ends in a cave\./);
    await gm.locator("[data-ground-tools-close]").click();
    assert.equal(await gm.locator("[data-hollow-lines]").count(), 0, "the lines go with the tools");

    // The shaft says what it is; the game master goes in and comes back.
    await press(spot);
    await gm.waitForFunction(() => /^Artificial: a shaft, /.test(document.querySelector("[data-spot-title]")?.textContent ?? ""), null, { timeout: 10000 }).catch(async () => assert.fail(`a press on the shaft says: ${await gm.locator("[data-ground-spot]").innerText().catch(() => "nothing")}`));
    assert.match(await gm.locator("[data-ground-spot]").innerText(), /Way in/);
    await shot(gm, "dg2-shaft-kept");
    await gm.locator("[data-spot-inside]").click();
    await gm.locator("[data-cave-inside]").waitFor({ timeout: 20000 });
    await gm.waitForTimeout(2500);
    await shot(gm, "dg2-inside");
    await gm.locator("[data-out-of-cave]").click();
    await gm.locator("[data-cave-inside]").waitFor({ state: "detached", timeout: 20000 });

    // Take it away, and the ground is whole; one Undo brings it back.
    assert.ok(await gm.locator("[data-drone]").isChecked(), "back where they stood, on the drone");
    await settled(gm);
    await press(spot);
    await gm.locator("[data-spot-away]").click();
    await gm.waitForFunction(() => document.querySelector("[data-spot-title]")?.textContent === "Natural ground", null, { timeout: 10000 });
    await gm.keyboard.press("Control+z");
    await gm.waitForFunction(() => /^Artificial: a shaft/.test(document.querySelector("[data-spot-title]")?.textContent ?? ""), null, { timeout: 10000 });
    assert.deepEqual(errors, []);
    console.log(`${name}: ok`);
    await browser.close();
  }
} finally {
  server.kill();
}
