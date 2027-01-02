// UR6 and UR7 in True: from the Solar System to the ground of Mars by the wheel, and back up; and into the air of Jupiter
// (ground-trip.mjs).
import assert from "node:assert/strict";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { airTrip, groundTrip } from "./ground-trip.mjs";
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
  await gm.close();
  const into = await browser.newPage({ viewport: { width: 560, height: 620 } });
  const its = collectErrors(into);
  await startAt(into, server.base, "sol");
  await airTrip(into, "True", "wheel-into-the-air", shooter(screens));
  assert.deepEqual([...errors, ...its], []);
  await browser.close();
  console.log("PASS");
} finally {
  server.kill();
}
