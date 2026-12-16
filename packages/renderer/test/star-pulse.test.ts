// A pulsating star on screen (XO19): the renderer's repeat of `sse.star.pulse_curve` agrees with the kernel. The
// kernel's own answer for Delta Cephei, with its samples, is the `exotic` area golden's line for `read_light_curve`;
// the drawn star at each sample's date must be the kernel's star there. Also the flash rule: never more than three
// beats a second on the screen, and steady under reduced motion.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beatPoints, beatsPerSecond, pulseAt, pulseFrom, pulseLine, type Pulse } from "../src/star-pulse.ts";
import { FLASHES_PER_SECOND_MAX } from "../src/star-events.ts";

const root = new URL("../../../", import.meta.url);
const lines = readFileSync(new URL("tests/golden/areas/exotic.jsonl", root), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const curves = lines.filter((r) => r.type === "light_curve_read");

test("the drawn Cepheid is the kernel's at every sample's date", () => {
  const one = curves[0].stars[0];
  const p = pulseFrom(one);
  assert.ok(p, "Delta Cephei pulsates");
  // Delta Cephei's numbers ring in the fundamental (5.4 days) or the first overtone (about 0.7 of it), which mode drawn
  // from the star's key; the line must name the valve and the period the kernel rang it at.
  const days = one.light_curve.period_s / 86400;
  assert.ok(Math.abs(days - 5.4) < 0.1 || Math.abs(days - 3.8) < 0.1, `fundamental or first overtone (${days} days)`);
  assert.equal(pulseLine(p), `Pulsating: helium valve, ${days.toFixed(1)} days`);
  const samples = one.samples as { t_s: number; light: number; radius: number; teff: number }[];
  assert.ok(samples.length >= 5);
  let lo = Infinity;
  let hi = 0;
  for (const s of samples) {
    const now = pulseAt(p, s.t_s);
    // Times travel as JS numbers (exact to the second here); the kernel forms phase exactly, the repeat in doubles.
    assert.ok(Math.abs(now.light - s.light) < 1e-6, `${s.t_s}: ${now.light} against ${s.light}`);
    assert.ok(Math.abs(now.radius - s.radius) < 1e-6);
    assert.ok(Math.abs(now.teff - s.teff) < 1e-6);
    lo = Math.min(lo, now.light);
    hi = Math.max(hi, now.light);
  }
  assert.ok(hi / lo > 1.5, `a Cepheid's light swings by most of a factor of two over one beat (${hi / lo})`);
});

test("steady stars stay steady; no star beats faster than three times a second on screen", () => {
  const steady = curves[1].stars.filter((s: { pulsation: Pulse }) => !s.pulsation.pulsates);
  assert.ok(steady.length >= 1, "the Sun is steady");
  for (const s of steady) assert.equal(pulseAt(pulseFrom(s), 1e9).light, 1);
  const p = pulseFrom(curves[0].stars[0])!;
  const period = p.modes[0]!.period_s;
  // A clock that would show four beats a second: held steady, and the note says why.
  const fast = pulseAt(p, 1e9 + 0.3 * period, (FLASHES_PER_SECOND_MAX + 1) * period);
  assert.equal(fast.held, "fast");
  assert.equal(fast.light, 1);
  assert.ok(beatsPerSecond(p, (FLASHES_PER_SECOND_MAX + 1) * period) > FLASHES_PER_SECOND_MAX);
  // One beat a second is drawn as it is; reduced motion holds it.
  assert.equal(pulseAt(p, 1e9, period).held, null);
  assert.equal(pulseAt(p, 1e9, period, true).held, "calm");
});

test("the card's beat chart puts size and light out of step", () => {
  const md = pulseFrom(curves[0].stars[0])!.modes[0]!;
  const b = beatPoints(md, 120, 36, 120);
  const ys = (s: string) => s.split(" ").map((xy) => Number(xy.split(",")[1]));
  const peak = (v: number[]) => v.indexOf(Math.min(...v)); // SVG y grows downward: the top is the least y
  const lightTop = peak(ys(b.light));
  const sizeTop = peak(ys(b.radius));
  const apart = Math.abs(lightTop - sizeTop) / 120;
  assert.ok(apart > 0.15 && apart < 0.85, `greatest light and greatest size are a fair part of a beat apart (${apart})`);
});
