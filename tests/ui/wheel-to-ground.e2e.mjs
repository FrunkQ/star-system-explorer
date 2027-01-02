// UR6 and UR7 in True: from the Solar System to the ground of Mars by the wheel, and back up (ground-trip.mjs).
import assert from "node:assert/strict";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { groundTrip } from "./ground-trip.mjs";
import { trueOnly } from "./true.mjs";

trueOnly();

const { screens } = cli();
const server = await serve();

try {
  const browser = await chromium.launch();
  const gm = await browser.newPage({ viewport: { width: 560, height: 620 } });
  const errors = collectErrors(gm);
  await startAt(gm, server.base, "sol");
  await groundTrip(gm, "True", "wheel-to-ground", shooter(screens));
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("PASS");
} finally {
  server.kill();
}
