// A craft's sound (FS2): the faults Alex heard in the first films, each as a check on the code the app and films share.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { climbKnocks, landerSound, rocketSound, stageBurns } from "../../sound/src/craft-sound.ts";
import type { CraftSound } from "../../sound/src/flight-laws.ts";
import { FlightMix, type FlightNow } from "../../sound/src/flight-mix.ts";
import { soundtrack, wavFile, type HeardPicture } from "../../sound/src/film-sound.ts";
import { hearHere, heardAt, heardNow, NO_AIR, type HeardNow, type HeardPlace } from "../../sound/src/here.ts";
import { flashesBetween, type AscentPlan, type FlashAsk, type SoundAir } from "../src/index.ts";
import { Listening, TICK_S } from "../../sound/src/listening.ts";
import { makeGround } from "../../sound/src/ground-worker.ts";
import { fineStep, howFar, soundSpeed } from "../../sound/src/thunder.ts";

type V3 = [number, number, number];
const RATE = 44100;
const EARTH = ((): SoundAir => {
  for (const l of readFileSync(new URL("../../../tests/golden/areas/sound.jsonl", import.meta.url), "utf8").trim().split("\n")) {
    if (!/"world": ?"Earth"/.test(l)) continue;
    const find = (x: unknown): SoundAir | undefined => {
      if (!x || typeof x !== "object") return undefined;
      const air = (x as { air?: SoundAir }).air;
      return air?.bands ? air : Object.values(x).map(find).find(Boolean);
    };
    const a = find(JSON.parse(l));
    if (a) return a;
  }
  throw new Error("no air of Earth in the goldens");
})();
const SATURN: Pick<AscentPlan, "rocket" | "mass_kg"> = {
  mass_kg: 2.9e6,
  rocket: {
    name: "Saturn V", payload_kg: 45000, length_m: 110, width_m: 10,
    stages: [
      { name: "S-IC", dry_kg: 130000, propellant_kg: 2.1e6, engines: [{ count: 5, thrust_n: 6.77e6, isp_s: 263, exit_width_m: 3.7 }], length_m: 42, width_m: 10 },
      { name: "S-II", dry_kg: 40000, propellant_kg: 450000, engines: [{ count: 5, vacuum_thrust_n: 1.03e6, vacuum_isp_s: 421, exit_width_m: 2 }], length_m: 25, width_m: 10 },
    ],
  },
};
const saturn = rocketSound(SATURN);
const at = (craft: CraftSound | null, air = EARTH): HeardPlace => ({ key: craft?.key ?? "nobody", air, falls: null, lightning: null, craft, plants: null });
const flight = (o: Partial<FlightNow> = {}): FlightNow => ({ t_s: 0, at: [0, 0, 20], ear: [100, 0, 2], heard: "ground", burn: [1, 0], mass_kg: 2.9e6, speed_m_s: 0, thinner: 1, ear_thinner: 1, g: 1, load: 0.2, ...o });
/** Plays `seconds` of a flight given moment by moment. */
function play(place: HeardPlace, seconds: number, now: (t: number) => Partial<HeardNow> & { flight: FlightNow | null }): Float32Array {
  const pictures: HeardPicture[] = [];
  for (let i = 0; i < seconds * 30; i++) {
    const n = now(i / 30);
    pictures.push({ film_s: i / 30, ...(i ? {} : { place }), now: { time_s: i / 30, wind_m_s: 0, under_cloud: true, rate: 1, ...n, flight: n.flight && { ...n.flight, t_s: i / 30 } } });
  }
  return soundtrack(pictures, seconds, RATE).left;
}
const part = (y: Float32Array, from_s: number, to_s: number) => y.subarray(Math.round(from_s * RATE), Math.round(to_s * RATE));
const loud = (y: Float32Array) => 10 * Math.log10(y.reduce((a, v) => a + v * v, 0) / y.length + 1e-20);
function skew(y: ArrayLike<number>): number {
  let [two, three] = [0, 0];
  for (let i = 0; i < y.length; i++) (two += y[i]! ** 2), (three += y[i]! ** 3);
  return three / y.length / (two / y.length) ** 1.5;
}

test("an outside camera in near vacuum hears nothing, not even a stage parting", () => {
  for (const heard of ["alongside", "ground"] as const) {
    const y = play(at(saturn), 4, (t) => ({ flight: flight({ heard, burn: t < 2 ? [1, 0] : [0, 1], thinner: 1e-9, ear_thinner: 1e-9, speed_m_s: 2700, knocks: t < 2 ? 0 : 1 }) }));
    assert.ok(loud(y) < -90, `${heard}: ${loud(y).toFixed(0)} dB`);
  }
  // 60 km up there is a trace of air: what it carries is far under anything a room would hear beside the roar aboard.
  const high = play(at(saturn), 3, () => ({ flight: flight({ heard: "alongside", thinner: 1e-4, ear_thinner: 1e-4, speed_m_s: 2700 }) }));
  assert.ok(loud(high) < -50, `${loud(high).toFixed(0)} dB at a ten thousandth of the ground's air`);
  assert.equal(loud(play(at(saturn, NO_AIR), 2, () => ({ flight: flight() }))) < -150, true, "a world with no air");
});

test("on board the engines and the parting come through the frame, air or none", () => {
  const quiet = (knocks: (t: number) => number) => play(at(saturn, NO_AIR), 4, (t) => ({ flight: flight({ heard: "aboard", ear: [0, 0, 20], burn: [0, 0], thinner: 0, ear_thinner: 0, g: 0, knocks: knocks(t) }) }));
  const parting = quiet((t) => (t < 2 ? 0 : 1));
  assert.ok(loud(part(parting, 2, 3)) > loud(part(quiet(() => 0), 2, 3)) + 20 && loud(part(parting, 2, 3)) > -45, `${loud(part(parting, 2, 3)).toFixed(0)} dB as they part`);
  const roar = play(at(saturn, NO_AIR), 3, () => ({ flight: flight({ heard: "aboard", ear: [0, 0, 20], thinner: 0, ear_thinner: 0 }) }));
  assert.ok(loud(part(roar, 1, 3)) > -30, `${loud(part(roar, 1, 3)).toFixed(0)} dB aboard`);
});

test("a fast forward is silent; a landing's clock easing into true time is heard", () => {
  assert.equal(heardAt({ rate: 1 }), true);
  assert.equal(heardAt({ rate: 4 }), false);
  assert.equal(heardAt({ rate: 0 }), false);
  assert.equal(heardAt({ rate: 100, eases: 100 }), true);
  assert.equal(heardAt({ rate: 200, eases: 100 }), false);
  const y = play(at(saturn), 6, (t) => ({ rate: t < 2 || t > 4 ? 1 : 4, flight: flight() }));
  assert.ok(loud(part(y, 1, 2)) > -25);
  assert.ok(loud(part(y, 2.8, 3.9)) < -120, "sped up");
  assert.ok(loud(part(y, 4.5, 6)) > -25, "and back at true speed");
});

test("close to a loud engine the roar crackles: its shocks are steep and stand clear", () => {
  for (const d of [24, 100, 280]) {
    const y = part(play(at(saturn), 5, () => ({ flight: flight({ ear: [d, 0, 2] }) })), 1, 5);
    const slope = new Float32Array(y.length - 1);
    for (let i = 1; i < y.length; i++) slope[i - 1] = y[i]! - y[i - 1]!;
    // Over 3 is crackle (Vaughn 2018); the first film's 9 was not sharp enough for Alex.
    assert.ok(skew(slope) > 13, `${d} m: slope skewness ${skew(slope).toFixed(1)}`);
    // Over 0.4 is heard as crackle (Ffowcs Williams 1975); the first film's 0.15 to 0.27 was not.
    assert.ok(skew(y) > 0.45, `${d} m: skewness ${skew(y).toFixed(2)}`);
    assert.ok(y.every((v) => Math.abs(v) <= 1));
  }
});

test("from the ground the engines come late by the distance, and fade with it", () => {
  const y = play(at(saturn), 6, (t) => ({ flight: flight({ ear: [1020, 0, 2], burn: t < 1 ? [0, 0] : [1, 0] }) }));
  assert.ok(loud(part(y, 2, 3.7)) < -60, "seen, not yet heard");
  assert.ok(loud(part(y, 4.6, 6)) > -35, "about three seconds later");
  const near = play(at(saturn), 4, () => ({ flight: flight() }));
  assert.ok(loud(part(near, 1, 4)) > loud(part(y, 4.6, 6)) + 5);
});

test("coming in, it is near quiet while hottest and roars near the speed of sound", () => {
  const ship = landerSound({ name: "Lander", mass_kg: 20000, area_m2: 25, engine: { thrust_n: 330000, isp_s: 300 } }, 17);
  const hot = play(at(ship), 3, () => ({ flight: flight({ heard: "aboard", ear: [0, 0, 20], burn: [0], speed_m_s: 7500, thinner: 1e-4, ear_thinner: 1e-4 }) }));
  const low = play(at(ship), 3, () => ({ flight: flight({ heard: "aboard", ear: [0, 0, 20], burn: [0], speed_m_s: 400, thinner: 0.4, ear_thinner: 0.4 }) }));
  assert.ok(loud(part(low, 1, 3)) > loud(part(hot, 1, 3)) + 12, `${loud(part(hot, 1, 3)).toFixed(0)} then ${loud(part(low, 1, 3)).toFixed(0)} dB`);
});

test("the same flight sounds the same every time, and goes in a file", () => {
  const one = () => play(at(saturn), 2, () => ({ flight: flight() }));
  assert.deepEqual(one(), one());
  const y = one();
  assert.equal(wavFile({ rate: RATE, left: y, right: y }).length, 44 + 4 * y.length);
});

test("a climb's own plan says which engines burn and when it is knocked", () => {
  assert.deepEqual(stageBurns(SATURN, { stage: 0, thrust: 1, engines: 5 }), [1, 0]);
  assert.deepEqual(stageBurns(SATURN, { stage: 0, thrust: 1, engines: 4 }), [0.8, 0]);
  assert.deepEqual(stageBurns(SATURN, { stage: 0, thrust: 0.4, engines: 0 }), [0.4, 0], "heard as it comes up, before the count says lit");
  const strapped = { rocket: { ...SATURN.rocket, stages: [{ ...SATURN.rocket.stages[0]!, beside: true, engines: [{ count: 2, thrust_n: 1e6, isp_s: 260, exit_width_m: 2 }] }, SATURN.rocket.stages[0]!] } };
  assert.deepEqual(stageBurns(strapped, { stage: 1, thrust: 1, engines: 7 }), [1, 1]);
  assert.deepEqual(stageBurns(strapped, { stage: 1, thrust: 1, engines: 5 }), [0, 1]);
  const ascent = { events: [{ t_s: 0, kind: "release", text: "" }, { t_s: 60, kind: "max-q", text: "" }, { t_s: 161, kind: "staging", text: "" }] } as unknown as AscentPlan["ascent"];
  assert.equal(climbKnocks({ ascent }, 100), 1);
  assert.equal(climbKnocks({ ascent }, 162), 2);
});

test("a place handed in wrapped, as a page's state is, can still cross to another thread", () => {
  const air = new Proxy({ ...EARTH }, {});
  assert.throws(() => structuredClone(air));
  hearHere({ key: "wrapped", air, falls: null, lightning: null, craft: null, plants: null, now: () => ({ time_s: 0, wind_m_s: 0, under_cloud: false, rate: 1, flight: null }) });
  assert.deepEqual(structuredClone(heardNow()!.place).air, EARTH);
  hearHere(null);
});

test("a stage watched on its way home is heard from where it is, not where the rocket was", () => {
  const craft = rocketSound(SATURN);
  const far = (o: Partial<FlightNow>): FlightNow => ({ t_s: 0, at: [0, 0, 60000], ear: [0, 0, 2], heard: "ground", burn: [1, 0], mass_kg: 1e6, speed_m_s: 0, thinner: 0.001, ear_thinner: 1, g: 1, load: 0, ...o });
  const loud = (who?: string): number => {
    const m = new FlightMix(craft, EARTH);
    for (let i = 0; i < 40; i++) m.step(0.05, far({ t_s: i * 0.05 }));
    for (let i = 0; i < 20; i++) m.step(0.05, far({ t_s: 2 + i * 0.05, at: [0, 0, 1000], thinner: 1, who }));
    return m.loud_db;
  };
  assert.ok(loud("stage-0") > loud() + 20, `${loud("stage-0")} against ${loud()}`);
});

test("beside a ship just down, her cooling metal is picked out over a storm's rain and leaves", () => {
  const ship = landerSound({ name: "Lander", mass_kg: 20000, area_m2: 25, engine: { thrust_n: 330000, isp_s: 300 } }, 17);
  const falls = { kind: "rain", of: "water", rate_mm_h: 21, width_m: 0.0019, largest_m: 0.0068, fall_m_s: 6.3, count_m3: 268, extinction_m: 1e-3, splash: 5, splash_height_m: 0.01, density_kg_m3: 997, viscosity_pa_s: 1e-3 } as HeardPlace["falls"];
  const plants = [{ part: "tall", share: 1, height_m: 27, leaf_m: 0.3 }] as unknown as HeardPlace["plants"];
  // How far the loudest few moments stand over the usual one, in the pitches a tick has.
  const clear = (d: number) => {
    const y = part(play({ ...at(ship), falls, plants }, 12, (t) => ({ wind_m_s: 21, woods: { closure: 0.46, canopy_m: 35 }, flight: flight({ ear: [d, 0, 2], at: [0, 0, 2], burn: [t < 1 ? 0.6 : 0] }) })), 3, 12);
    const k = 1 - Math.exp((-2 * Math.PI * 2000) / RATE);
    let [lo, lo2] = [0, 0];
    const z = y.map((v) => ((lo += k * (v - lo)), (lo2 += k * (v - lo - lo2)), v - lo - lo2));
    const at5ms: number[] = [];
    for (let i = 0; i + 220 < z.length; i += 220) at5ms.push(loud(z.subarray(i, i + 220)));
    at5ms.sort((a, b) => a - b);
    return at5ms[at5ms.length - 5]! - at5ms[at5ms.length >> 1]!;
  };
  assert.ok(clear(10) > 9, `${clear(10).toFixed(1)} dB clear at 10 m`);
  assert.ok(clear(150) < clear(10) - 3, `${clear(150).toFixed(1)} dB at 150 m`);
});

test("a storm keeps low, and thunder stands clear of it", () => {
  const falls = { kind: "rain", of: "water", rate_mm_h: 21, width_m: 0.0019, largest_m: 0.0068, fall_m_s: 6.3, count_m3: 268, extinction_m: 1e-3, splash: 5, splash_height_m: 0.01, density_kg_m3: 997, viscosity_pa_s: 1e-3 } as HeardPlace["falls"];
  const plants = [{ part: "tall", share: 1, height_m: 27, leaf_m: 0.3 }] as unknown as HeardPlace["plants"];
  // One storm whose nearest strike in the first minute lies a few kilometres off.
  const lightning: FlashAsk = { key: "storm", rate_m2_s: 8.7e-11, reach_m: 30000, cloud_m: 2500, widest_m: 600000 };
  const near = flashesBetween(lightning, 1.5, 40).map((f) => ({ f, d: howFar(f, 2500)(2) })).sort((a, b) => a.d - b.d)[0]!;
  const due = near.f.at_s + near.d / soundSpeed(EARTH);
  const y = (storm: FlashAsk | null) => play({ ...at(null), falls, plants, lightning: storm }, Math.ceil(due) + 3, () => ({ wind_m_s: 21, woods: { closure: 0.46, canopy_m: 35 }, flight: null, up_m: 2 }));
  const [bed, all] = [y(null), y(lightning)].map((s) => loud(part(s, due, due + 2)));
  assert.ok(bed! < -27, `${bed!.toFixed(1)} dB of rain, wind and leaves`);
  assert.ok(all! > bed! + 5, `${near.d.toFixed(0)} m off: ${all!.toFixed(1)} over ${bed!.toFixed(1)} dB`);
});

test("an engine opened past its rated push stands out, and one within it plays as before", () => {
  const ship = landerSound({ name: "Lander", mass_kg: 20000, area_m2: 25, engine: { thrust_n: 330000, isp_s: 300 } }, 17);
  const burn = (b: number) => loud(part(play(at(ship), 4, () => ({ flight: flight({ ear: [16, 0, 2], burn: [b] }) })), 2, 4));
  assert.ok(burn(1.59) > burn(0.9) + 3, `${burn(0.9).toFixed(1)} then ${burn(1.59).toFixed(1)} dB`);
});

test("a storm's wind stays under the engines and the rain's own level, and a breeze is still heard", () => {
  const wind = (wind_m_s: number) => loud(part(play(at(null), 6, () => ({ wind_m_s, flight: null })), 1, 6));
  assert.ok(wind(21) < -25, `${wind(21).toFixed(0)} dB in 21 m/s`);
  assert.ok(wind(5) > -50 && wind(5) < wind(21) - 4, `${wind(5).toFixed(0)} dB in 5 m/s`);
});

test("a cut outside ends the sounds from inside at once, and a cut back in those from outside", () => {
  // Her frame is bent harder and harder until the cut, so creaks are ringing when it comes.
  const y = play(at(saturn, NO_AIR), 5, (t) => ({ flight: flight({ heard: t < 3 ? "aboard" : "alongside", ear: [0, 0, t < 3 ? 20 : 90], burn: [0, 0], thinner: 0, ear_thinner: 0, g: t * 4, load: t / 3, knocks: t < 2.8 ? 0 : 1 }) }));
  assert.ok(loud(part(y, 2.8, 3)) > -45, `${loud(part(y, 2.8, 3)).toFixed(0)} dB before`);
  assert.ok(loud(part(y, 3.2, 5)) < -100, `${loud(part(y, 3.2, 5)).toFixed(0)} dB after`);
});

test("thunder reaches the ear where it is by then: falling, still, or moved by a cut", () => {
  const storm: FlashAsk = { key: "storm", rate_m2_s: 8.7e-11, reach_m: 30000, cloud_m: 2500, widest_m: 600000 };
  const c = soundSpeed(EARTH);
  const arrivals = (up: (t: number) => number, aboard: (t: number) => boolean) => {
    const got: number[] = [];
    const l = new Listening((w) => void (w.op === "cue" && w.cue.outside && got.push(w.cue.at_s)), makeGround, 8000);
    l.at({ ...at(saturn), lightning: storm });
    for (let i = 0; i < 90 / TICK_S; i++) {
      const t = i * TICK_S;
      const where: V3 = [0, 0, up(t)];
      l.step(TICK_S, t, { time_s: t, wind_m_s: 0, under_cloud: false, rate: 1, up_m: up(t), flight: flight({ t_s: t, heard: aboard(t) ? "aboard" : "ground", at: where, ear: where, burn: [0, 0] }) });
    }
    return got;
  };
  const due = (up: (t: number) => number) =>
    flashesBetween(storm, 0, 60).flatMap((f) => {
      const away = howFar(f, storm.cloud_m, fineStep(f));
      for (let t = f.at_s; t < 88; t += 0.05) if (away(up(t)) <= c * (t - f.at_s)) return [t];
      return [];
    }).sort((a, b) => a - b);
  for (const [name, up, aboard] of [
    ["standing still", () => 2, () => false],
    ["falling from 20 km", (t: number) => Math.max(2, 20000 - 400 * t), () => true],
    ["cut from 9 km up to the ground", (t: number) => (t < 30 ? 9000 : 2), (t: number) => t < 30],
  ] as const) {
    const [heard, want] = [arrivals(up, aboard), due(up)];
    assert.ok(want.length > 3, name);
    const missed = want.filter((w) => w < 80 && !(name.startsWith("cut") && Math.abs(w - 30) < 0.02) && !heard.some((h) => Math.abs(h - w) < 0.4));
    assert.deepEqual(missed.map((t) => t.toFixed(1)), [], `${name}: heard ${heard.map((t) => t.toFixed(1))}`);
  }
});
