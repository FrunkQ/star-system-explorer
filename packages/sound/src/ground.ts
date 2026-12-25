// The ground's mixer (AS3, AS4): wind, falling rain, thunder, and the hull round the listener, from what `here.ts` says.
// The samples are made in a worker; this only starts, pans and fades them.
import { fallingName, flashesBetween, keyedStream, type Falls } from "../../ui-contract/src/index.ts";
import { makeGround, type GroundAnswer, type GroundMade, type GroundWork } from "./ground-worker.ts";
import type { HeardHere } from "./here.ts";
import { hullSpeaks, newHull, type HullMemory } from "./hull.ts";
import { rainLoudness } from "./rain-sound.ts";
import { FLOOR_HZ, soundSpeed } from "./thunder.ts";
import { ABOUT_A_PERSON, onAHull, windVoice, type Edge } from "./wind-sound.ts";

/** The lowest note a phone's speaker gives. */
const SMALL_SPEAKER_HZ = 180;
const TICK_MS = 100;
/** Thunder is made this long before it is due, so it is ready in time, s. */
const AHEAD_S = 1.5;
/** Inside a hull the outside comes through its walls: this much of it, and nothing above this pitch (fudge register, AS4-heard). */
const WALL = { share: 0.45, hz: 1400 };

let worker: Worker | null | undefined;
let asked = 0;
const waiting = new Map<number, (m: GroundMade) => void>();
function make(q: GroundWork): Promise<GroundMade> {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL("./ground-worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (ev: MessageEvent<GroundAnswer>) => {
        waiting.get(ev.data.id)?.(ev.data);
        waiting.delete(ev.data.id);
      };
      worker.onerror = () => {
        for (const done of waiting.values()) done({ samples: null, delay_s: 0, pan: 0, near_m: 0 });
        waiting.clear();
        worker = null;
      };
    } catch {
      worker = null;
    }
  }
  if (!worker) return Promise.resolve(makeGround(q));
  const id = ++asked;
  return new Promise((done) => {
    waiting.set(id, done);
    worker!.postMessage({ ...q, id });
  });
}

export interface GroundSound {
  hear(p: HeardHere | null): void;
  /** What sounds now, in words. */
  caption(): string;
  close(): void;
}

const HISS_S = 4;

export function groundSound(ctx: AudioContext, out: AudioNode, small: boolean): GroundSound {
  // Below the floor a speaker only rattles.
  const floors = [0, 1].map(() => {
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = small ? SMALL_SPEAKER_HZ : FLOOR_HZ;
    return f;
  });
  const squeeze = ctx.createDynamicsCompressor();
  squeeze.threshold.value = -10;
  squeeze.ratio.value = 6;
  floors[0]!.connect(floors[1]!).connect(squeeze).connect(out);
  // Everything outside goes through the hull's walls when there is a hull round the listener.
  const wall = ctx.createBiquadFilter();
  wall.type = "lowpass";
  const outside = ctx.createGain();
  outside.connect(wall).connect(floors[0]!);

  // One loop of noise feeds every edge the wind passes.
  const noise = ctx.createBuffer(1, ctx.sampleRate * HISS_S, ctx.sampleRate);
  const r = keyedStream("wind");
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
  const hiss = ctx.createBufferSource();
  hiss.buffer = noise;
  hiss.loop = true;
  const wind = ctx.createGain();
  wind.gain.value = 0;
  wind.connect(outside);
  const bands = ABOUT_A_PERSON.map(() => {
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 1.3;
    const g = ctx.createGain();
    g.gain.value = 0;
    hiss.connect(f).connect(g).connect(wind);
    return { f, g };
  });
  hiss.start();

  let place: HeardHere | null = null;
  let gen = 0;
  let memory: HullMemory | null = null;
  let heardTo = 0;
  let rain: { src: AudioBufferSourceNode; gain: GainNode; loud: number } | null = null;
  let edges: readonly Edge[] = ABOUT_A_PERSON;
  let gust = 1;
  let gustTo = 1;
  let ticks = 0;
  let last = { text: "", until: 0 };
  let blowing = 0;
  let falling = false;
  const playing = new Set<AudioBufferSourceNode>();
  const draws = keyedStream("hull-moments");

  function play(m: GroundMade, at: number, gain: number, to: AudioNode): void {
    if (!m.samples) return;
    const b = ctx.createBuffer(1, m.samples.length, ctx.sampleRate);
    b.copyToChannel(m.samples as Float32Array<ArrayBuffer>, 0);
    const s = ctx.createBufferSource();
    s.buffer = b;
    const g = ctx.createGain();
    g.gain.value = gain;
    const p = ctx.createStereoPanner?.();
    if (p) {
      p.pan.value = m.pan * 0.8;
      s.connect(g).connect(p).connect(to);
    } else s.connect(g).connect(to);
    playing.add(s);
    s.onended = () => {
      playing.delete(s);
      g.disconnect();
      p?.disconnect();
    };
    s.start(Math.max(ctx.currentTime, at));
  }

  function stopRain(): void {
    const old = rain;
    rain = null;
    if (!old) return;
    old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
    old.src.stop(ctx.currentTime + 2);
  }

  function tick(): void {
    if (!place || ctx.state !== "running") return;
    const n = place.now();
    const now = ctx.currentTime;
    // Gusts: a slow wander about the mean.
    if (ticks++ % 7 === 0) gustTo = 0.75 + 0.5 * draws();
    gust += (gustTo - gust) * 0.12;
    const air = { density_kg_m3: place.air.density_kg_m3 * n.thinner, bands: place.air.bands };
    const v = windVoice(n.speed_m_s * (n.load === null ? gust : 1), air, edges);
    blowing = v.gain;
    wind.gain.setTargetAtTime(v.gain * (n.load === null ? 1 : 0.85 + 0.3 * draws()), now, 0.15);
    v.bands.forEach((b, i) => {
      bands[i]!.f.frequency.setTargetAtTime(Math.max(FLOOR_HZ, b.hz), now, 0.2);
      bands[i]!.g.gain.setTargetAtTime(b.gain, now, 0.2);
    });
    falling = !!rain && n.under_cloud;
    if (rain) rain.gain.gain.setTargetAtTime(n.under_cloud ? rain.loud : 0, now, 0.6);
    // Thunder: each flash the picture shows, late by its distance.
    if (place.lightning) {
      const from = n.time_s < heardTo || n.time_s - heardTo > 5 ? n.time_s : heardTo;
      const to = n.time_s + AHEAD_S;
      const [p, mine] = [place, gen];
      if (to > from) {
        heardTo = to;
        for (const flash of flashesBetween(p.lightning!, from, to)) {
          const due = now + (flash.at_s - n.time_s);
          void make({ op: "thunder", flash, cloud_m: p.lightning!.cloud_m, air: p.air, rate: ctx.sampleRate }).then((m) => {
            if (mine !== gen || !m.samples) return;
            const at = due + m.delay_s;
            play(m, at, 1, outside);
            last = { text: `thunder from ${m.near_m < 1000 ? "close by" : `${Math.round(m.near_m / 1000)} km off`}`, until: at + m.samples.length / ctx.sampleRate };
          });
        }
      }
    }
    // The hull: every part of it answers its load.
    if (place.hull && n.load !== null) {
      memory ??= newHull(n.load);
      const [p, mine] = [place, gen];
      for (const e of hullSpeaks(memory, n.load, TICK_MS / 1000, draws)) {
        void make({ op: "hull", hull: p.hull!, kind: e.kind, strength: e.strength, key: `${Math.floor(draws() * 4096)}`, rate: ctx.sampleRate }).then((m) => {
          if (mine !== gen) return;
          play(m, now + e.after_s, 0.9, floors[0]!);
          last = { text: { tick: "the hull ticking", ping: "the hull pinging", crack: "a crack in the hull", creak: "the hull creaking", groan: "the hull groaning", bang: "a bang in the hull" }[e.kind], until: ctx.currentTime + 2 };
        });
      }
    }
  }
  const timer = setInterval(tick, TICK_MS);

  function startRain(p: HeardHere, falls: Falls): void {
    const mine = gen;
    void make({ op: "rain", falls, air: p.air, rate: ctx.sampleRate, on_hull: !!p.hull }).then((m) => {
      if (mine !== gen || !m.samples) return;
      const b = ctx.createBuffer(1, m.samples.length, ctx.sampleRate);
      b.copyToChannel(m.samples as Float32Array<ArrayBuffer>, 0);
      const src = ctx.createBufferSource();
      src.buffer = b;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(p.hull ? floors[0]! : outside);
      src.onended = () => gain.disconnect();
      src.start();
      rain = { src, gain, loud: rainLoudness(falls, p.air) * 0.6 };
    });
  }

  return {
    hear(p) {
      if (p?.key === place?.key) return void (place = p);
      gen++;
      stopRain();
      for (const s of playing) s.stop();
      place = p;
      memory = null;
      heardTo = 0;
      last = { text: "", until: 0 };
      const t = ctx.currentTime;
      wind.gain.setTargetAtTime(0, t, 0.2);
      blowing = 0;
      falling = false;
      if (!p || !(soundSpeed(p.air) > 0)) return void (place = null);
      edges = p.hull ? onAHull(p.hull.radius_m * 2) : ABOUT_A_PERSON;
      wall.frequency.setTargetAtTime(p.hull ? WALL.hz : 20000, t, 0.05);
      outside.gain.setTargetAtTime(p.hull ? WALL.share : 1, t, 0.05);
      if (p.falls && p.falls.kind !== "snow") startRain(p, p.falls);
    },
    caption() {
      if (!place) return "";
      const said = [
        ...(last.until > ctx.currentTime ? [last.text] : []),
        ...(falling ? [`${fallingName(place.falls!.kind, place.falls!.of).toLowerCase()} ${place.hull ? "on the hull" : "falling"}`] : []),
        ...(blowing > 0.02 ? [place.hull ? "air over the hull" : "wind"] : []),
      ];
      const s = said.join(", ");
      return s ? s[0]!.toUpperCase() + s.slice(1) : "Quiet here";
    },
    close() {
      gen++;
      clearInterval(timer);
      stopRain();
      hiss.stop();
      for (const s of playing) s.stop();
      squeeze.disconnect();
    },
  };
}
