// The view from inside a giant with cloud that has depth (CD1): the same picture as `drawInside` (from-here.ts), from the
// same column, marched on the card. Each deck that is cloud stands in heads and billows by the one march every deck uses
// (gpu-cloud-volume.ts `marchDeck`); the gas and the hazes between are walked in even layers as before. How high each
// deck stands, how much of the sky it takes, how thick it is and what light reaches it are the kernel's.
//
// The column goes to the card as one small table over height: what the air takes and gives back a kilometre, and the
// light about at each height, already under the picture's exposure.
import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, NoBlending, NoColorSpace, RGBAFormat, Vector3, Vector4 } from "three";
import { MeshBasicNodeMaterial, QuadMesh, type Node, type WebGPURenderer } from "three/webgpu";
import { Fn, If, Loop, abs, clamp, dot, exp, float, int, max, min, mix, normalize, pow, screenUV, select, smoothstep, step, texture, uniform, uniformArray, vec2, vec3, vec4 } from "three/tsl";
import { beamAt, facing, levelAt, longExposure, pressureAt, type FromHere, type FromHereDeck, type InsideView, type Rgb } from "./from-here.ts";
import { billowTexture, deckPatternNodes, HEADS, marchDeck, type VolumeTier } from "./gpu-cloud-volume.ts";
import { deckRepeats } from "./ground-weather.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Heights the table holds, and decks of cloud a look can cross. */
const HEIGHTS = 1024;
const DECKS = 4;
/** A level look never leaves its layer: it climbs or falls at least this steeply (from-here.ts's own). */
const LEAST_SINE = 0.012;
/** Among a deck's own heads a look may run nearly level: the cloud closes it. It is followed no farther than this, metres. */
const LEVEL_SINE = 1e-4;
const FARTHEST_M = 3e6;
/** How much of a deck's room its heads and billows fill: what is left open there is made up in the heads, so the deck's depth stays the kernel's. */
const FILLS = 0.65;
/** Looks through the clear air between one deck and the next. */
const AIR_STEPS = 14;
/** Past this many thicknesses a deck's heads run together, and its mean stands for it. */
const FAR_THICKS = 110;
/** The brightest a half float is asked to hold. */
const BRIGHTEST = 6e4;

/** The table's rows. */
const ROW = { takes: 0, beam: 1, above: 2, below: 3, black: 4, gas: 5, haze: 6, even: 7 } as const;
const ROWS = 8;

/** The column over height as the card reads it, bottom first: see ROW. Light is under `exposure`; the air's numbers are a kilometre. */
export function columnTable(fh: FromHere, mu0: number, exposure: number, heights = HEIGHTS): { data: Float32Array; low: number; high: number } {
  const [high, low] = [fh.levels[0]!.z_m, fh.levels[fh.levels.length - 1]!.z_m];
  const day = Math.max(0, mu0);
  const data = new Float32Array(heights * ROWS * 4);
  for (let i = 0; i < heights; i++) {
    const z = low + ((high - low) * (i + 0.5)) / heights;
    const l = levelAt(fh, pressureAt(fh, z));
    const beam = beamAt(fh, l, mu0);
    const hazes = fh.decks.filter((d) => d.haze && z > d.base_z_m && z < d.top_z_m);
    let [g, gs] = [0, 0];
    for (const d of hazes) ((g += d.per_m[1] * d.albedo[1] * d.cover * d.asymmetry), (gs += d.per_m[1] * d.albedo[1] * d.cover));
    const put = (row: number, k: number, v: number): void => void (data[(row * heights + i) * 4 + k] = Math.min(BRIGHTEST, Math.max(0, v)));
    for (let k = 0; k < 3; k++) {
      const about = (c: Rgb, glow: Rgb): number => ((c[k]! - glow[k]!) * day + glow[k]!) * exposure;
      const [above, below, black, star] = [about(l.sky_rgb, l.glow_down_rgb), about(l.below_rgb, l.glow_up_rgb), (l.black_rgb[k]! / Math.PI) * exposure, beam[k]! * day * exposure];
      const gas = Math.max(0, l.gas_per_m[k]!) * 1000;
      const [hazeTakes, hazeGives] = hazes.reduce(([t, s], d) => [t + d.per_m[k]! * d.cover * 1000, s + d.per_m[k]! * d.cover * d.albedo[k]! * 1000], [0, 0]);
      const gives = gas * l.gas_albedo[k]! + hazeGives;
      const takes = gas + hazeTakes;
      put(ROW.takes, k, takes);
      put(ROW.beam, k, star);
      put(ROW.above, k, above);
      put(ROW.below, k, below);
      put(ROW.black, k, black);
      put(ROW.gas, k, gas * l.gas_albedo[k]!);
      put(ROW.haze, k, hazeGives);
      // All it sends were its scattering even, which is near enough within a deck.
      put(ROW.even, k, gives * ((above + below) / (2 * Math.PI) + star / (4 * Math.PI)) + (takes - gives) * black);
    }
    put(ROW.haze, 3, gs > 0 ? g / gs : 0);
  }
  return { data, low, high };
}

/**
 * The decks of cloud a look crosses, top first. Decks that share a height are marched as one, over all the heights they
 * take between them: the same depth straight up on the mean, and each one's colour by its share of that depth.
 */
export function cloudDecks(fh: FromHere): FromHereDeck[] {
  const out: FromHereDeck[] = [];
  for (const d of fh.decks.filter((x) => !x.haze && x.cover > 0 && x.top_z_m > x.base_z_m).sort((a, b) => b.top_z_m - a.top_z_m)) {
    const on = out[out.length - 1];
    if (!on || d.top_z_m <= on.base_z_m) {
      out.push({ ...d });
      continue;
    }
    const base_z_m = Math.min(on.base_z_m, d.base_z_m);
    const thick = on.top_z_m - base_z_m;
    const cover = 1 - (1 - on.cover) * (1 - d.cover);
    const depth = (x: FromHereDeck, k: number): number => Math.max(0, x.per_m[k]!) * (x.top_z_m - x.base_z_m) * x.cover;
    const all = [0, 1, 2].map((k) => depth(on, k) + depth(d, k));
    const share = (k: number): number => (all[k]! > 0 ? depth(d, k) / all[k]! : 0);
    out[out.length - 1] = {
      ...on,
      base_z_m,
      base_bar: Math.max(on.base_bar, d.base_bar),
      cover,
      per_m: all.map((v) => v / thick / cover) as Rgb,
      optical_depth: all[1]! / cover,
      albedo: [0, 1, 2].map((k) => on.albedo[k]! + (d.albedo[k]! - on.albedo[k]!) * share(k)) as Rgb,
      asymmetry: on.asymmetry + (d.asymmetry - on.asymmetry) * share(1),
    };
  }
  return out;
}

export interface InsideClouds {
  /** The station, the star's height and the exposure: once each time one of them changes. */
  column(fh: FromHere, p_bar: number, mu0: number, exposure: InsideView["exposure"]): void;
  /** Draws the view into whatever the renderer draws to, `width` by `height`. `look` counts a resting picture's looks. */
  draw(renderer: WebGPURenderer, view: InsideView, width: number, height: number, tier: VolumeTier, look?: number): void;
  put(block: Uint8Array): void;
  dispose(): void;
}

export function createInsideClouds(): InsideClouds {
  const pattern = deckPatternNodes();
  const billows = billowTexture();
  const half = new Uint16Array(HEIGHTS * ROWS * 4);
  const columnTex = new DataTexture(half, HEIGHTS, ROWS, RGBAFormat, HalfFloatType);
  columnTex.minFilter = columnTex.magFilter = LinearFilter;
  columnTex.wrapS = columnTex.wrapT = ClampToEdgeWrapping;
  columnTex.colorSpace = NoColorSpace;

  const [uFwd, uRight, uUp, uSun] = [0, 1, 2, 3].map(() => uniform(new Vector3())) as [N, N, N, N];
  const uDisc = uniform(new Vector3());
  const uSunCos = uniform(1);
  const uZ = uniform(0);
  const uLow = uniform(0);
  const uTall = uniform(1);
  const uAt: N = uniform(new Vector3());
  const uPixel = uniform(1e-3);
  const uSteps = uniform(96);
  const uSunward = uniform(4);
  const uTurn = uniform(0);
  const uDay = uniform(1);
  const uDecks = uniform(0);
  const uLeast = uniform(LEAST_SINE);
  /** Top deck first: base, thickness, cover, how far forward its drops throw light. */
  const decks = Array.from({ length: DECKS }, () => new Vector4(0, 1, 0, 0));
  const takes = Array.from({ length: DECKS }, () => new Vector3());
  const albedos = Array.from({ length: DECKS }, () => new Vector3());
  const [uDeck, uTakes, uAlbedo]: [N, N, N] = [uniformArray(decks), uniformArray(takes), uniformArray(albedos)];

  const row = (r: number, z: N): N => (texture(columnTex, vec2(clamp(z.sub(uLow).div(uTall), 0, 1), (r + 0.5) / ROWS)) as N).level(float(0));
  const henyey = (c: N, g: N): N => float(1).sub(g.mul(g)).div(pow(max(float(1).add(g.mul(g)).sub(g.mul(c).mul(2)), float(1e-4)), 1.5).mul(4 * Math.PI));

  const seen = Fn(() => {
    const nd: N = vec2((screenUV as N).x.mul(2).sub(1), float(1).sub((screenUV as N).y.mul(2)));
    const d: N = normalize(uFwd.add(uRight.mul(nd.x)).add(uUp.mul(nd.y))).toVar();
    const climbs: N = d.z.greaterThanEqual(0).toVar();
    const s: N = select(climbs, float(1), float(-1)).mul(max(abs(d.z), uLeast)).toVar();
    const flat: N = vec2(d.x, d.y).toVar();
    const toward: N = dot(d, uSun).toVar();
    const rayleigh: N = toward.mul(toward).add(1).mul(3 / (16 * Math.PI)).toVar();
    const light: N = vec3(0, 0, 0).toVar();
    const keep: N = vec3(1, 1, 1).toVar();
    const heightAt = (t: N): N => uZ.add(s.mul(t));
    const ends: N = clamp(select(climbs, uLow.add(uTall), uLow).sub(uZ).div(s), 0, FARTHEST_M).toVar();
    /** Clear air and haze from one distance to another, in layers that widen away from the eye. */
    const air = (from: N, to: N): void => {
      const long: N = max(to.sub(from), float(0)).toVar();
      If(long.greaterThan(1).and(keep.x.add(keep.y).add(keep.z).greaterThan(1e-3)), () => {
        Loop({ start: int(0), end: int(AIR_STEPS), type: "int", condition: "<" }, ({ i }: { i: N }) => {
          const [a, b]: [N, N] = [float(i).div(AIR_STEPS), float(i).add(1).div(AIR_STEPS)];
          const km: N = b.mul(b).sub(a.mul(a)).mul(long).div(1000).toVar();
          const z: N = heightAt(from.add(a.mul(a).add(b.mul(b)).mul(0.5).mul(long))).toVar();
          const taken: N = row(ROW.takes, z).xyz.toVar();
          const [gas, haze]: [N, N] = [row(ROW.gas, z).xyz.toVar(), row(ROW.haze, z).toVar()];
          const mean: N = row(ROW.above, z).xyz.add(row(ROW.below, z).xyz).div(2 * Math.PI);
          const gives: N = gas.add(haze.xyz).mul(mean).add(row(ROW.beam, z).xyz.mul(gas.mul(rayleigh).add(haze.xyz.mul(henyey(toward, haze.w))))).add(max(taken.sub(gas).sub(haze.xyz), vec3(0, 0, 0)).mul(row(ROW.black, z).xyz));
          const lets: N = exp(taken.mul(km).negate()).toVar();
          light.addAssign(keep.mul(gives).div(max(taken, vec3(1e-7, 1e-7, 1e-7))).mul(float(1).sub(lets)));
          keep.mulAssign(lets);
        });
      });
    };
    const gone: N = float(0).toVar();
    Loop({ start: int(0), end: int(DECKS), type: "int", condition: "<" }, ({ i }: { i: N }) => {
      If(i.lessThan(int(uDecks)), () => {
        const which: N = select(climbs, int(uDecks).sub(1).sub(i), i).toVar();
        const deck: N = uDeck.element(which).toVar();
        const [base, thick, cover, forward]: [N, N, N, N] = [deck.x, deck.y, deck.z, deck.w];
        const perM: N = uTakes.element(which).toVar();
        const albedo: N = uAlbedo.element(which).toVar();
        const ceiling: N = base.add(thick.mul(HEADS[1] + 0.1));
        // Where the look goes in and comes out.
        const [p, q]: [N, N] = [base.sub(uZ).div(s), ceiling.sub(uZ).div(s)];
        const into: N = max(min(p, q), gone).toVar();
        const out: N = min(max(p, q), float(FARTHEST_M)).toVar();
        If(out.greaterThan(into), () => {
          air(gone, into);
          const deckTop: N = base.add(thick).toVar();
          const glow = (z: N, overM: N, shadeM: N, open: N): N => {
            // Light from above as the kernel has it under so much of the deck, the star's under the cloud toward it, and what comes up.
            const top: N = max(z, deckTop).toVar();
            const mean: N = row(ROW.above, top.sub(overM)).xyz.mul(open).add(row(ROW.below, z).xyz).div(2 * Math.PI);
            return albedo.mul(mean.add(row(ROW.beam, top.sub(shadeM.mul(uDay))).xyz.mul(henyey(toward, forward)))).add(float(1).sub(albedo).mul(row(ROW.black, z).xyz));
          };
          const marchs: N = min(out.sub(into), max(thick.mul(FAR_THICKS).sub(into), float(0))).toVar();
          const at: N = into.toVar();
          const more: N = float(1).toVar();
          If(marchs.greaterThan(0), () => {
            const per: N = float(deckRepeats({ base_m: 0, top_m: 1000 }) * 1000).div(thick);
            const slid: N = vec2(0.37, 0.71).mul(float(which)).add(vec2(0.13, 0.29));
            const got = marchDeck(billows.tex, pattern, {
              d,
              sun: uSun,
              thick,
              start: into,
              path: marchs,
              place: (t) => ({ xy: uAt.xy.add(flat.mul(t)), up: heightAt(t).sub(base) }),
              roundAt: () => vec2(cover, perM.y.mul(thick).div(FILLS)),
              laid: (xy) => xy.mul(per).add(slid),
              per,
              pixel: uPixel,
              steps: uSteps,
              sunward: uSunward,
              turn: uTurn,
              // Crevices see less of the sky above them.
              light: ({ up, shadeM, overM, bumps }) => glow(base.add(up), overM, shadeM, mix(float(0.4), float(1.3), smoothstep(float(0.2), float(0.8), bumps))),
              air: (t, ds) => {
                const z: N = heightAt(t).toVar();
                const taken: N = row(ROW.takes, z).xyz.toVar();
                const lets: N = exp(taken.mul(ds).div(-1000)).toVar();
                return { lets, light: row(ROW.even, z).xyz.div(max(taken, vec3(1e-7, 1e-7, 1e-7))).mul(float(1).sub(lets)) };
              },
            });
            light.addAssign(keep.mul(got.light));
            keep.mulAssign(got.keep);
            at.assign(min(got.at, out));
            more.assign(select(at.lessThan(out.sub(1)), float(1), float(0)));
          });
          // Farther than its heads are worth making out, or out of looks: the deck at its mean for the rest.
          If(more.greaterThan(0), () => {
            const from: N = clamp(at, min(p, deckTop.sub(uZ).div(s)), max(p, deckTop.sub(uZ).div(s))).toVar();
            const to: N = min(max(p, deckTop.sub(uZ).div(s)), float(FARTHEST_M)).toVar();
            const ds: N = max(to.sub(from), float(0)).toVar();
            const takenKm: N = perM.mul(cover).mul(ds);
            // Seen about one depth in.
            const z: N = heightAt(from.add(min(ds.mul(0.5), float(0.7).div(max(perM.y.mul(cover), float(1e-7)))))).toVar();
            const lets: N = exp(takenKm.negate()).toVar();
            light.addAssign(keep.mul(glow(z, max(deckTop.sub(z), float(0)), max(deckTop.sub(z), float(0)).div(max(uDay, float(0.05))), float(1))).mul(float(1).sub(lets)));
            keep.mulAssign(lets);
          });
          // What was not marched still has its air to go through.
          gone.assign(select(more.greaterThan(0), min(at, out), out));
        });
      });
    });
    air(gone, ends);
    // Down past the end of the column: the light that comes up there. Up past it: the star.
    light.addAssign(select(climbs, vec3(0, 0, 0), keep.mul(row(ROW.below, uLow).xyz).div(Math.PI)));
    light.addAssign(select(climbs, keep.mul(uDisc as N), vec3(0, 0, 0)).mul(step(uSunCos, toward)));
    // The same shoulder `shown` gives (from-here.ts).
    const x: N = light.mul(Math.PI).toVar();
    const t: N = clamp(x.div(x.div(4).add(1)), 0, 1).toVar();
    return vec4(mix(pow(t, vec3(1 / 2.4, 1 / 2.4, 1 / 2.4)).mul(1.055).sub(0.055), t.mul(12.92), step(t, vec3(0.0031308, 0.0031308, 0.0031308))), 1);
  });

  const material = new MeshBasicNodeMaterial({ blending: NoBlending, depthTest: false, depthWrite: false });
  material.fragmentNode = seen() as unknown as Node<"vec4">;
  const quad = new QuadMesh(material);
  let star: Rgb = [0, 0, 0];

  return {
    column(fh, p_bar, mu0, exposure) {
      const lifts = exposure === "as-lit" ? 1 : longExposure(fh, p_bar, mu0);
      const t = columnTable(fh, mu0, lifts);
      for (let i = 0; i < t.data.length; i++) half[i] = DataUtils.toHalfFloat(t.data[i]!);
      columnTex.needsUpdate = true;
      uLow.value = t.low;
      uTall.value = t.high - t.low;
      uZ.value = levelAt(fh, p_bar).z_m;
      uDay.value = Math.max(0, mu0);
      const clouds = cloudDecks(fh).slice(0, DECKS);
      uDecks.value = clouds.length;
      clouds.forEach((d, i) => {
        decks[i]!.set(d.base_z_m, Math.max(1, d.top_z_m - d.base_z_m), d.cover, d.asymmetry);
        takes[i]!.fromArray(d.per_m);
        albedos[i]!.fromArray(d.albedo);
      });
      const among = clouds.some((d) => uZ.value > d.base_z_m && uZ.value < d.base_z_m + (d.top_z_m - d.base_z_m) * (HEADS[1] + 0.1));
      uLeast.value = among ? LEVEL_SINE : LEAST_SINE;
      star = mu0 > 0 ? (fh.star_rgb.map((v) => v * lifts) as Rgb) : [0, 0, 0];
    },
    draw(renderer, view, width, height, tier, look = 0) {
      const [fwd, right, up] = facing(view);
      const tall = Math.tan(view.fov / 2);
      (uFwd.value as Vector3).fromArray(fwd);
      (uRight.value as Vector3).fromArray(right).multiplyScalar((tall * width) / height);
      (uUp.value as Vector3).fromArray(up).multiplyScalar(tall);
      (uSun.value as Vector3).fromArray(view.sun);
      const r = Math.max(view.sun_radius, 0.002);
      uSunCos.value = Math.cos(r);
      uDisc.value.fromArray(star.map((v) => Math.min(BRIGHTEST, v / (Math.PI * r * r))));
      (uAt.value as Vector3).set(view.at?.[0] ?? 0, view.at?.[1] ?? 0, 0);
      uPixel.value = view.fov / height;
      uSteps.value = tier.steps;
      uSunward.value = tier.sunward;
      uTurn.value = (look * 0.6180339887) % 1;
      quad.render(renderer as never);
    },
    put: billows.put,
    dispose() {
      columnTex.dispose();
      pattern.tex.dispose();
      billows.tex.dispose();
      material.dispose();
    },
  };
}
