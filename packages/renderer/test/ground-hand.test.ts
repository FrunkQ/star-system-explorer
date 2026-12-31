// The ground's own camera as someone holds it, and the late hard burn it sees (Alex, 30 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { handHeld, PULLS_AT, type Hand } from "../src/ground-hand.ts";
import { lateBlast } from "../src/late-blast.ts";
import { windsDown } from "../src/landing-film.ts";
import { playbackKeys } from "../src/surface-patch.ts";
import type { DescentSample } from "../../ui-contract/src/index.ts";

type V3 = [number, number, number];
const SIZE = 17;
const STAND: V3 = [12, 8, 1.7];
const DEG = 180 / Math.PI;
/** Down a slope of 64 degrees at 57 m/s, watched four times as fast until it pulls back. */
const HIGH = 1200;
const LOW = PULLS_AT * SIZE;
const rate = 215;
const heightAt = (s: number) => { const pull = (HIGH - LOW) / rate; return s < pull ? HIGH - rate * s : Math.max(0, LOW - 45 * (s - pull)); };
const midAt = (s: number): V3 => { const h = heightAt(Math.max(0, s)); return [-h * 0.45, 0, h + 3]; };
const handAt = (s: number): Hand => {
  const [a, b] = [midAt(s - 0.2), midAt(s - 0.55)];
  return { at_s: 43 + s, since_s: s, pull_s: s - (HIGH - LOW) / rate, found_m: Math.hypot(...midAt(0)), behind: [0, 1, 2].map((k) => (a[k]! + b[k]!) / 2) as V3, kick: 0 };
};
/** Where in the picture it stands (shares of its height from the middle) and how much of it it fills. */
function seen(s: number, still = false) {
  const mid = midAt(s);
  const v = handHeld(STAND, mid, SIZE, { ...handAt(s), ...(still ? { still } : {}) });
  const d = mid.map((x, k) => x - STAND[k]!) as V3;
  const f = v.forward;
  const right: V3 = [f[1] * v.up[2] - f[2] * v.up[1], f[2] * v.up[0] - f[0] * v.up[2], f[0] * v.up[1] - f[1] * v.up[0]];
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const tall = 2 * Math.tan(v.fov_deg / DEG / 2);
  const z = dot(d, f);
  return { x: dot(d, right) / z / tall, y: dot(d, v.up) / z / tall, fills: SIZE / Math.hypot(...d) / tall, fov: v.fov_deg, foot: Math.asin(f[2]) * DEG - v.fov_deg / 2 };
}
const span = (from: number, to: number) => Array.from({ length: Math.round((to - from) * 30) + 1 }, (_, i) => from + i / 30);

test("it is never pinned to the middle at one size: with the long lens it grows, and it wanders", () => {
  assert.ok(seen(3.3).fills > 2.2 * seen(0.1).fills, `${seen(0.1).fills} to ${seen(3.3).fills} of the picture`);
  // The old camera kept it within 3% of one size for eight seconds. No second and a half of this one does.
  for (const s of span(0, 9)) {
    const sizes = span(s, s + 1.5).map((t) => seen(t).fills);
    assert.ok(Math.max(...sizes) / Math.min(...sizes) > 1.05, `frozen at ${s} s`);
  }
  const x = span(1.6, 3.3).map((s) => seen(s).x);
  assert.ok(Math.max(...x) - Math.min(...x) > 0.02, "the hand wobbles far off");
  assert.ok(Math.hypot(seen(0.1).x, seen(0.1).y) > 0.2, "it is found a moment late");
});

test("the craft stays in the picture, and pulled back the ground's edge is in it too", () => {
  for (const s of span(0, 13)) {
    const v = seen(s);
    assert.ok(Math.abs(v.x) < 0.6 && Math.abs(v.y) < 0.47, `out of the picture at ${s} s: ${v.x}, ${v.y}`);
  }
  for (const s of span(5, 9)) assert.ok(seen(s).foot < 15, `at ${s} s the picture's foot is ${seen(s).foot} degrees up`);
  assert.ok(seen(3.3).fov < 7 && seen(5).fov > 70, "one pull back");
});

test("no picture jumps from the last, and the same second is the same picture", () => {
  let was = seen(0);
  for (const s of Array.from({ length: 60 * 13 }, (_, i) => (i + 1) / 60)) {
    const now = seen(s);
    assert.ok(Math.hypot(now.x - was.x, now.y - was.y) < 0.045, `a jump at ${s} s`);
    was = now;
  }
  assert.deepEqual(seen(2.2), seen(2.2));
});

test("where motion is reduced nothing wobbles", () => {
  const at = (at_s: number, still: boolean) => handHeld(STAND, midAt(2.6), SIZE, { ...handAt(2.6), at_s, kick: 1, still }).forward;
  assert.deepEqual(at(40, true), at(41.3, true));
  assert.notDeepEqual(at(40, false), at(41.3, false));
});

/** A burn that slows it evenly from 57 m/s, as the kernel flies it. */
function burnt(): DescentSample[] {
  const [v0, T] = [57, 9];
  const down = 2.7;
  const h = (t: number) => ((v0 + down) / 2) * T - (v0 * t - ((v0 - down) * t * t) / (2 * T));
  return Array.from({ length: 31 }, (_, i) => (i * T) / 30).map((t) => ({ t_s: 100 + t, altitude_m: h(t), speed_m_s: v0 - ((v0 - down) * t) / T, vertical_m_s: -(v0 - ((v0 - down) * t) / T), downrange_km: 0, decel_g: 0.6, heat_w_cm2: 0, thrust: 0.6, phase: "powered" }) as DescentSample);
}

test("the last burn comes late and hard, then it sinks slowly, and it lands when and as the kernel says", () => {
  const tel = burnt();
  const b = lateBlast(tel, SIZE)!;
  assert.ok(b);
  const speed = (t: number) => (b.height(t - 0.02) - b.height(t + 0.02)) / 0.04;
  const kernel = (t: number) => { const i = tel.findIndex((s) => s.t_s >= t); const f = (t - tel[i - 1]!.t_s) / (tel[i]!.t_s - tel[i - 1]!.t_s); return { h: tel[i - 1]!.altitude_m + f * (tel[i]!.altitude_m - tel[i - 1]!.altitude_m), v: -tel[i]!.vertical_m_s }; };
  assert.ok(Math.abs(b.height(b.from_s) - kernel(b.from_s + 1e-6).h) < 0.5 && Math.abs(speed(b.from_s + 0.03) - kernel(b.from_s).v) < 2, "it parts from the kernel's way without a step");
  assert.equal(b.height(109), 0);
  assert.ok(speed(108.9) > 0.3 && speed(108.9) < 2.7, `no faster than the kernel lands it: lands at ${speed(108.9)} m/s`);
  assert.ok(speed(b.fires_s - 0.05) > 1.25 * kernel(b.fires_s).v, "faster than the kernel for longer");
  assert.ok(speed(b.fires_s - 0.05) - speed(b.fires_s + 1) > 2.5 * (speed(b.fires_s - 1.05) - speed(b.fires_s - 0.05)), "then slowed hard");
  for (let t = b.from_s; t < 109; t += 0.05) assert.ok(b.height(t) >= b.height(t + 0.05) && b.height(t) >= 0, "never up again, never under the ground");
  assert.ok(b.burn(b.fires_s + 0.2) > 2 * b.burn(b.fires_s - 0.2) && b.kick(b.fires_s + 0.1) > 0.5 && b.kick(b.fires_s - 0.01) === 0);
  assert.equal(lateBlast(tel.map((s) => ({ ...s, thrust: 0 })), SIZE), null, "no engine, no blast");
});

test("the slow end is not played faster than the burn before it", () => {
  const track = burnt().map((s) => ({ t_s: s.t_s, x: 0, y: 0, z: s.altitude_m }));
  const keys = playbackKeys(track, 0);
  const rate = (i: number) => (track[i]!.t_s - track[i - 1]!.t_s) / (keys[i]! - keys[i - 1]!);
  const from = track.findIndex((p) => p.z < 30);
  assert.ok(rate(track.length - 1) < 1.2 * rate(from), `${rate(from)}, then ${rate(track.length - 1)}`);
});

test("she eases onto the ground and her engines wind down", () => {
  const tel = burnt();
  const b = lateBlast(tel, 17)!;
  const end = tel[tel.length - 1]!.t_s;
  const speed = (t: number) => (b.height(t - 0.05) - b.height(t + 0.05)) / 0.1;
  assert.ok(speed(end - 0.1) < 0.5 * speed(end - 1), `${speed(end - 1)} then ${speed(end - 0.1)} m/s`);
  assert.equal(windsDown(0), 1);
  assert.equal(windsDown(1), 0);
});
