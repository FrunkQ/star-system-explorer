// Step E (one view port): the port a view hands out before its camera exists, and the port of a view that keeps its
// camera as its own state (the Body globe). The stage's own port is tested in renderer/test/stage-port.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fixedPort, portHost, statePort, type SettleLevel, type ViewPort } from "../src/view-port.ts";
import { globeOfPose, poseOfGlobe, type Pose } from "../src/pose.ts";

const pose = (about = "sol/earth"): Pose => poseOfGlobe(about, 30, 10, 6.371e6);

test("portHost waits for the view's camera, then hands every call on", async () => {
  const h = portHost();
  assert.equal(h.port.pose(), null);
  assert.deepEqual(h.port.set(pose()), { ok: false, why: "the view has no camera yet" });
  const seen: (Pose | null)[] = [];
  h.port.onpose((p) => seen.push(p));
  let aimed: Pose | null = null;
  const inner: ViewPort = { ...fixedPort(() => pose()), aim: async (p) => ((aimed = p), { ok: true }) };
  const early = h.port.aim(pose("sol/mars"));
  h.attach(inner);
  assert.deepEqual(await early, { ok: true });
  assert.equal(aimed!.about, "sol/mars", "an aim made before the camera was there is taken when it comes");
  assert.equal(seen.at(-1)!.about, "sol/earth", "attaching tells the listeners where the camera is");
  h.attach(null);
  assert.equal(seen.at(-1), null);
  assert.equal(h.port.pose(), null);
});

test("fixedPort reports and refuses", async () => {
  const p = fixedPort(() => pose(), "a lineup's camera is fixed");
  assert.equal(p.pose()!.about, "sol/earth");
  assert.deepEqual(await p.aim(pose()), { ok: false, why: "a lineup's camera is fixed" });
});

test("statePort takes a pose as the view's own turn, says why not, and waits on the view's settling", async () => {
  let lon = 0;
  let lat = 0;
  let level = 0;
  const p = statePort({
    pose: () => poseOfGlobe("sol/earth", lon, lat, 6.371e6),
    take: (q) => {
      if (q.about !== "sol/earth") return `this globe is sol/earth, not ${q.about}`;
      const g = globeOfPose(q);
      ((lon = g.lon), (lat = g.lat));
      return null;
    },
    settled: (l: SettleLevel) => level >= ["rough", "proper", "rest"].indexOf(l) + 1,
  });
  const heard: (Pose | null)[] = [];
  p.onpose((q) => heard.push(q));
  assert.deepEqual(p.set(pose("sol/mars")), { ok: false, why: "this globe is sol/earth, not sol/mars" });
  assert.deepEqual(await p.aim(poseOfGlobe("sol/earth", 120, -20, 6.371e6)), { ok: true });
  assert.ok(Math.abs(lon - 120) < 1e-9 && Math.abs(lat + 20) < 1e-9);
  assert.equal(heard.length, 1, "a taken pose is told once");
  p.changed();
  assert.equal(heard.length, 1, "an unchanged camera is not told again");
  let proper = false;
  void p.settled("proper").then(() => (proper = true));
  let drawn = false;
  void p.drawn().then(() => (drawn = true));
  level = 1;
  p.drew();
  await Promise.resolve();
  assert.equal(drawn, true);
  assert.equal(proper, false);
  level = 2;
  p.drew();
  await Promise.resolve();
  assert.equal(proper, true);
});
