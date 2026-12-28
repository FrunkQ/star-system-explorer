// The air's look-up tables (VP-A3, Hillaire 2020): straight up the air lets through e^-τ of the zenith depth, a ray
// into the ground lets nothing through, and light scattered many times is bluer than red and grows with the air.
import { test } from "node:test";
import assert from "node:assert/strict";
import { airLuts, airShapeOf, cloudSpan, heightInAir, opaqueEnd, readMultiple, readTransmittance, shapedRay, shellSpan, stepShare, TOP_H } from "../src/air-luts.ts";
import { NUM } from "../src/ladder-noise.ts";

// Earth-like: Rayleigh at the ground per metre at 680, 550 and 440 nm (Bucholtz 1995 order), 8.5 km scale height.
const EARTH = airShapeOf({ rayleigh_m: [5.8e-6, 13.5e-6, 33.1e-6], scale_height_m: 8500 }, 6.371e6);
const out = [0, 0, 0];

test("straight up, the air lets through e^-(β H) of the light; into the ground, none", () => {
  const l = airLuts(EARTH, 16, 8);
  assert.ok(Math.abs(l.top - (1 + TOP_H * EARTH.scale_height)) < 1e-12);
  readTransmittance(l, 0, 1, out);
  for (let c = 0; c < 3; c++) {
    const want = Math.exp(-EARTH.beta[c]! * EARTH.scale_height * (1 - Math.exp(-TOP_H)));
    assert.ok(Math.abs(out[c]! - want) < 0.003, `channel ${c}: ${out[c]} vs ${want}`);
  }
  // Blue is dimmed most.
  assert.ok(out[2]! < out[1]! && out[1]! < out[0]!);
  readTransmittance(l, 0, -0.5, out);
  assert.deepEqual(out.map((x) => Math.round(x * 1e6)), [0, 0, 0]);
  // At the top looking up, nothing in the way.
  readTransmittance(l, l.top - 1, 1, out);
  assert.ok(out.every((x) => x > 0.999), out.join(" "));
});

test("the air's shell marches the true sphere, not its mesh's facets: no march through a giant (issue 1236)", () => {
  // A Jupiter-like air: scale height 27 km on a 71,492 km radius, so the shell's top is 0.4% above the ground. Its mesh
  // at 32 segments (the governor's or a small disc's) has facets whose middles sag 1% inside the sphere, below the
  // ground. Marched from the fragment, those facets went through the planet at ground density and drew black.
  const top = 1 + TOP_H * (27 / 71492);
  const N = 32;
  const cam = [0.3, -0.2, -40];
  const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const vert = (i: number, j: number) => {
    const lon = (2 * Math.PI * i) / N;
    const lat = Math.PI / 2 - (Math.PI * j) / (N / 2);
    return [top * Math.cos(lat) * Math.cos(lon), top * Math.cos(lat) * Math.sin(lon), top * Math.sin(lat)];
  };
  let checked = 0;
  let belowGround = 0;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N / 2; j++) {
      // The middle of one facet of the mesh, as the GPU interpolates it.
      const q = [vert(i, j), vert(i + 1, j), vert(i, j + 1), vert(i + 1, j + 1)];
      const o = [0, 1, 2].map((k) => (q[0]![k]! + q[1]![k]! + q[2]![k]! + q[3]![k]!) / 4);
      const toO = o.map((v, k) => v - cam[k]!);
      const camBack = Math.hypot(...toO);
      const d = toO.map((v) => v / camBack);
      if (dot(o, d) > 0) continue; // a back face: not drawn
      if (dot(o, o) < 1) belowGround++;
      const { tIn, tEnd } = shellSpan(NUM, dot(o, d), dot(o, o), camBack, top);
      // The same ray from the camera: into the sphere of the top, out of it or into the ground.
      const cb = dot(cam, d);
      const cc = dot(cam, cam);
      const enter = -cb - Math.sqrt(cb * cb - (cc - top * top));
      const leave = -cb + Math.sqrt(cb * cb - (cc - top * top));
      const g = cb * cb - (cc - 1);
      const end = g >= 0 ? Math.min(leave, -cb - Math.sqrt(g)) : leave;
      assert.ok(Math.abs(tEnd - tIn - (end - enter)) < 1e-6, `facet ${i},${j}: path ${tEnd - tIn} in the air, want ${end - enter}`);
      // Every step of the march is in the air, never under the ground.
      for (const f of [0.01, 0.5, 0.99]) {
        const t = tIn + f * (tEnd - tIn);
        const r = Math.hypot(...o.map((v, k) => v + d[k]! * t));
        assert.ok(r >= 1 - 1e-9 && r <= top + 1e-9, `facet ${i},${j}: a step at radius ${r}`);
      }
      checked++;
    }
  assert.ok(checked > 100 && belowGround > 50, `${checked} facets checked, ${belowGround} of them under the ground`);
  // A camera inside the air (a close-up) starts the march at itself.
  const inside = shellSpan(NUM, -0.5, 1.001 * 1.001, 0.0005, 1.004);
  assert.ok(Math.abs(inside.tIn + 0.0005) < 1e-12, `from the camera: ${inside.tIn}`);
});

test("light scattered many times is blue, grows with thicker air, and is none in the shadow's depth", () => {
  const thin = airLuts({ beta: EARTH.beta.map((b) => b / 10) as [number, number, number], scale_height: EARTH.scale_height }, 32, 12);
  const thick = airLuts(EARTH, 32, 12);
  readMultiple(thick, 0, 1, out);
  const [r, , b] = out;
  assert.ok(b! > r! * 1.5, `blue ${b} red ${r}`);
  // Hillaire 2020 fig. 6: a few per cent of the sun's light at the ground in blue.
  assert.ok(b! > 0.005 && b! < 0.1, `blue ψ_ms ${b}`);
  const earth = b!;
  readMultiple(thin, 0, 1, out);
  assert.ok(out[2]! < earth / 2, `thin ${out[2]} thick ${earth}`);
  // The sun well below the horizon at the ground: almost nothing.
  readMultiple(thick, 0, -0.9, out);
  assert.ok(out[2]! < earth / 50, `night ${out[2]}`);
});

test("a thin air for its world's size gives finite tables: no NaN from marching into the ground (15 Dec 2026)", () => {
  // An imported V3 world: 1.03 bar on a 6,913 km radius, scale height 6.8 km (0.00098 radii). The ground row's downward
  // directions were marched into the world, the density there grew as exp(depth / H) until it overflowed, the
  // multiple-scattering row went NaN, and True drew the whole lit disc black. Earth (0.0013) sat just above the edge.
  for (const scale_height of [0.0005, 0.00098, 0.0013]) {
    const l = airLuts({ beta: EARTH.beta, scale_height }, 64, 20);
    const bad = [...l.multiple, ...l.transmittance].filter((x) => !Number.isFinite(x)).length;
    assert.equal(bad, 0, `scale height ${scale_height}: ${bad} entries not finite`);
    readMultiple(l, 0, 1, out);
    assert.ok(out[2]! > 0.001 && out[2]! < 0.1, `ground blue ψ_ms ${out[2]} at scale height ${scale_height}`);
  }
});


test("a flattened giant's air follows its shape: no step under the bulging ground, none above the air (issue 1236)", () => {
  // Jupiter: flattening 0.0649, drawn with its volume kept (true-shape.ts flattenScale), so its equator stands 2.3%
  // beyond the mean radius, far above a round air's top (0.4% up). The shell wears the same stretch, turned to a
  // tilted pole, and marches where the drawn globe is the unit sphere.
  const f = 0.0649;
  const a = Math.cbrt(1 / (1 - f));
  const axis = [a, a, a * (1 - f)];
  const top = 1 + TOP_H * (27 / 71492);
  assert.ok(axis[0]! > top, "the drawn equator is above a round air's top");
  // The globe's turn: its pole tipped 30 degrees about x. Columns are its own axes in the world.
  const c = Math.cos(Math.PI / 6);
  const s = Math.sin(Math.PI / 6);
  const toWorld = (v: number[]) => [v[0]!, c * v[1]! - s * v[2]!, s * v[1]! + c * v[2]!];
  const toGlobe = (v: number[]) => [v[0]!, c * v[1]! + s * v[2]!, -s * v[1]! + c * v[2]!];
  const N = 64;
  const cam = [0.4, 0.3, -12];
  const dot = (p: number[], q: number[]) => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!;
  // The shell's mesh vertex in the world: the unit globe's, stretched by axis times top, turned.
  const vert = (i: number, j: number) => {
    const lon = (2 * Math.PI * i) / N;
    const lat = Math.PI / 2 - (Math.PI * j) / (N / 2);
    return toWorld([top * axis[0]! * Math.cos(lat) * Math.cos(lon), top * axis[1]! * Math.cos(lat) * Math.sin(lon), top * axis[2]! * Math.sin(lat)]);
  };
  // Height over the drawn ground in the globe's own stretched space (1 = the ground), for a world point.
  const shaped = (p: number[]) => Math.hypot(...toGlobe(p).map((v, k) => v / axis[k]!));
  let checked = 0;
  let throughBulge = 0;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N / 2; j++) {
      const q = [vert(i, j), vert(i + 1, j), vert(i, j + 1), vert(i + 1, j + 1)];
      const o = [0, 1, 2].map((k) => (q[0]![k]! + q[1]![k]! + q[2]![k]! + q[3]![k]!) / 4);
      const toO = o.map((v, k) => v - cam[k]!);
      const camBack = Math.hypot(...toO);
      const d = toO.map((v) => v / camBack);
      const nrm = toWorld(toGlobe(o).map((v, k) => v / (axis[k]! * axis[k]!)));
      if (dot(nrm, d) > 0) continue; // a back face: not drawn
      const ray = shapedRay(NUM, toGlobe(o) as [number, number, number], toGlobe(d) as [number, number, number], axis.map((x) => 1 / x) as [number, number, number]);
      const { tIn, tEnd } = shellSpan(NUM, dot(ray.o, ray.d), dot(ray.o, ray.o), camBack * ray.k, top);
      // The round march's way: the same fragment against round spheres. Count rays it took under the drawn ground.
      const old = shellSpan(NUM, dot(o, d), dot(o, o), camBack, top);
      for (const fr of [0.01, 0.5, 0.99]) if (shaped(o.map((v, k) => v + d[k]! * (old.tIn + fr * (old.tEnd - old.tIn)))) < 1 - 1e-6) throughBulge++;
      for (const fr of [0.01, 0.5, 0.99]) {
        const t = tIn + fr * (tEnd - tIn);
        // Back to the world: a step of t in the shaped space is t / k along the true ray.
        const h = shaped(o.map((v, k) => v + (d[k]! * t) / ray.k));
        assert.ok(h >= 1 - 1e-9 && h <= top + 1e-9, `facet ${i},${j}: a step at shaped radius ${h}`);
      }
      checked++;
    }
  assert.ok(checked > 500, `${checked} facets checked`);
  assert.ok(throughBulge > 50, `a round shell marched under the drawn ground on ${throughBulge} steps`);
  // A round world is unchanged: the shaped ray is the ray itself.
  const same = shapedRay(NUM, [0.1, 0.2, -1], [0, 0.6, 0.8], [1, 1, 1]);
  assert.deepEqual([same.k, ...same.d], [1, 0, 0.6, 0.8]);
});

test("a very thick air marches without rings: each step counted exactly, the march ends where nothing behind shows (issue 1236)", () => {
  // Keofry, the reporter's 65,000 bar giant: Rayleigh at the ground 5.9e5 per radius in green, scale height 5.9e-4 of
  // its radius. The light each height gives is the sun's straight down to it (scattering albedo 1), so the true
  // colour of a ray is one integral; the shader's sixteen steps must come close to it across the whole disc.
  const beta = 5.94e5, H = 5.9e-4, top = 1 + TOP_H * H, cam = 40;
  const src = (h: number) => Math.exp(-beta * H * (Math.exp(-h / H) - Math.exp(-TOP_H)));
  const march = (o: number[], d: number[], tIn: number, tEnd: number, n: number, rule: "midpoint" | "shader") => {
    if (rule === "shader") tEnd = opaqueEnd(NUM, o[0]! * d[0]! + o[1]! * d[1]! + o[2]! * d[2]!, o[0]! ** 2 + o[1]! ** 2 + o[2]! ** 2, tIn, tEnd, beta, H);
    const ds = Math.max(tEnd - tIn, 0) / n;
    let tau = 0, sum = 0;
    for (let i = 0; i < n; i++) {
      const t = tIn + (i + 0.5) * ds;
      const h = Math.max(Math.hypot(o[0]! + d[0]! * t, o[1]! + d[1]! * t, o[2]! + d[2]! * t) - 1, 0);
      const ext = beta * Math.exp(-h / H);
      // The old rule dimmed a step by half its own depth; the shader's counts the step's light exactly.
      sum += rule === "midpoint" ? Math.exp(-(tau + (ext * ds) / 2)) * ext * ds * src(h) : Math.exp(-tau) * ext * stepShare(NUM, ext, ds) * src(h);
      tau += ext * ds;
    }
    return sum;
  };
  let worstOld = 0, worstNew = 0;
  for (let p = 0; p < 1.006; p += 0.002) {
    const len = Math.hypot(p, cam), d = [p / len, 0, cam / len], o0 = [0, 0, -cam];
    const b0 = o0[2]! * d[2]!, disc = b0 * b0 - (cam * cam - top * top);
    if (disc < 0) continue;
    const t0 = -b0 - Math.sqrt(disc), o = o0.map((v, k) => v + d[k]! * t0);
    const span = shellSpan(NUM, o[0]! * d[0]! + o[1]! * d[1]! + o[2]! * d[2]!, o[0]! ** 2 + o[1]! ** 2 + o[2]! ** 2, t0, top);
    const truth = march(o, d, span.tIn, span.tEnd, 100000, "shader");
    worstOld = Math.max(worstOld, Math.abs(march(o, d, span.tIn, span.tEnd, 16, "midpoint") - truth));
    worstNew = Math.max(worstNew, Math.abs(march(o, d, span.tIn, span.tEnd, 16, "shader") - truth));
  }
  assert.ok(worstOld > 0.1, `the old rule banded (worst ${worstOld.toFixed(3)}): the test can see the fault`);
  assert.ok(worstNew < 0.02, `sixteen steps come within 0.02 of the true colour everywhere on the disc (worst ${worstNew.toFixed(4)})`);
  // A thin air never reaches the opaque depth, so its march is not cut.
  assert.equal(opaqueEnd(NUM, -1, 4, 0, 1.5, 0.15, 1.3e-3), 1.5);
});

test("under the Body screen's flat (orthographic) camera the air's ground is the globe's own disc (issue 1236, fourth report)", async () => {
  const { readFileSync } = await import("node:fs");
  // Kappa Beashykis f II: a moon's air ten scale heights tall reaches 1.44 of its radius. The Body screen looks at its
  // globe straight on from three radii out with an orthographic camera, so every ray runs along -z.
  const top = 1.437, centre = [0, 0, -3];
  const groundEdge = (flat: boolean) => {
    // The screen radius (in globe radii) where the march stops meeting the ground, scanning out along x.
    for (let x = 0; x < top; x += 0.001) {
      const zf = Math.sqrt(top * top - x * x); // the shell's front face at this screen point
      const world = [x + centre[0]!, centre[1]!, zf + centre[2]!];
      const len = Math.hypot(world[0]!, world[1]!, world[2]!);
      const d = flat ? [0, 0, -1] : world.map((v) => v / len);
      const o = [x, 0, zf];
      const b = o[0]! * d[0]! + o[1]! * d[1]! + o[2]! * d[2]!, oo = x * x + zf * zf;
      const { tEnd } = shellSpan(NUM, b, oo, flat ? 1e6 : len, top);
      if (tEnd > 1e8 || Math.abs(oo + 2 * b * tEnd + tEnd * tEnd - 1) > 1e-6) return x;
    }
    return top;
  };
  assert.ok(Math.abs(groundEdge(true) - 1) < 0.002, `flat rays meet the ground out to its own edge (${groundEdge(true).toFixed(3)})`);
  assert.ok(groundEdge(false) < 0.9, `rays spread from the origin miss it well inside: the old slid, shrunken disc (${groundEdge(false).toFixed(3)})`);
  // And the drawing tells the shell when its camera is flat.
  assert.match(readFileSync(new URL("../src/gpu.ts", import.meta.url), "utf8"), /sh\.set\([^\n]*o\.ortho \? o\.forward : null\)/);
  assert.match(readFileSync(new URL("../src/gpu-air-shell.ts", import.meta.url), "utf8"), /normalize\(mix\(normalize\(positionWorld\), uLook, uFlat\)\)/);
});

test("a cloud is seen through the air above it alone, by the share of the air that is there (OB1)", () => {
  const H = 8500;
  const share = Array.from({ length: 90 }, (_, i) => Math.exp((-i * 1000) / H));
  const even = { ...EARTH, above: { step_m: 1000, share } };
  // Evenly thinning air: a top stands where it is, in radii.
  assert.ok(Math.abs(heightInAir(even, 8000) - 8000 / 6.371e6) < 1e-6);
  // Air counted from the clouds up (Venus): a top the air starts at stands on its ground, one below it no lower.
  const from = { ...EARTH, above: { step_m: 1000, share: share.map((x) => x / share[8]!) } };
  assert.ok(Math.abs(heightInAir(from, 8000)) < 1e-9);
  assert.equal(heightInAir(from, 3000), 0);
  // No word on the air above: under all of it, as before.
  assert.equal(heightInAir(EARTH, 8000), 0);
  // Straight down from 400 km the way to the top is shorter than to the ground by its height; past the edge it ends at the ray's lowest point.
  const top = 1 + TOP_H * EARTH.scale_height;
  const r = 1 + 4e5 / 6.371e6;
  const low = 1 + heightInAir(even, 8000);
  const down = cloudSpan(NUM, -r, r * r, 0, top, low);
  assert.ok(Math.abs(down.tEnd - (r - low)) < 1e-9 && Math.abs(down.tIn - (r - top)) < 1e-9);
  const past = cloudSpan(NUM, -r * 0.2, r * r, 0, top, low);
  assert.ok(past.tEnd >= past.tIn && Math.abs(past.tEnd - r * 0.2) < 1e-9);
});
