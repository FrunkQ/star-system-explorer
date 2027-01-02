// What to play, moment by moment, for whoever listens where the picture stands (FS2): the craft (flight-mix.ts), the
// wind, the rain, the leaves, the thunder and the hull, all from the figures `here.ts` carries and nothing else. No shot
// is ever given a sound of its own (Alex, 31 Dec 2026: "proc genned and ALWAYS be done right"). It tells a desk
// (sound-desk.ts) what sounds; the app's desk runs in the browser's sound thread and a film's in Node, both told by this.
import { fallingName, flashesBetween, keyedStream, WALL } from "../../ui-contract/src/index.ts";
import { SILENCE, type FlightScore } from "./flight-synth.ts";
import { FlightMix, type HullEvent } from "./flight-mix.ts";
import { ABOUT_A_PERSON, windVoice } from "./wind-sound.ts";
import type { GroundMade, GroundWork } from "./ground-worker.ts";
import { heardAt, type HeardNow, type HeardPlace } from "./here.ts";
import type { HullKind } from "./hull.ts";
import { BANDS, PITCHES } from "./pitches.ts";
import { rainLoudness } from "./rain-sound.ts";
import type { DeskWord } from "./sound-desk.ts";
import { soundSpeed } from "./thunder.ts";

/** How often the listener is asked what is heard, s. */
export const TICK_S = 0.05;
/** Thunder is made this long before it is due, so it is ready in time, s. */
const AHEAD_S = 1.5;
/** The weather's levels: rain and wind sit low under an engine, thunder well over both (Alex's mix, 30 Dec 2026). */
const WEATHER = { wind: 0.5, rain: 0.3, thunder: 0.8 } as const;
const SAID: Record<HullKind, string> = { tick: "hot metal ticking", ping: "hot metal pinging", crack: "a crack in the hull", creak: "the frame creaking", groan: "the frame groaning", bang: "a bang through the frame" };
/** Two loops of rain: on open ground, and on the hull round the listener. */
const [OPEN, ON_HULL] = [1, 2] as const;

export class Listening {
  private place: HeardPlace | null = null;
  private mix: FlightMix | null = null;
  private gen = 0;
  private made = 2;
  private heardTo = 0;
  private gust = 1;
  private gustTo = 1;
  private gustIn = 0;
  private readonly rain = new Map<number, number>();
  private r = keyedStream("listening");
  private last = { text: "", until: 0 };
  private doing: string[] = [];
  private readonly tell: (w: DeskWord) => void;
  private readonly make: (q: GroundWork) => GroundMade | Promise<GroundMade>;
  private readonly rate: number;

  /** `tell`: the desk. `make`: makes one sound, here and now or in a worker. `rate`: samples a second. */
  constructor(tell: (w: DeskWord) => void, make: (q: GroundWork) => GroundMade | Promise<GroundMade>, rate: number) {
    this.tell = tell;
    this.make = make;
    this.rate = rate;
  }

  /** Listen somewhere else. */
  at(p: HeardPlace | null): void {
    if (p?.key === this.place?.key && !!p === !!this.place) {
      if (p) this.mix?.become(p.craft, p.air);
      return void (this.place = p);
    }
    this.gen++;
    this.place = p;
    this.mix = p ? new FlightMix(p.craft, p.air, p.key) : null;
    this.r = keyedStream(`listening/${p?.key ?? ""}`);
    this.heardTo = 0;
    this.gustIn = 0;
    this.gust = 1;
    this.rain.clear();
    this.last = { text: "", until: 0 };
    this.doing = [];
    this.tell({ op: "hush" });
    if (!p) this.tell({ op: "score", score: SILENCE, wall: null, open: false });
  }

  /** Go on by `dt` seconds of the listener's own time; `desk_s` is what the desk's clock says now. */
  step(dt: number, desk_s: number, n: HeardNow): void {
    const { place: p, mix } = this;
    if (!p || !mix) return;
    const open = heardAt(n);
    const f = n.flight;
    const aboard = f?.heard === "aboard";
    const airy = soundSpeed(p.air) > 0;
    const ear = f?.ear_thinner ?? 1;
    // Riding along with her, or up where she is, the ground's own air is not what the listener stands in.
    const grounded = airy && (!f || f.heard === "ground");
    const { score, events } = mix.step(dt, f, p.plants && n.woods && grounded ? { what: { ...n.woods, kinds: p.plants }, wind_m_s: n.wind_m_s } : null);
    this.doing = [];
    if (f) {
      if (aboard && f.burn.some((b) => b > 0.003)) this.doing.push("engines through the frame");
      else if (score.jet) this.doing.push("engines");
      if (score.body && f.speed_m_s > 20) this.doing.push(aboard ? "air over the hull" : "air torn by the craft");
    }
    const wind = grounded ? this.blows(dt, n.wind_m_s) : null;
    this.tell({ op: "score", score: wind ? withWind(score, wind) : score, wall: aboard ? WALL : null, open });
    if (!open) return void (this.heardTo = 0);
    for (const e of events) this.rings(p, e, desk_s);
    if (!airy) return;
    this.rains(p, n, aboard);
    if (p.lightning && ear > 0.02) this.thunders(p, n, desk_s, Math.min(1, Math.sqrt(ear)));
  }

  /** What sounds now, in words. */
  caption(desk_s: number, n: Pick<HeardNow, "rate" | "eases"> = { rate: 1 }): string {
    if (!this.place) return "";
    if (!heardAt(n)) return n.rate === 0 ? "No sound while time stands still" : "No sound while time runs fast";
    const said = [...(this.last.until > desk_s ? [this.last.text] : []), ...this.doing];
    const s = [...new Set(said)].join(", ");
    return s ? s[0]!.toUpperCase() + s.slice(1) : "Quiet here";
  }

  /** The open wind past someone standing here, in slow gusts, as each pitch's power. */
  private blows(dt: number, wind_m_s: number): Float64Array | null {
    this.gustIn -= dt;
    if (this.gustIn <= 0) (this.gustIn = 0.7), (this.gustTo = 0.75 + 0.5 * this.r());
    this.gust += (this.gustTo - this.gust) * (1 - Math.exp(-1.28 * dt));
    const v = windVoice(wind_m_s * this.gust, this.place!.air, ABOUT_A_PERSON);
    if (!(v.gain > 0.002)) return null;
    if (v.gain > 0.02) this.doing.push("wind");
    const p = new Float64Array(BANDS);
    for (const b of v.bands)
      if (b.gain > 0)
        for (let i = 0; i < BANDS; i++) {
          const x = PITCHES[i]! / b.hz - b.hz / PITCHES[i]!;
          // Each edge sings about its own pitch, over a band as wide as that pitch.
          p[i]! += (WEATHER.wind * v.gain * b.gain) ** 2 / (1.7 * b.hz * (1 + 1.69 * x * x));
        }
    return p;
  }

  private rings(p: HeardPlace, e: HullEvent, desk_s: number): void {
    if (!p.craft) return;
    const mine = this.gen;
    const pan = e.pan;
    void when(this.make({ op: "hull", hull: p.craft.hull, kind: e.kind, strength: e.strength, key: `${Math.floor(this.r() * 4096)}`, rate: this.rate }), (m) => {
      if (mine !== this.gen || !m.samples) return;
      this.tell({ op: "cue", cue: { id: ++this.made, samples: m.samples, at_s: desk_s + e.after_s, gain: e.gain, pan: pan ?? m.pan, outside: false } });
      this.last = { text: SAID[e.kind], until: desk_s + e.after_s + 2 };
    });
  }

  private rains(p: HeardPlace, n: HeardNow, aboard: boolean): void {
    const falls = p.falls;
    // Snow lands without a sound, and virga never reaches the ears.
    if (!falls || falls.kind === "snow" || falls.kind === "virga") return;
    if (n.under_cloud) this.doing.push(`${fallingName(falls.kind, falls.of).toLowerCase()} ${aboard ? "on the hull" : "falling"}`);
    const loud = n.under_cloud ? rainLoudness(falls, p.air) * WEATHER.rain : 0;
    for (const id of [OPEN, ON_HULL] as const) {
      const want = aboard === (id === ON_HULL) ? loud : 0;
      const had = this.rain.get(id);
      if (had === want || (had === undefined && !want)) continue;
      this.rain.set(id, want);
      if (had !== undefined) {
        this.tell({ op: "level", id, gain: want });
        continue;
      }
      const mine = this.gen;
      void when(this.make({ op: "rain", falls, air: p.air, rate: this.rate, on_hull: id === ON_HULL }), (m) => {
        if (mine !== this.gen || !m.samples) return;
        this.tell({ op: "cue", cue: { id, samples: m.samples, at_s: 0, gain: this.rain.get(id) ?? 0, pan: 0, outside: false, loop: true } });
      });
    }
  }

  /** Each flash the picture shows, late by its distance. */
  private thunders(p: HeardPlace, n: HeardNow, desk_s: number, loud: number): void {
    const from = n.time_s < this.heardTo - AHEAD_S - 0.5 || n.time_s - this.heardTo > 5 ? n.time_s : this.heardTo;
    const to = n.time_s + AHEAD_S;
    if (!(to > from)) return;
    this.heardTo = to;
    const mine = this.gen;
    for (const flash of flashesBetween(p.lightning!, from, to)) {
      const due = desk_s + (flash.at_s - n.time_s);
      void when(this.make({ op: "thunder", flash, cloud_m: p.lightning!.cloud_m, air: p.air, rate: this.rate, ...(n.up_m ? { ear_m: n.up_m } : {}) }), (m) => {
        if (mine !== this.gen || !m.samples) return;
        const at_s = due + m.delay_s;
        this.tell({ op: "cue", cue: { id: ++this.made, samples: m.samples, at_s, gain: WEATHER.thunder * loud, pan: m.pan, outside: true } });
        this.last = { text: `thunder from ${m.near_m < 1000 ? "close by" : `${Math.round(m.near_m / 1000)} km off`}`, until: at_s + m.samples.length / this.rate };
      });
    }
  }
}
function when<T>(v: T | Promise<T>, f: (v: T) => void): void {
  if (v instanceof Promise) void v.then(f);
  else f(v);
}
function withWind(s: FlightScore, wind: Float64Array): FlightScore {
  const body = new Float32Array(BANDS);
  for (let i = 0; i < BANDS; i++) body[i] = Math.sqrt((s.body?.[i] ?? 0) ** 2 + wind[i]!);
  return { ...s, body };
}

