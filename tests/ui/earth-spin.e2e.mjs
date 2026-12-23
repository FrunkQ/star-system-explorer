// Every world turns to its real face by date, in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/earth-spin.e2e.mjs [--screens <dir>]
// 1. Open the Solar System on a pinned device date (26 Nov 2026, 12:00 UTC) and show the system in True: Earth is turned
//    by the axes the kernel gives it, with Greenwich where the sidereal time puts it (GMST 245.4 degrees, so longitude 0
//    points 116.5 degrees round from the equinox in the ecliptic), and so is every other catalogued world (Mars, the
//    Moon, Jupiter's moons ...), each by its published rotation elements or the tides' lock.
// 2. The same on 24 December 1968 (Earthrise): the door opens (before the fix, a click guard timed on the device's
//    date swallowed every click when that date was before 1970) and the worlds are turned.
// Nothing is written.
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { view, pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve } from "./harness.mjs";
import { trueOnly } from "./true.mjs";

trueOnly();

const { screens } = cli();
const server = await serve();
const base = server.base;

/** Open the Solar System at `at` (Unix ms), show True, and return the turned worlds as name -> degrees of longitude 0. */
async function turnedAt(at, shot) {
  const browser = pinClock(await chromium.launch(), at);
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(gm);
  await startAt(gm, base, "sol");
  // The door finishes when the chart says where the bodies came from (the system may open in any view style).
  await gm.waitForSelector("[data-motion]", { timeout: 60000 });
  const hash0 = await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash");
  await view(gm, "View style", "True");
  await gm.waitForFunction(() => document.querySelector("[data-turned]")?.getAttribute("data-turned"), null, { timeout: 30000 });
  const turned = await gm.locator("[data-turned]").first().getAttribute("data-turned");
  if (screens) (mkdirSync(screens, { recursive: true }), await gm.screenshot({ path: `${screens}/${shot}.png` }));
  assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hash0, "nothing written");
  assert.deepEqual(errors, []);
  await browser.close();
  return new Map((turned ?? "").split(" ").map((w) => w.split(":")).map(([n, d]) => [n, Number(d)]));
}

try {
  const now = await turnedAt(Date.UTC(2026, 10, 26, 12, 0, 0), "faces-2026");
  assert.ok(now.has("Earth") && Math.abs(now.get("Earth") + 116) <= 2, `Greenwich faces where the sidereal time puts it: Earth ${now.get("Earth")}`);
  for (const n of ["Mars", "Moon", "Jupiter", "Io", "Saturn", "Titan", "Pluto"]) assert.ok(now.has(n), `${n} is turned by date: ${[...now.keys()].join(" ")}`);
  const earthrise = await turnedAt(Date.UTC(1968, 11, 24, 16, 40, 0), "faces-1968");
  for (const n of ["Earth", "Moon", "Mars"]) assert.ok(earthrise.has(n), `${n} is turned on 24 Dec 1968`);
  assert.notEqual(earthrise.get("Earth"), now.get("Earth"), "a different date, a different face");
  console.log("faces by date e2e: ok");
} finally {
  server.kill();
}
