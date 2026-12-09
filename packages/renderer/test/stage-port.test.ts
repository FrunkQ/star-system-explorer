// Step E, one view port: an orbit camera said as the one camera record (a pose) and back, so a bookmark, postcard or
// journey made in one view comes back the same in it, and a pose a view cannot take is refused with why.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPose } from "../../ui-contract/src/pose.ts";
import { holdCam, orbitCamEye, orbitCamSight, turnHead, type OrbitCam } from "../src/stage/control.ts";
import { orbitOfPose, poseOfOrbit } from "../src/stage/port.ts";

const near = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} against ${b}`);
const frame = { about: "u:x/sys:1/body:3", m_per_unit: 1000, fovY: 0.8 };
const lim = { pitch: 1.45, near: 0.1, far: 1e6, fov: [0.01, 1.4] as [number, number] };
const same = (a: OrbitCam, b: OrbitCam) => {
  const ea = orbitCamEye(a), eb = orbitCamEye(b);
  const sa = orbitCamSight(a), sb = orbitCamSight(b);
  for (let i = 0; i < 3; i++) (near(ea[i]!, eb[i]!, 1e-6), near(sa[i]!, sb[i]!, 1e-6));
};

test("an orbit at the centre is a pose with no look; back it is the same orbit", () => {
  const c: OrbitCam = { yaw: 0.7, pitch: 0.4, dist: 12, pan: [0, 0] };
  const p = poseOfOrbit(c, frame)!;
  assert.equal(checkPose(p), null);
  assert.equal(p.look, undefined);
  near(p.eye_m, 12000);
  near(p.fov_deg, (0.8 * 180) / Math.PI);
  const back = orbitOfPose(p, frame, lim, { slide: true, hold: true, fov: lim.fov }) as OrbitCam;
  same(back, c);
});

test("a slid orbit, a held head and a roll come back as the same camera", () => {
  for (const c of [
    { yaw: -0.3, pitch: 0.6, dist: 8, pan: [2, -1] } as OrbitCam,
    { ...turnHead(holdCam({ yaw: 1, pitch: 0.2, dist: 5, pan: [0, 0] }), 0.2, 0.1), roll: 0.3, fov: 0.3 } as OrbitCam,
  ]) {
    const p = poseOfOrbit(c, frame)!;
    assert.equal(checkPose(p), null, JSON.stringify(p));
    assert.ok(p.look, "it says where it looks");
    const back = orbitOfPose(p, frame, lim, { slide: true, hold: true, fov: lim.fov }) as OrbitCam;
    assert.equal(typeof back, "object", String(back));
    same(back, c);
    near(back.roll ?? 0, c.roll ?? 0, 1e-6);
    if (c.fov) near(back.fov!, c.fov, 1e-9);
  }
});

test("a pose about something else, or looking away in a view that always looks at its centre, is refused with why", () => {
  const p = poseOfOrbit({ yaw: 0, pitch: 0.3, dist: 4, pan: [1, 1] }, frame)!;
  assert.match(String(orbitOfPose({ ...p, about: "u:x/sys:1/body:4" }, frame, lim)), /about u:x\/sys:1\/body:3, not/);
  assert.match(String(orbitOfPose(p, frame, lim, { slide: false, hold: false })), /always looks at its centre/);
  assert.match(String(orbitOfPose({ ...p, look: { at: "nowhere" } }, frame, lim)), /not drawn/);
});

test("a model camera (ship and station plans) comes back from its pose, slide and zoom included", async () => {
  const { modelOfPose, poseOfModel } = await import("../src/stage/port.ts");
  const f = { about: "design:Tern", radius_m: 40, fovY: (35 * Math.PI) / 180 };
  const lim = { pitch: (85 * Math.PI) / 180, near: 1 / 40, far: 1 / 0.3 };
  for (const c of [
    { yaw: 0.6, pitch: 0.5, dist: 1, pan: [0, 0] as [number, number] },
    { yaw: -2.1, pitch: -0.3, dist: 0.25, pan: [0.4, -0.2] as [number, number] },
  ]) {
    const p = poseOfModel(c, f)!;
    assert.equal(!!p.look, c.pan[0] !== 0 || c.pan[1] !== 0, "a slid camera says where it looks");
    const back = modelOfPose(p, f, lim);
    assert.ok(typeof back !== "string", String(back));
    for (const k of ["yaw", "pitch", "dist"] as const) assert.ok(Math.abs(back[k] - c[k]) < 1e-9, `${k}: ${back[k]} vs ${c[k]}`);
    assert.ok(Math.abs(back.pan[0] - c.pan[0]) < 1e-9 && Math.abs(back.pan[1] - c.pan[1]) < 1e-9, `pan ${back.pan}`);
  }
  assert.equal(modelOfPose({ ...poseOfModel({ yaw: 0, pitch: 0, dist: 1, pan: [0, 0] }, f)!, about: "design:Other" }, f, lim), "this view's camera is about design:Tern, not design:Other");
});
