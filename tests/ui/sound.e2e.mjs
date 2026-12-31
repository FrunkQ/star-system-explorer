// N1 acceptance in a real browser, against the built shell
// (scripts/build-shell.sh first). Usage:
//   node tests/ui/sound.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// On by default since 31 Dec 2026 (Alex: "all real shots should have audo in game"),
// yet no AudioContext exists while there is nothing to hear; the orbit tones are asked
// for, one press mutes, and what was chosen waits for the first tap after a reload. The chart's score
// fingerprint equals the one Node computes for the same derived scene (two
// engines, one score). No sound setting changes the state hash. Players on
// long-range sensors have no periods, so their bed is silence.
import "./chart-first.mjs";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Session } from "../../packages/ui-contract/src/session.ts";
import { gmSeat } from "../../packages/ui-contract/src/seat.ts";
import { deriveScene } from "../../packages/ui-contract/src/derivation.ts";
import { orbitScene, score, scoreHash, voicesFromSystem } from "../../packages/ui-contract/src/sound.ts";
import { nodeKernel } from "../../packages/ui-contract/test/node-kernel.ts";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const doc = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8"));
const { screens, args, engines } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);

// The score Node computes for the GM's opening scene, as the shell derives it.
async function nodeScore(dial) {
  const k = nodeKernel();
  try {
    const scene = doc("packages/shell/src/documents/kestrel.scene.json");
    const s = await Session.open(k.client, gmSeat(), scene.universe, [doc("packs/base-physics/pack.json"), doc("packages/shell/src/documents/kestrel.player-data.pack.json")]);
    const derived = await deriveScene(s, scene, doc("packages/shell/src/documents/derivations.base.json"));
    return scoreHash(score(orbitScene(derived.system, voicesFromSystem(derived)), 0, dial, scene.universe.seed));
  } finally {
    await k.close();
  }
}
const expected = await nodeScore(0);

// Count every AudioContext the page makes.
const COUNT = () => {
  window.__audio = 0;
  const Real = window.AudioContext;
  if (Real)
    window.AudioContext = class extends Real {
      constructor(...a) {
        super(...a);
        window.__audio++;
      }
    };
};

try {
  for (const name of engines) {
    const engine = { chromium, firefox, webkit }[name];
    const browser = await engine.launch(name === "chromium" ? { args: ["--autoplay-policy=user-gesture-required"] } : {});
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(COUNT);
    const gm = await ctx.newPage();
    collectErrors(gm, errors);
    await startAt(gm, base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    const hash = () => gm.locator("[data-state-hash]").getAttribute("data-state-hash");
    const control = gm.locator(".ruler-side .sound");
    await gm.waitForTimeout(1500);
    assert.equal(await control.getAttribute("data-sound"), "on", "on by default");
    assert.equal(await gm.evaluate(() => window.__audio), 0, "no audio made while nothing real can be heard");
    // The derived scene settles after the kernel answers; wait for the fingerprint to match Node's.
    await gm.waitForFunction((h) => document.querySelector(".ruler-side .sound")?.getAttribute("data-score-hash") === h, expected, { timeout: 10000 }).catch(() => {});
    assert.equal(await control.getAttribute("data-score-hash"), expected, "the browser's score equals Node's for the same scene");
    assert.equal(await control.getAttribute("data-sources"), "5");
    const h0 = await hash();

    // One press mutes, one more brings it back.
    await control.getByRole("button", { name: "Mute sound" }).click();
    assert.equal(await control.getAttribute("data-sound"), "off");
    await control.getByRole("button", { name: "Turn sound on" }).click();
    assert.equal(await gm.evaluate(() => window.__audio), 0, "a chart in silence makes no audio");
    // Ask for the orbit tones: one AudioContext, captions, and the state hash unmoved by any setting.
    await control.getByRole("button", { name: "Sound on", exact: true }).click();
    const panel = gm.getByRole("group", { name: "Sound" });
    await panel.getByLabel(/Orbit tones/).check();
    await panel.getByLabel("Captions").check();
    assert.equal(await gm.evaluate(() => window.__audio), 1);
    assert.equal(await control.getAttribute("data-sound"), "on");
    await gm.waitForSelector(".ruler-side .sound .caption", { timeout: 8000 });
    await panel.getByLabel("music level").fill("0.6");
    await panel.getByLabel("True ratios to settled").fill("1");
    assert.equal(await control.getAttribute("data-score-hash"), await nodeScore(1), "the settled dial: same score as Node");
    await panel.getByRole("button", { name: "Why does Tarn sound like this?" }).click();
    assert.match(await panel.locator(".why").innerText(), /raised \d+ octaves/);
    await panel.getByLabel("Device sound tier").selectOption("basic");
    assert.equal(await hash(), h0, "no sound setting changes the state hash");
    await shot(gm, "n1-gm-sound");

    // Reload: what was chosen comes back by itself only where the browser says this page has been pressed; else on the first tap.
    await gm.reload();
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await gm.waitForTimeout(800);
    assert.equal(await control.getAttribute("data-sound"), "on");
    const [made, pressed] = await gm.evaluate(() => [window.__audio, navigator.userActivation.hasBeenActive]);
    assert.equal(made, pressed ? 1 : 0, "after a reload, sound starts by itself only where the browser lets it");
    await gm.locator(".area-chart").click({ position: { x: 240, y: 300 } });
    await gm.waitForFunction(() => window.__audio === 1);
    assert.equal(await control.getAttribute("data-started"), "true");

    // Players on long-range sensors: no periods, so silence, and the caption says so.
    const pl = await ctx.newPage();
    collectErrors(pl, errors, "players");
    await pl.goto(`${base}players.html`);
    const ps = pl.locator(".soundbar .sound");
    await ps.waitFor({ timeout: 20000 });
    assert.equal(await ps.getAttribute("data-sources"), "0", "players hear nothing their view does not give");
    await ps.getByRole("button", { name: "Sound on", exact: true }).click();
    assert.match(await pl.getByRole("group", { name: "Sound" }).innerText(), /Silence/);
    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`PASS ${name}: on by default and silent where nothing is heard; score ${expected} equals Node's; settings leave the state hash alone; players' bed silent on long-range`);
  }
} finally {
  server.kill();
}
