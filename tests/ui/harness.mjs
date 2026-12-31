// The one browser-test harness: what every tests/ui/*.e2e.mjs used to write for itself (the static server, Playwright,
// the --screens folder, a screenshot helper, the page-error collector, opening the Solar System on a pinned clock).
// It steers nothing and asserts nothing; a test's presses, waits and limits stay in the test.
//
// Reaching a start: `startAt(page, base, start)` is the one way in ("chart", the fixture campaign; "sol", the start sheet's
// Solar System door on the pinned sky date; or a place link). `drive(page, command, args)` then asks the page's command
// door (`sse.drive`, DR3b) for the rest of the start, such as the desk. A test drives only to reach its start (Alex,
// 7 Dec 2026, question 5): the press a test is about is always pressed, and the walk's press budget is never driven.
// `settled(page, level)` waits on the door (DR3c) where a test used to sleep; `where(page)` reads where it is.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { pinClock, SKY_DATE_MS } from "./nav.mjs";

export const { chromium, firefox, webkit, devices } = createRequire(import.meta.url)("playwright");
const ENGINES = { chromium, firefox, webkit };

/**
 * The command line: `--screens <dir>` taken out, the rest left (engine names, or a test's own words). `engines` is the
 * rest as engines, Chromium alone when none is named.
 */
export function cli(argv = process.argv.slice(2)) {
  const args = [...argv];
  const si = args.indexOf("--screens");
  const screens = si >= 0 ? args.splice(si, 2)[1] : null;
  return { screens, args, engines: args.length ? args : ["chromium"] };
}

/**
 * The static server (scripts/serve.mjs) on a free port, in its own process as before. Resolves once it says it is
 * listening, with its address; `kill()` stops it (so a test's `finally { server.kill() }` reads as it always did).
 */
export async function serve(dir = "packages/shell/dist") {
  const child = spawn(process.execPath, ["scripts/serve.mjs", dir, "0"], { stdio: ["ignore", "pipe", "inherit"] });
  const port = await new Promise((ok, fail) => {
    let said = "";
    child.stdout.on("data", (b) => {
      said += String(b);
      const m = /http:\/\/localhost:(\d+)\//.exec(said);
      if (m) ok(Number(m[1]));
    });
    child.on("exit", (code) => fail(new Error(`scripts/serve.mjs ${dir} stopped before listening (exit ${code})`)));
  });
  child.stdout.resume();
  return { port, base: `http://localhost:${port}/`, kill: () => child.kill() };
}

/** A browser by engine name. `clock: true` pins the date its pages read (the Solar System lies the same way every run). */
export async function launch(name = "chromium", { clock = false, ...options } = {}) {
  const b = await ENGINES[name].launch(options);
  return clock ? pinClock(b) : b;
}

/**
 * A screenshot helper writing `<screens>/<name>.png` when the run was given --screens, nothing otherwise. `settle` is the
 * pause a test already took before each shot (kept as it was: some pictures finish a fade first).
 */
export function shooter(screens, { settle = 0 } = {}) {
  return async (page, n, full = false) => {
    if (settle) await page.waitForTimeout(settle);
    if (screens) (mkdirSync(screens, { recursive: true }), await page.screenshot({ path: `${screens}/${n}.png`, fullPage: full }));
  };
}

/** Every uncaught page error, in order, into the list a test asserts empty at the end; `label` names the page in it. */
export function collectErrors(page, errors = [], label) {
  page.on("pageerror", (e) => errors.push(label === undefined ? e.message : `${label}: ${e.message}`));
  return errors;
}

/** Pin the date one page reads, from its next load (as `launch({ clock: true })` does for a whole browser). */
export async function pinDate(page, at = SKY_DATE_MS) {
  await page.addInitScript(CLOCK(at));
}
const CLOCK = (at) => `(() => { const R = Date; const off = ${at} - R.now(); class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } } globalThis.Date = D; })();`;

/**
 * Open a page at its start. "chart": the fixture campaign with the start sheet skipped. "sol": the start sheet, then its
 * Solar System door, on the pinned sky date (a page left on the device's own date finds the planets somewhere else
 * each day), or on the date the test pinned its browser to. Anything else is a place link after the base ("#chart/world/...").
 * Waits only for the start itself (the door's own wait, `timeout`, as long as the test gave it); the test waits for
 * what it needs next, as before.
 */
export async function startAt(page, base, start = "chart", { timeout = 20000 } = {}) {
  if (start === "chart") return void (await page.goto(base + "#chart"));
  if (start === "sol") {
    // A browser a test pinned to its own date (pinClock) keeps it: Earthrise on 24 December 1968 stays in 1968.
    if (page.context().browser()?.__pinnedAt === undefined) await pinDate(page);
    await page.goto(base);
    await page.waitForSelector('[data-door="sol"]:not([disabled])', { timeout });
    await page.locator('[data-door="sol"]').click();
    return;
  }
  await page.goto(base + start);
}

/**
 * Run one screen command through the page's door (`sse.drive`) as the person's own seat, to reach a start: the desk, a
 * screen, a place. Throws with the door's own words when it refuses, so a start that cannot be reached fails loudly.
 * Never for the press a test is about.
 */
export async function drive(page, command, args = {}, { timeout = 20000 } = {}) {
  await page.waitForFunction(() => typeof globalThis.sse?.drive === "function", null, { timeout });
  const r = await page.evaluate(([c, a]) => globalThis.sse.drive(c, a), [command, args]);
  if (r.status !== "done") throw new Error(`sse.drive("${command}") refused: ${r.why}`);
}

/**
 * Wait for the page's door to be settled (`sse.settled`, DR3c): the kernel has answered and the view in front has its
 * picture at `level` ("rough", "proper", or "rest": proper with the camera still and sharpened). In place of a fixed
 * sleep. Throws with what it was still waiting on when the time runs out, so a slow start fails in words.
 */
export async function settled(page, level = "proper", { timeout = 60000 } = {}) {
  await page.waitForFunction(() => typeof globalThis.sse?.settled === "function", null, { timeout });
  const r = await page.evaluate(([l, t]) => globalThis.sse.settled(l, { timeout_ms: t }), [level, timeout]);
  if (!r.settled) throw new Error(`sse.settled("${level}") not after ${r.ms} ms: waiting on the ${r.waiting} (${r.why})`);
  return r;
}

/**
 * Whether players' screens hold what the game master's machine last sent them. Each audience has its own copy of the
 * campaign, so no player's hash is the game master's: the beat each screen is sent every two seconds says what its own
 * should be. Call before the game master's page is opened; then `await inStep(player, ...)`.
 */
export async function beatsOf(gm) {
  await gm.addInitScript(() => {
    const w = /** @type {any} */ (window);
    w.__beats = [];
    const post = BroadcastChannel.prototype.postMessage;
    BroadcastChannel.prototype.postMessage = function (m) {
      if (m?.t === "beat") w.__beats.push(m.state_hash);
      return post.call(this, m);
    };
  });
  return async (...players) => {
    // A change is on its way within a second: a beat from after that speaks of it. (Counted: a page's clock may be pinned.)
    await new Promise((r) => setTimeout(r, 1000));
    const from = await gm.evaluate(() => /** @type {any} */ (window).__beats.length);
    await gm.waitForFunction((n) => /** @type {any} */ (window).__beats.length > n, from, { timeout: 60000, polling: 500 });
    for (const p of players) {
      let is = "";
      for (let i = 0; i < 80; i++) {
        is = (await p.getAttribute("footer[data-state-hash]", "data-state-hash")) ?? "";
        const sent = await gm.evaluate((n) => /** @type {any} */ (window).__beats.slice(n), from);
        if (sent.includes(is)) break;
        if (i === 79) throw new Error(`a player's screen is at ${is}; the game master's machine sent ${[...new Set(sent)].join(", ")}`);
        await p.waitForTimeout(250);
      }
    }
  };
}

/** Where the page is now (`sse.where`, DR3c): the view record, screen, desk and the door's stamp. */
export async function where(page) {
  await page.waitForFunction(() => typeof globalThis.sse?.where === "function");
  return page.evaluate(() => globalThis.sse.where());
}
