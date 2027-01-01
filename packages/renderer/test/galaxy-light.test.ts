import { test } from "node:test";
import assert from "node:assert/strict";
import { GALAXY_SHAPES, TELESCOPE, dustOrder, galaxyLightCloud, lightFacePicture, telescopeColour, type GalaxyDust } from "../src/galaxy-light.ts";
import { bare, buffersIn } from "../src/galaxy-light-worker.ts";
import { galaxyLightCloudOff, whole } from "../src/galaxy-light-runner.ts";
import { DWARF_LIGHTS } from "../src/strewn.ts";
import { STRANDS, STRAND_SIZE, strandAt, strandTile, strandsAt, throughStrands } from "../src/galaxy-strands.ts";
import type { GalaxyChart, GalaxyLight, GalaxyLightPart, LightPart } from "../../ui-contract/src/index.ts";

// Test data, not physics: a disc of rings with old and young light, a bulge, one torn satellite's stream, two
// log-spiral arms. Only the sums matter here: the emitters must carry exactly the light the kernel gave each part.
const part = (w: number, rgb: [number, number, number]): LightPart => ({
  seen_w: w,
  linear_srgb: rgb,
  bands: { visible: w, infrared: 2 * w, ultraviolet: 0.5 * w, xray: 1e-6 * w, radio: 1e-9 * w },
  star_formation_kg_s: 0,
  stars_msun: 1e9,
  gas_msun: 1e8,
});
const edges = [0.2, 0.5, 1, 1.6, 2.4, 3.4, 4.6, 6, 7.6, 9.4, 11.4, 13.6, 16];
const rings: GalaxyLightPart[] = edges.slice(0, -1).map((e, i) => ({
  part: "ring",
  index: i,
  inner_kpc: e,
  outer_kpc: edges[i + 1]!,
  tau_v: 0.3,
  metal_ratio: 1,
  old: part(1e35 * Math.exp(-e / 3), [1, 0.8, 0.6]),
  young: part(2e34 * Math.exp(-e / 5), [0.6, 0.8, 1]),
}));
const bulge: GalaxyLightPart = { part: "bulge", half_kpc: 1, light: part(5e35, [1, 0.75, 0.5]) };
const stream: GalaxyLightPart = {
  part: "remains",
  from: "sat",
  kind: "stream",
  stars_msun: 3e8,
  per_msun: part(1e26, [1, 0.8, 0.6]),
  blobs: [
    [20, 0, 2, 1, 1, 1, 0, 0, 0, 1e8],
    [22, 5, 3, 1, 1, 1, 0, 0, 0, 2e8],
  ],
};
const sat: GalaxyLightPart = { part: "satellite", address: "sat2", at_kpc: [60, -20, 10], half_kpc: 0.8, dark_msun: 1e9, velocity_kms: [0, 0, 0], stars_kept: 1, light: part(3e33, [1, 0.85, 0.7]) };
const light = (marks: unknown[] = []) => ({ light: { at_s: 4.35e17, children: [...rings, bulge, stream, sat], shape_kpc: { disc_scale: 3, outer: 16, bulge_half: 1 } } as unknown as GalaxyLight, marks });
const spiral = (off: number) => Array.from({ length: 80 }, (_, i) => [1.5 * Math.exp(0.035 * i), off + 0.12 * i] as [number, number]);
const chartOf = (marks: unknown[]) =>
  ({ key: "test", halo: "test", arms: [spiral(0), spiral(Math.PI)], arm_contrast: 0.6, disc_kpc: 3, barred: false, at_gyr: 13.8, assembly: { marks } }) as unknown as GalaxyChart;

const sum = (a: Float64Array) => a.reduce((s, v) => s + v, 0);
const partsIn = (band: "visible" | "infrared") => {
  const k = band === "visible" ? 683 : 1;
  const ringSum = rings.reduce((s, r) => (r.part === "ring" ? s + (band === "visible" ? r.old.seen_w + r.young.seen_w : r.old.bands.infrared + r.young.bands.infrared) : s), 0);
  const b = band === "visible" ? 5e35 : 1e36;
  const st = (band === "visible" ? 1e26 : 2e26) * 3e8;
  return { disc: k * ringSum, bulge: k * b, remains: k * st, satellites: k * (band === "visible" ? 3e33 : 6e33) };
};

test("the emitters carry exactly the light of the kernel's parts, in each band", () => {
  for (const band of ["visible", "infrared"] as const) {
    const c = galaxyLightCloud(chartOf([]), light().light, band);
    const want = partsIn(band);
    const total = want.disc + want.bulge + want.remains + want.satellites;
    assert.ok(Math.abs(sum(c.lum) / total - 1) < 1e-9, `${band}: ${sum(c.lum)} vs ${total}`);
    assert.ok(Math.abs(c.shares.bulge - want.bulge / total) < 1e-9);
    assert.ok(Math.abs(c.shares.remains - want.remains / total) < 1e-9);
    assert.ok(Math.abs(c.shares.satellites - want.satellites / total) < 1e-9);
    assert.ok(c.reach_kpc > 22, "the stream reaches past the disc");
  }
});

test("the same chart and light give the same emitters", () => {
  const a = galaxyLightCloud(chartOf([]), light().light);
  const b = galaxyLightCloud(chartOf([]), light().light);
  assert.deepEqual(a.at, b.at);
  assert.deepEqual(a.rgb, b.rgb);
});

test("young clusters are as wide as real ones, and those still in their dust are nebulae many times wider", () => {
  const c = galaxyLightCloud(chartOf([]), light().light);
  const wide = (plain: boolean, look: number) => {
    const k = c.soft!.glow[look]!;
    assert.equal(k.plain, plain);
    return [...k.wide].filter((w) => w > 0).sort((a, b) => a - b);
  };
  const [veils, clusters] = [wide(false, 2), wide(true, 3)];
  // Half the light within 1.18 widths (Brown and Gnedin 2021: most about 3 pc, few past 10).
  const half = (w: number[], q: number) => 1.1774e3 * w[Math.floor(q * (w.length - 1))]!;
  assert.ok(Math.abs(half(clusters, 0.5) - 3) < 0.3, `middling ${half(clusters, 0.5)} pc`);
  assert.ok(half(clusters, 1) < 12, `widest ${half(clusters, 1)} pc`);
  assert.ok(half(veils, 0.5) > 3 * half(clusters, 0.5));
});

test("light too faint for one cluster or knot is a smooth patch, and does not ask for a cluster's room", () => {
  // A rim ring a millionth as bright as the disc: less than one cluster's worth.
  const l = light().light;
  const rim = { ...rings.at(-1)!, index: rings.length, inner_kpc: 16, outer_kpc: 20, young: part(2e28, [0.6, 0.8, 1]) } as GalaxyLightPart;
  const c = galaxyLightCloud(chartOf([]), { ...l, children: [...l.children, rim] } as unknown as GalaxyLight);
  const [knots, veils, clusters] = [1, 2, 3].map((k) => [...c.soft!.glow[k]!.wide]);
  // The widest real ones are nebulae of tens of parsecs; a patch of the rim is over a kiloparsec wide.
  for (const [name, wide] of Object.entries({ knots, veils, clusters })) assert.ok(Math.max(...wide!) < 0.3, `${name}: ${Math.max(...wide!)} kpc`);
});

const DUST = { visible: [0.85, 1, 1.32], infrared: 0.12, ultraviolet: 1.6 } as const;
const dusty = () => {
  const l = light().light;
  return { ...l, dust: DUST } as unknown as GalaxyLight;
};
/** The V depth of the whole dust layer straight down at a place, added up from the clouds as the GPU draws them. */
const depthAt = (d: GalaxyDust, x: number, y: number, c = 1): number => {
  let t = 0;
  for (let i = 0; i < d.sigma.length; i++) {
    const [xx, yy, xy] = [d.shape[6 * i]!, d.shape[6 * i + 1]!, d.shape[6 * i + 3]!];
    const det = xx * yy - xy * xy;
    const dx = x - d.at[3 * i]!;
    const dy = y - d.at[3 * i + 1]!;
    const q = (yy * dx * dx - 2 * xy * dx * dy + xx * dy * dy) / det;
    if (q < 18) t += ((d.depth[3 * i + c]! * d.sigma[i]! ** 2) / Math.sqrt(det)) * Math.exp(-0.5 * q);
  }
  return t;
};

test("the dark clouds hold exactly the rings' dust, and take back the light the disc was lifted by", () => {
  const plain = galaxyLightCloud(chartOf([]), light().light);
  assert.equal(plain.dust, null, "a node that says nothing of dust has no dark clouds");
  const c = galaxyLightCloud(chartOf([]), dusty());
  const d = c.dust!;
  const whole = rings.reduce((s, r) => (r.part === "ring" ? s + r.tau_v * Math.PI * (r.outer_kpc ** 2 - r.inner_kpc ** 2) : s), 0);
  assert.ok(Math.abs(sum(d.area) / whole - 1) < 1e-9, `${sum(d.area)} kpc² of depth, the rings have ${whole}`);
  // Half the disc's light lies behind the dust: what is left of each channel is what the kernel gave.
  for (const k of [0, 2]) {
    let seen = 0;
    let given = 0;
    for (let i = 0; i < c.sigma.length; i++) {
      if (c.rgb[3 * i + k] === plain.rgb[3 * i + k]) continue; // The bulge and what lies outside the disc.
      const a = c.sigma[i]! ** 2;
      seen += c.rgb[3 * i + k]! * a * 0.5 * (1 + throughStrands(depthAt(d, c.at[3 * i]!, c.at[3 * i + 1]!, k)));
      given += plain.rgb[3 * i + k]! * a;
    }
    assert.ok(given > 0 && Math.abs(seen / given - 1) < 0.02, `channel ${k}: seen ${seen / given} of the kernel's light`);
  }
  assert.ok(d.depth[2]! > d.depth[0]!, "blue goes before red");
});

test("a disc laid in the worker is the page's own, and leaves the worker able to lay the next", async () => {
  const lay = () => galaxyLightCloud(chartOf([]), dusty(), "visible", { telescope: true });
  // Across and back as a message goes: copied, its buffers moved and not left behind.
  const cross = () => {
    const out = bare(lay());
    const got = whole(structuredClone(out, { transfer: [...buffersIn(out)] as ArrayBuffer[] }));
    assert.equal(out.at.length, 0, "moved, not copied");
    return got;
  };
  assert.deepEqual(cross(), lay());
  const second = cross();
  assert.deepEqual(second, lay(), "the shared tile is still the worker's own after the first went");
  assert.equal(second.dust!.grain.tile.bytes, strandTile().bytes, "the one tile, so the graphics card keeps one texture");
  assert.deepEqual(await galaxyLightCloudOff(chartOf([]), dusty(), "visible", { telescope: true }), lay(), "with no worker it is laid here");
});

test("a dark lane lies inside each arm, and clear disc between the clouds", () => {
  const d = galaxyLightCloud(chartOf([]), dusty()).dust!;
  const beside = (f: number) => {
    let t = 0;
    let n = 0;
    for (const arm of [spiral(0), spiral(Math.PI)])
      for (const [r, phi] of arm) {
        if (r < 3 || r > 10) continue;
        const q = r + f * GALAXY_SHAPES.lane_rd * 3;
        t += depthAt(d, q * Math.cos(phi), q * Math.sin(phi));
        n++;
      }
    return t / n;
  };
  const lane = beside(-1);
  const out = beside(1);
  assert.ok(lane > 0.6, `the lane is twice the ring's even depth of 0.3 or more: ${lane}`);
  assert.ok(lane > 2 * out, `inside the crest ${lane}, outside it ${out}`);
  const between: number[] = [];
  for (let i = 0; i < 300; i++) between.push(depthAt(d, 6 * Math.cos(i * 0.0209), 6 * Math.sin(i * 0.0209)));
  between.sort((a, b) => a - b);
  assert.ok(between[90]! < 0.1, `a third of the way round is nearly clear: ${between[90]}`);
  assert.ok(between[285]! > 0.8, `and the darkest clouds are dark: ${between[285]}`);
});

test("the dust's threads move dust and never make it, lie along the arms and meet themselves round the disc", () => {
  const { bytes, spread } = strandTile();
  assert.equal(strandTile().bytes, bytes, "made once, one tile for every cloud");
  const mean = (bytes.reduce((s, v) => s + v, 0) / bytes.length) * (STRANDS.top / 255);
  assert.ok(Math.abs(mean - 1) < 2e-3, `the tile's mean is ${mean}`);
  assert.ok(Math.abs(spread.reduce((s, v) => s + v, 0) / spread.length - 1) < 2e-3);
  assert.ok(spread[15]! > 3 && spread[0]! < 0.4, `dark threads and clear gaps: ${spread}`);
  // A gathered cloud lets more light by than an even one of the same dust.
  assert.ok(throughStrands(1) > Math.exp(-1) * 1.1 && throughStrands(0) === 1);
  // No seam: across the tile's own edge its dots differ no more than inside it.
  const step = (a: number, b: number) => {
    let t = 0;
    for (let j = 0; j < STRAND_SIZE; j++) t += Math.abs(bytes[j * STRAND_SIZE + a]! - bytes[j * STRAND_SIZE + b]!);
    return t / STRAND_SIZE;
  };
  let inside = 0;
  for (let i = 0; i < 64; i++) inside += step(8 * i, 8 * i + 1) / 64;
  assert.ok(step(STRAND_SIZE - 1, 0) < 1.6 * inside, `${step(STRAND_SIZE - 1, 0)} over the edge, ${inside} inside`);
  // Round the back of the disc, where the angle jumps, the threads do not.
  const pitch = 0.2;
  for (const r of [2, 5, 9]) assert.ok(Math.abs(strandsAt(-r, 1e-7, pitch) - strandsAt(-r, -1e-7, pitch)) < 1e-3, `at ${r}`);
  // Along a crest (r grows as e^(pitch φ)) only the tile's first axis moves.
  const p = strandAt(3 * Math.cos(0.4), 3 * Math.sin(0.4), pitch);
  const r2 = 3 * Math.exp(pitch * 0.5);
  const q = strandAt(r2 * Math.cos(0.9), r2 * Math.sin(0.9), pitch);
  assert.ok(Math.abs(q[1] - p[1]) < 1e-9 && Math.abs(q[0] - p[0]) > 0.3);
});

test("young stars are in clusters and lit gas in separate knots, bright ones few and faint ones many", () => {
  const glowing = rings.map((r) => (r.part === "ring" ? { ...r, glow: { ionising_per_s: 1e52, power_w: r.young.seen_w, seen_w: 0.1 * r.young.seen_w, linear_srgb: [1, 0.03, 0.22] as [number, number, number], lines: [] } } : r));
  const c = galaxyLightCloud(chartOf([]), { ...light().light, children: [...glowing, bulge] } as GalaxyLight);
  // The knots: round compact emitters in the glow's own red (the spread glow is flat and far wider).
  const compact = (i: number) => c.shape[6 * i] === c.shape[6 * i + 2] && c.sigma[i]! < 0.06 * 3;
  const knots: number[] = [];
  let glow = 0;
  for (let i = 0; i < c.lum.length; i++) {
    if (!(c.rgb[3 * i]! > 10 * c.rgb[3 * i + 1]!)) continue;
    glow += c.lum[i]!;
    if (compact(i)) knots.push(c.lum[i]!);
  }
  const held = knots.reduce((s, v) => s + v, 0);
  assert.ok(knots.length > 2000, `${knots.length} knots`);
  assert.ok(Math.abs(held / glow - GALAXY_SHAPES.glow_knots) < 1e-6, `knots hold ${held / glow} of the glow`);
  knots.sort((a, b) => b - a);
  const top = knots.slice(0, Math.round(knots.length / 20)).reduce((s, v) => s + v, 0) / held;
  assert.ok(top > 0.25, `the brightest twentieth holds ${top}`);
  // Near the arms, not spread over the disc evenly.
  const crest = [spiral(0), spiral(Math.PI)].flat().map(([r, a]) => [r * Math.cos(a), r * Math.sin(a)]);
  let near = 0;
  let all = 0;
  for (let i = 0; i < c.lum.length; i++) {
    const [x, y] = [c.at[3 * i]!, c.at[3 * i + 1]!];
    if (!compact(i) || Math.hypot(x, y) < 5 || Math.hypot(x, y) > 11) continue;
    all += c.lum[i]!;
    if (crest.some(([a, b]) => Math.hypot(a! - x, b! - y) < 0.3 * 3)) near += c.lum[i]!;
  }
  assert.ok(near / all > 0.5, `${near / all} of the small sources' light is by a crest`);
});

test("telescope colours change the picture and never the light the meter reads", () => {
  const lit = { ...dusty(), children: rings.map((r) => (r.part === "ring" ? { ...r, glow: { ionising_per_s: 1e52, power_w: r.young.seen_w, seen_w: 0.02 * r.young.seen_w, linear_srgb: [1, 0.03, 0.22] as [number, number, number], lines: [] } } : r)) } as GalaxyLight;
  const eye = galaxyLightCloud(chartOf([]), lit);
  const tel = galaxyLightCloud(chartOf([]), lit, "visible", { telescope: true });
  assert.deepEqual(tel.lum, eye.lum);
  assert.deepEqual(tel.at, eye.at);
  let checked = 0;
  for (let i = 0; i < eye.lum.length; i++) {
    if (!(eye.rgb[3 * i]! > 10 * eye.rgb[3 * i + 1]!)) continue;
    assert.ok(Math.abs(tel.rgb[3 * i + 1]! / eye.rgb[3 * i + 1]! / TELESCOPE.line - 1) < 0.02, "the hydrogen line stands its filter's ratio stronger");
    checked++;
  }
  assert.ok(checked > 1000);
  // Warm light warmer, hot light bluer, sunlight white, brightness kept.
  const y = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  const old = telescopeColour([1, 0.7, 0.45]);
  const hot = telescopeColour([0.6, 0.75, 1]);
  const sun = telescopeColour([1, 0.9, TELESCOPE.white]);
  assert.ok(old[0] / old[2] > 1 / 0.45 && hot[2] / hot[0] > 1 / 0.6);
  for (const v of sun) assert.ok(Math.abs(v - 1) < 1e-9);
  for (const v of [old, hot, sun]) assert.ok(Math.abs(y(v) - 1) < 1e-9);
  assert.ok(tel.dust!.depth[0]! / tel.dust!.depth[1]! < eye.dust!.depth[0]! / eye.dust!.depth[1]!, "dust reddens more across wider filters");
  // Other bands are one filter already.
  assert.deepEqual(galaxyLightCloud(chartOf([]), lit, "infrared", { telescope: true }).rgb, galaxyLightCloud(chartOf([]), lit, "infrared").rgb);
});

test("light and dust are put in order along a way every line of sight runs against", () => {
  for (const [eye, forward] of [
    [[0, 0, 40], [0, 0, -1]],
    [[30, 0, 20], [-0.83, 0, -0.55]],
    [[40, 0, 0], [-1, 0, 0]],
    [[0, -5, -30], [0, 0.16, 0.99]],
  ] as [[number, number, number], [number, number, number]][]) {
    const o = dustOrder(eye, forward, 3);
    assert.ok(Math.abs(Math.hypot(...o.toward) - 1) < 1e-9 && o.half > 0);
    assert.ok(o.toward[0] * forward[0] + o.toward[1] * forward[1] + o.toward[2] * forward[2] < -0.2, `from ${eye}: toward ${o.toward}`);
  }
});

test("a disturbed history makes the outer disc ragged but keeps its light", () => {
  const calm = galaxyLightCloud(chartOf([]), light().light);
  const marks = [{ kind: "lopsided", began_gyr: 13, fades_gyr: 0, strength: 0.8, caused_by: "sat", shape: {} }];
  const hit = galaxyLightCloud(chartOf(marks), light().light);
  assert.ok(Math.abs(sum(hit.lum) / sum(calm.lum) - 1) < 1e-9);
  // The outer disc's light, summed in sectors as wide as the rag's own size, moves round the disc against the calm
  // disc's own sectors (taken as the ratio, so the arms' own pattern, which both share, cancels).
  const sectors = (c: ReturnType<typeof galaxyLightCloud>) => {
    const v = new Array<number>(12).fill(0);
    for (let i = 0; i < c.lum.length; i++) {
      const x = c.at[3 * i]!;
      const y = c.at[3 * i + 1]!;
      const r = Math.hypot(x, y);
      if (r > 10 && r < 16) v[Math.floor(((Math.atan2(y, x) + Math.PI) / (2 * Math.PI)) * 12) % 12]! += c.lum[i]!;
    }
    return v;
  };
  const spread = (a: number[], b: number[]) => {
    const q = a.map((x, i) => x / b[i]!);
    const m = q.reduce((s, x) => s + x, 0) / q.length;
    return Math.sqrt(q.reduce((s, x) => s + (x - m) ** 2, 0) / q.length) / m;
  };
  const still = sectors(calm);
  assert.ok(spread(sectors(hit), still) > 0.15, `${spread(sectors(hit), still)}`);
  assert.ok(spread(sectors(galaxyLightCloud(chartOf([]), light().light)), still) < 1e-9);
});

test("the face picture is brightest at the middle and black far out", () => {
  const c = galaxyLightCloud(chartOf([]), light().light);
  const w = 64;
  const p = lightFacePicture(c, w, 20);
  const at = (x: number, y: number) => p[(y * w + x) * 4]! + p[(y * w + x) * 4 + 1]! + p[(y * w + x) * 4 + 2]!;
  assert.ok(at(32, 32) > at(32 + 20, 32));
  assert.equal(at(0, 0), 0);
});

test("each ring's gas glow adds exactly its light where the young stars lie, in visible only, and turns them pink", () => {
  const glow = (w: number) => ({ ionising_per_s: 1e52, power_w: 12 * w, seen_w: w, linear_srgb: [1, 0, 0.03] as [number, number, number], lines: [] });
  const glowing = rings.map((r) => (r.part === "ring" ? { ...r, glow: glow(0.1 * r.young.seen_w) } : r));
  const lit = { ...light().light, children: [...glowing, bulge, stream, sat] } as GalaxyLight;
  const plain = galaxyLightCloud(chartOf([]), light().light);
  const pink = galaxyLightCloud(chartOf([]), lit);
  const added = 683 * rings.reduce((s, r) => (r.part === "ring" ? s + 0.1 * r.young.seen_w : s), 0);
  assert.ok(Math.abs(sum(pink.lum) - sum(plain.lum) - added) < 1e-9 * sum(pink.lum), "the glow's lumens, exactly");
  assert.ok(Math.abs(pink.shares.glow - added / sum(pink.lum)) < 1e-9);
  assert.equal(plain.shares.glow, 0);
  // Redder: the whole cloud's red over green, by lumens, rises.
  const redness = (c: typeof pink) => {
    let r = 0;
    let g = 0;
    for (let i = 0; i < c.lum.length; i++) {
      const y = 0.2126 * c.rgb[3 * i]! + 0.7152 * c.rgb[3 * i + 1]! + 0.0722 * c.rgb[3 * i + 2]! || 1;
      r += (c.lum[i]! * c.rgb[3 * i]!) / y;
      g += (c.lum[i]! * c.rgb[3 * i + 1]!) / y;
    }
    return r / g;
  };
  assert.ok(redness(pink) > redness(plain) * 1.01, `${redness(pink)} vs ${redness(plain)}`);
  // Infrared ignores it.
  assert.ok(Math.abs(sum(galaxyLightCloud(chartOf([]), lit, "infrared").lum) / sum(galaxyLightCloud(chartOf([]), light().light, "infrared").lum) - 1) < 1e-12);
});

test("a disc's light falls off with height as a thin bright middle and faint wings, not as one bell's slab", () => {
  const c = galaxyLightCloud(chartOf([]), light().light);
  // The old light between the crests: the light's own height profile, summed over the emitters on the disc's plane.
  let all = 0;
  let var2 = 0;
  let var4 = 0;
  for (let i = 0; i < c.lum.length; i++) {
    const r = Math.hypot(c.at[3 * i]!, c.at[3 * i + 1]!);
    if (!(r > 2 && r < 16) || c.at[3 * i + 2] !== 0) continue;
    const v = c.shape[6 * i + 2]!;
    all += c.lum[i]!;
    var2 += c.lum[i]! * v;
    var4 += c.lum[i]! * 3 * v * v;
  }
  // A bell's kurtosis is 3 and a falling exponential's is 6 (its far wings are cut short here).
  const kurtosis = var4 / all / (var2 / all) ** 2;
  assert.ok(kurtosis > 3.8 && kurtosis < 6.5, `kurtosis ${kurtosis}`);
});

test("a heated galaxy keeps its thin disc and has a faint thick one through it, so the bulge stands out edge on", () => {
  const chart = { ...chartOf([{ kind: "thick_disc", caused_by: "sat", began_gyr: 5, strength: 0.4, fades_gyr: null, shape: {} }]), now: { stars: 1.3e10, bulge: 3e9 } } as unknown as GalaxyChart;
  chart.assembly!.thick_disc_msun = 4e9;
  const c = galaxyLightCloud(chart, light().light);
  // The disc's light at a height over that at its middle, away from the bulge.
  const at = (z: number) => {
    let s = 0;
    for (let i = 0; i < c.lum.length; i++) {
      const r = Math.hypot(c.at[3 * i]!, c.at[3 * i + 1]!);
      if (r > 2 && r < 16 && c.at[3 * i + 2] === 0) s += (c.lum[i]! * Math.exp((-0.5 * z * z) / c.shape[6 * i + 2]!)) / Math.sqrt(c.shape[6 * i + 2]!);
    }
    return s;
  };
  // Six parts in ten fall off by e in 0.3 kpc and four in 0.9 (young light aside): little is left a kiloparsec up, but at
  // two it is the thick disc's. One disc of the mean height has more at one and next to nothing at two.
  const up = at(1) / at(0);
  assert.ok(up > 0.03 && up < 0.11, `${up} of the light a kiloparsec up`);
  assert.ok(at(1) / at(2) < 7, `the thick disc falls slowly up there: ${at(1) / at(2)}`);
  // Seen edge on from any side it is smooth: a few thick parts strewn among the thin stood up alone as lumps.
  const high: number[] = [];
  for (let k = 0; k < 24; k++) {
    const phi = (2 * Math.PI * k) / 24;
    const [x, y] = [6 * Math.cos(phi), 6 * Math.sin(phi)];
    let v = 0;
    for (let i = 0; i < c.lum.length; i++) {
      const r = Math.hypot(c.at[3 * i]!, c.at[3 * i + 1]!);
      const [xx, yy, zz, xy] = c.shape.subarray(6 * i, 6 * i + 4) as unknown as [number, number, number, number];
      if (!(r > 2 && r < 16) || c.at[3 * i + 2] !== 0) continue;
      const det = xx * yy - xy * xy;
      const [dx, dy] = [x - c.at[3 * i]!, y - c.at[3 * i + 1]!];
      v += (c.lum[i]! * Math.exp(-0.5 * ((yy * dx * dx - 2 * xy * dx * dy + xx * dy * dy) / det + (1.5 * 1.5) / zz))) / Math.sqrt(det * zz);
    }
    high.push(v);
  }
  const uneven = Math.max(...high) / Math.min(...high);
  assert.ok(uneven < 1.5, `${uneven} times as bright in one place as another, a kiloparsec and a half up`);
});

test("the companions and streams stand apart from the galaxy's own light, and stars mixed all round stay with it", () => {
  const chart = chartOf([]);
  const with_ = (kids: GalaxyLightPart[]) => galaxyLightCloud(chart, { ...light().light, children: kids } as GalaxyLight, "visible");
  const alone = with_([...rings, bulge]);
  const c = with_([...rings, sat, stream, bulge]);
  assert.equal(c.own, alone.sigma.length);
  assert.deepEqual(c.apart, [{ kind: "dwarfs", from: c.own, to: c.own + DWARF_LIGHTS }, { kind: "streams", from: c.own + DWARF_LIGHTS, to: c.own + DWARF_LIGHTS + 2 }]);
  assert.ok(Math.abs(sum(c.lum.subarray(c.own, c.own + DWARF_LIGHTS)) / (683 * 3e33) - 1) < 1e-9, "the dwarf's light");
  assert.ok(Math.abs(sum(c.lum.subarray(c.own + DWARF_LIGHTS)) / (683 * 1e26 * 3e8) - 1) < 1e-9, "the stream's light");
  const mixed = with_([...rings, bulge, { ...stream, kind: "mixed remains" } as GalaxyLightPart]);
  assert.deepEqual(mixed.apart, []);
  assert.equal(mixed.own, mixed.sigma.length);
});

test("a companion lies as the axis the kernel turns it about has it, a disc or a dwarf", () => {
  const n = [0.6, 0, 0.8];
  for (const seen_w of [3e33, 3e34]) {
    const it = { ...sat, spin: n, light: part(seen_w, [1, 0.85, 0.7]) } as GalaxyLightPart;
    const c = galaxyLightCloud(chartOf([]), { ...light().light, children: [...rings, it, bulge] } as GalaxyLight, "visible");
    const from = c.apart[0]!.from;
    // How far its light spreads along that axis, and along one across it.
    const wide = (a: readonly number[]) => {
      let [w, all] = [0, 0];
      for (let i = from; i < c.apart[0]!.to; i++) {
        const [xx, yy, zz, xy, xz, yz] = c.shape.subarray(6 * i, 6 * i + 6) as unknown as [number, number, number, number, number, number];
        const off = [0, 1, 2].reduce((t, k) => t + (c.at[3 * i + k]! - [60, -20, 10][k]!) * a[k]!, 0);
        w += c.lum[i]! * (off * off + xx * a[0]! ** 2 + yy * a[1]! ** 2 + zz * a[2]! ** 2 + 2 * (xy * a[0]! * a[1]! + xz * a[0]! * a[2]! + yz * a[1]! * a[2]!));
        all += c.lum[i]!;
      }
      return Math.sqrt(w / all);
    };
    const [thick, across] = [wide(n), Math.min(wide([0, 1, 0]), wide([0.8, 0, -0.6]))];
    assert.ok(thick < 0.75 * across, `${c.apart[0]!.kind}: ${thick} through, ${across} across`);
  }
});

test("a barred galaxy with no arms keeps its bar, laid the way the kernel says (GA1)", () => {
  const chart = { ...chartOf([]), arms: [], arm_contrast: 0, barred: true };
  // How far the light inside 3 kpc reaches along the bar's way over across it: 1 when round.
  const stretch = (c: GalaxyChart) => {
    const got = galaxyLightCloud(c, { ...light().light, children: rings } as GalaxyLight, "visible");
    const [ux, uy] = [Math.cos(0.7), Math.sin(0.7)];
    let along = 0;
    let across = 0;
    for (let i = 0; i < got.lum.length; i++) {
      const [x, y] = [got.at[3 * i]!, got.at[3 * i + 1]!];
      if (Math.hypot(x, y) > 3) continue;
      along += got.lum[i]! * (x * ux + y * uy) ** 2;
      across += got.lum[i]! * (x * uy - y * ux) ** 2;
    }
    return along / across;
  };
  const barred = stretch({ ...chart, bar_half_kpc: 3, bar_angle_deg: (0.7 * 180) / Math.PI } as GalaxyChart);
  const round = stretch({ ...chart, barred: false, bar_half_kpc: null, bar_angle_deg: null } as GalaxyChart);
  assert.ok(barred > 1.5 && round < 1.2 && round > 0.8, `barred ${barred.toFixed(2)}, round ${round.toFixed(2)}`);
});

test("a bar clears the dust from its reach but for lanes on its leading sides, and none is lost (GA2)", () => {
  const dusty = { ...light().light, dust: DUST } as unknown as GalaxyLight;
  const plain = { ...chartOf([]), arms: [], arm_contrast: 0 } as GalaxyChart;
  const bar = { ...plain, barred: true, bar_half_kpc: 4, bar_angle_deg: 0 } as GalaxyChart;
  const read = (c: GalaxyChart) => {
    const d = galaxyLightCloud(c, dusty, "visible").dust!;
    let [all, inside, leading, trailing] = [0, 0, 0, 0];
    for (let i = 0; i < d.area.length; i++) {
      const [x, y, a] = [d.at[3 * i]!, d.at[3 * i + 1]!, d.area[i]!];
      all += a;
      if (Math.hypot(x, y) > 3.4) continue;
      inside += a;
      if (Math.abs(x) < 1 || Math.abs(y) > 0.8) continue;
      // The disc turns towards -φ, so the leading side is below the bar on the right and above it on the left.
      if (x * y < 0) leading += a;
      else trailing += a;
    }
    return { all, inside, leading, trailing };
  };
  const [a, b] = [read(plain), read(bar)];
  assert.ok(Math.abs(b.all / a.all - 1) < 1e-9, "the dust is moved, not made");
  assert.ok(b.inside < 0.3 * a.inside, `${b.inside} of ${a.inside} left inside`);
  assert.ok(b.leading > 3 * b.trailing, `leading ${b.leading}, trailing ${b.trailing}`);
});

test("a bulge is smooth: its light falls evenly from the middle out, with no edge (GA2)", () => {
  const S = GALAXY_SHAPES;
  assert.ok(Math.abs(S.bulge_shares.reduce((s, v) => s + v, 0) - 1) < 1e-9);
  // Its brightness against de Vaucouleurs' law from a twentieth to eight half-light radii: within a sixth all the way.
  const got = (r: number) => S.bulge_sigmas.reduce((s, w, i) => s + (S.bulge_shares[i]! / (2 * Math.PI * w * w)) * Math.exp(-0.5 * (r / w) ** 2), 0);
  const ratio = [0.05, 0.1, 0.2, 0.4, 0.7, 1, 1.5, 2, 3, 4, 6, 8].map((r) => got(r) / Math.exp(-7.669 * (r ** 0.25 - 1)));
  assert.ok(Math.max(...ratio) / Math.min(...ratio) < 1.17, ratio.map((v) => (v / ratio[5]!).toFixed(2)).join(" "));
});

test("a splash's ring gathers the disc's light into a ring and empties the middle, none lost (GE3b)", () => {
  const ring = { kind: "ring", caused_by: "x", began_gyr: 13.75, strength: 0.8, fades_gyr: 0.3, shape: { r_kpc: 1 } };
  const plain = { ...chartOf([]), arms: [], arm_contrast: 0 } as GalaxyChart;
  const hit = { ...chartOf([ring]), arms: [], arm_contrast: 0 } as GalaxyChart;
  const read = (c: GalaxyChart) => {
    const got = galaxyLightCloud(c, { ...light().light, children: rings } as GalaxyLight, "visible");
    let [all, middle, hoop] = [0, 0, 0];
    for (let i = 0; i < got.lum.length; i++) {
      const r = Math.hypot(got.at[3 * i]!, got.at[3 * i + 1]!);
      all += got.lum[i]!;
      if (r < 2.4) middle += got.lum[i]!;
      if (r > 3.4 && r < 4.6) hoop += got.lum[i]!;
    }
    return { all, middle, hoop };
  };
  // 70 km/s for 50 million years puts it 3.6 kpc from where it began, about 4.2 kpc out.
  const [a, b] = [read(plain), read(hit)];
  assert.ok(Math.abs(b.all / a.all - 1) < 1e-9, "the disc's light is carried, not made");
  assert.ok(b.hoop > 1.8 * a.hoop, `ring ${(b.hoop / a.hoop).toFixed(2)}`);
  assert.ok(b.middle < 0.8 * a.middle, `middle ${(b.middle / a.middle).toFixed(2)}`);
});

test("laid in its own turning frame a disc is the same disc: turned back, its arms and bar are where they were", () => {
  const today = { ...chartOf([]), barred: true, bar_angle_deg: 30 } as unknown as GalaxyChart;
  const by = -2.1;
  const then = { ...today, bar_angle_deg: 30 + (by * 180) / Math.PI, arms: today.arms.map((a) => a.map(([r, phi]) => [r, phi + by])) } as unknown as GalaxyChart;
  const [a, b] = [galaxyLightCloud(today, light().light), galaxyLightCloud(then, light().light, "visible", { turned: by })];
  assert.ok(a.at.length > 1000);
  assert.equal(a.at.length, b.at.length);
  for (let i = 0; i < a.at.length; i++) assert.ok(Math.abs(a.at[i]! - b.at[i]!) < 1e-5 && Math.abs(a.rgb[i]! / b.rgb[i]! - 1) < 1e-3, `emitter ${Math.floor(i / 3)}`);
});

test("an arm is never darker than the disc beside it, and arms too faint to see leave no gaps between them: the disc goes smoothly into the one without arms", () => {
  const at = (arm_contrast: number) => galaxyLightCloud({ ...chartOf([]), arm_contrast, ...(arm_contrast ? {} : { arms: [] }) } as unknown as GalaxyChart, light().light);
  const [none, faint, clear] = [at(0), at(0.01), at(0.4)];
  // The light round the disc in 48 parts, unwound along the arms.
  const round = (x: typeof none) => {
    const bins = new Float64Array(48);
    for (let i = 0; i < x.own; i++) {
      const [px, py] = [x.at[3 * i]!, x.at[3 * i + 1]!];
      const r = Math.hypot(px, py);
      if (r < 3 || r > 9) continue;
      const arm = spiral(0).reduce((a, b) => (Math.abs(b[0]! - r) < Math.abs(a[0]! - r) ? b : a))[1]!;
      bins[Math.floor((((Math.atan2(py, px) - arm) / Math.PI + 8) % 1) * 48)]! += x.lum[i]!;
    }
    return bins.map((v) => v / sum(bins));
  };
  const off = (x: typeof none) => sum(round(x).map((v, i) => Math.abs(v - round(none)[i]!)));
  assert.ok(off(faint) < off(clear) / 6, `${off(faint)} ${off(clear)}`);
  // Against the disc without arms, the crest's own part and the ones beside it never lose light, however faint the arm.
  for (const c of [0.03, 0.064, 0.1, 0.2, 0.4, 0.6]) {
    const [some, plain] = [round(at(c)), round(none)];
    const over = [46, 47, 0, 1].map((i) => some[i]! / plain[i]!);
    assert.ok(sum(over) / 4 > 1, `${c}: ${over}`);
  }
});

test("two sets of arms, the disc's own and those a passing companion raised, each have their own share of the light", () => {
  const sets = (own: number, raised: number) => {
    // Two arms of its own along 0 and 180 degrees, two raised ones across them; straight, so each sector has one arm.
    const line = (phi: number) => Array.from({ length: 97 }, (_, i): [number, number] => [1 + i / 8, phi]);
    const chart = { ...chartOf([]), arms: [0, Math.PI, Math.PI / 2, -Math.PI / 2].map(line), arm_contrast: own + raised, arm_strengths: [own, own, raised, raised] } as unknown as GalaxyChart;
    const c = galaxyLightCloud(chart, light().light);
    const [a, b] = [0, 0].map((_, k) => {
      let v = 0;
      // Outside the bulge, whose light lies at the middle.
      for (let i = 0; i < c.own; i++) if (Math.hypot(c.at[3 * i]!, c.at[3 * i + 1]!) > 1 && Math.abs(Math.cos(2 * Math.atan2(c.at[3 * i + 1]!, c.at[3 * i]!)) - (k ? -1 : 1)) < 0.1) v += c.lum[i]!;
      return v;
    });
    return a! / b!;
  };
  const even = sets(0.3, 0.3);
  assert.ok(even > 0.8 && even < 1.25, `${even}`);
  assert.ok(sets(0.5, 0.1) > 1.4 * even);
  assert.ok(sets(0.1, 0.5) < even / 1.4);
});

test("a disc whose thinnest gas lies sixty scale lengths out costs no more than a few times one that stops at eight", () => {
  const many = (rd: number) => galaxyLightCloud({ ...chartOf([]), disc_kpc: rd } as GalaxyChart, light().light).own;
  // The same rings out to 16 kpc, under discs of 2 and of a quarter of a kiloparsec.
  const [usual, far] = [many(2), many(0.25)];
  assert.ok(far < 6 * usual, `${far} parts against ${usual}`);
});
