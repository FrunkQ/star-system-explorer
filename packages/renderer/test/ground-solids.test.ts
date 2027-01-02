// True 3D pieces joined to the drawn ground (GU10): cave passages as holes, walls and floors one can stand on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { caveSolids, cavesWithin, follow, followGround, followTops, groundMaterialMesh, heapAt, heapLevel, holesNear, inHole, openingView, standAt } from "../src/ground-solids.ts";

// Flat ground at 100 m. A passage running east: roofed, then a fallen stretch (a trench), then roofed to a blind end,
// with a shaft down at its first node. Its roof is 6 m thick over a 24 m passage.
const ground = (_x: number, _y: number) => 100;
const survey = {
  passages: [
    {
      id: "lava-tube@0.1.2.1",
      kind: "lava-tube",
      nodes: [
        { x_m: 0, y_m: 0, ground_m: 100, floor_m: 70 },
        { x_m: 200, y_m: 0, ground_m: 100, floor_m: 70 },
        { x_m: 300, y_m: 0, ground_m: 100, floor_m: 70 },
        { x_m: 500, y_m: 0, ground_m: 100, floor_m: 70 },
      ],
      segments: [
        { from: 0, to: 1, width_m: 20, height_m: 24, roofed: true },
        { from: 1, to: 2, width_m: 20, height_m: 24, roofed: false },
        { from: 2, to: 3, width_m: 20, height_m: 24, roofed: true },
      ],
      openings: [
        { kind: "sinkhole", form: "shaft", node: 0, to_node: 0, width_m: 20 },
        { kind: "skylight", form: "trench", node: 1, to_node: 2, width_m: 20 },
      ],
    },
  ],
};
const [cave] = caveSolids(survey, ground, () => [0.2, 0.2, 0.2], 1.7e6);

test("openings take the ground away exactly, and only there", () => {
  assert.ok(cave);
  assert.equal(cave.id, "lava-tube@0.1.2.1");
  const holed = (x: number, y: number) => cave.holes.some((h) => inHole(h, x, y));
  assert.ok(holed(250, 0), "the fallen stretch");
  assert.ok(holed(250, 9.5) && !holed(250, 10.5), "to the passage's own width");
  assert.ok(holed(0, 0), "the shaft");
  assert.ok(!holed(100, 0) && !holed(400, 0), "the roof stands over the rest");
  assert.ok(holesNear([cave], 250, 0, 1)[0] && inHole(holesNear([cave], 250, 0, 1)[0]!, 250, 0), "nearest first");
});

// Rubble from the fallen roof (6 m of rock over 20 m, swollen by half as it broke) heaped at tan 35° in the cut.
const TAN35 = Math.sqrt(0.49029059656570206);
const heapMid = 70 + heapLevel(1.5 * 6 * 20, 10, TAN35, 30) + 10 * TAN35;

test("the walk drops in at an opening onto the fallen roof's rubble, follows the floor under the roof, and is stopped by rock", () => {
  assert.ok(Math.abs(standAt([cave], 250, 0, 100, 100) - heapMid) < 1e-9, "through the opening onto the rubble");
  assert.ok(heapMid > 80 && heapMid < 85, `the rubble heaps ${heapMid - 70} m over the floor`);
  assert.ok(standAt([cave], 203, 0, 100, 100) < 73, "it slopes down to the mouth, so the passage under the roof stays open");
  assert.equal(standAt([cave], 201, 0, 100, 100), 100, "on the ground over the roof's arched edge, beside the mouth");
  assert.equal(standAt([cave], 201, 0, 70, 100), 70, "under that edge, on the passage's floor");
  assert.equal(standAt([cave], 400, 0, 100, 100), 100, "on the ground over the roof");
  assert.equal(standAt([cave], 400, 0, 70, 100), 70, "inside under the roof");
  assert.equal(standAt([cave], 400, 30, 70, 100), 100, "beside the passage is rock: only the ground over it");
});

test("the surfaces face inward and are lit by the openings", () => {
  const p = cave.mesh.positions;
  const ix = cave.mesh.indices;
  assert.ok(ix.length > 0 && ix.length % 3 === 0);
  // Every rubble triangle (all three corners inside the cut's walls and below the rim) faces up.
  let floors = 0;
  for (let t = 0; t < ix.length; t += 3) {
    const [a, b, c] = [ix[t]!, ix[t + 1]!, ix[t + 2]!];
    const z = (k: number) => p[k * 3 + 2]!;
    // Below the arch's springing (70 + 0.6 × 24 m): the roof's underside over the mouths faces down, as it should.
    const inCut = (k: number) => p[k * 3]! > 201 && p[k * 3]! < 299 && Math.abs(p[k * 3 + 1]!) < 9.99 && z(k) < 84;
    if (!inCut(a) || !inCut(b) || !inCut(c)) continue;
    const e1 = [p[b * 3]! - p[a * 3]!, p[b * 3 + 1]! - p[a * 3 + 1]!];
    const e2 = [p[c * 3]! - p[a * 3]!, p[c * 3 + 1]! - p[a * 3 + 1]!];
    const nz = e1[0]! * e2[1]! - e1[1]! * e2[0]!;
    if (Math.abs(nz) < 1e-6) continue;
    assert.ok(nz > 0, "the rubble faces up into the cut");
    floors++;
  }
  assert.ok(floors > 10);
  // Deep inside, far from any opening, less daylight is scattered in than at an opening; no roofed rock sees the sun,
  // and the open cut's rock is marked open to it.
  const cv = cave.mesh.cave;
  const sd = cave.mesh.caveSide;
  let dark = 1;
  let lit = 0;
  let roofed = 0;
  let open = 0;
  for (let k = 0; k < p.length / 3; k++) {
    const x = p[k * 3]!;
    if (Math.abs(x - 450) < 15) dark = Math.min(dark, cv[k * 4 + 3]!);
    if (Math.abs(x - 250) < 11) lit = Math.max(lit, cv[k * 4 + 3]!);
    if (x > 400 && x < 500) roofed += sd[k * 3 + 2] === 2 ? 1 : 0;
    if (x > 205 && x < 295) open += sd[k * 3 + 2] === 1 ? 1 : 0;
  }
  assert.ok(lit > 4 * dark, `${lit} ${dark}`);
  assert.ok(roofed > 0 && open > 0, `roofed ${roofed} open ${open}`);
  // The rubble knows its place in the cross-section, for the sun's test: where across (its own place, within the
  // 10 m half-width) and how far below the rim (100 m here).
  let floorSeen = 0;
  for (let k = 0; k < p.length / 3; k++) {
    if (!(p[k * 3]! > 205 && p[k * 3]! < 295 && Math.abs(p[k * 3 + 1]!) < 9.99 && p[k * 3 + 2]! < 95)) continue;
    assert.ok(Math.abs(cv[k * 4]! - p[k * 3 + 1]!) < 1e-4 && cv[k * 4 + 1] === 10, `across ${cv[k * 4]} half ${cv[k * 4 + 1]}`);
    assert.ok(Math.abs(cv[k * 4 + 2]! - (100 - p[k * 3 + 2]!)) < 0.05, `depth ${cv[k * 4 + 2]} (the mesh follows the world's curve)`);
    floorSeen++;
  }
  assert.ok(floorSeen > 20);
});

test("a passage rising to the ground opens there (a mouth), with no hole where rock is thick", () => {
  const mouth = {
    passages: [
      {
        id: "solution-cave@1.13.4.4",
        kind: "solution-cave",
        nodes: [
          { x_m: 0, y_m: 0, ground_m: 100, floor_m: 60 },
          { x_m: 200, y_m: 0, ground_m: 90, floor_m: 55 },
          { x_m: 260, y_m: 0, ground_m: 54, floor_m: 54 },
        ],
        segments: [
          { from: 0, to: 1, width_m: 8, height_m: 8, roofed: true },
          { from: 1, to: 2, width_m: 8, height_m: 8, roofed: true },
        ],
        openings: [{ kind: "spring", form: "portal", node: 2, to_node: 2, width_m: 8 }],
      },
    ],
  };
  // The ground falls toward the spring as the nodes say.
  const g = (x: number) => (x <= 200 ? 100 - x / 20 : 90 - ((x - 200) * 36) / 60);
  const [s] = caveSolids(mouth, (x) => g(x), () => [0.4, 0.4, 0.4], 6.4e6);
  assert.ok(s);
  assert.ok(s.holes.some((h) => inHole(h, 255, 0)), "open where its roof rises out of the ground");
  assert.ok(!s.holes.some((h) => inHole(h, 100, 0)), "under thick rock it stays a passage");
  // Walking out of the mouth onto the ground beyond is a step, not a climb.
  const inside = standAt([s], 255, 0, 54.2, g(255));
  assert.ok(Math.abs(standAt([s], 262, 0, inside, g(262)) - g(262)) < 1e-9 && g(262) - inside < 1.5);
});

test("a passage hangs from the drawn ground whatever datum the kernel's heights use", () => {
  // The kernel says ground 2100 m and floor 2070 m; the drawn frame has the ground at 100 m.
  const shifted = { passages: survey.passages.map((p) => ({ ...p, nodes: p.nodes.map((n) => ({ ...n, ground_m: n.ground_m + 2000, floor_m: n.floor_m + 2000 })) })) };
  const [moved] = caveSolids(shifted, ground, () => [0.2, 0.2, 0.2], 1.7e6);
  assert.ok(moved);
  assert.ok(Math.abs(standAt([moved], 250, 0, 100, 100) - heapMid) < 1e-9, "30 m down, as the kernel says, under the drawn ground");
  assert.equal(standAt([moved], 400, 0, 70, 100), 70, "and its floor under the roof");
});

test("the ground's hole grid lists, in every cell, each hole that reaches it, and little else", async () => {
  const { holeGridOf } = await import("../src/gpu-ground.ts");
  const holes = [...cave.holes, { ax: 2000, ay: 1500, bx: 2000, by: 1500, half: 5 }];
  const { box, cells, list } = holeGridOf(holes);
  const [x0, y0, x1, y1] = box;
  const listed = (x: number, y: number) => {
    const c = Math.floor(((y - y0) / (y1 - y0)) * 512) * 512 + Math.floor(((x - x0) / (x1 - x0)) * 512);
    return list.slice(cells[c * 2]!, cells[c * 2]! + cells[c * 2 + 1]!);
  };
  // Every hole is listed wherever it takes the ground away, however many holes there are (no nearest few).
  for (const [x, y] of [[250, 0], [250, 9.9], [0, 0], [2000, 1500], [2004, 1500]] as const) {
    const here = listed(x, y);
    assert.ok(here.some((n) => inHole(holes[n]!, x, y)), `listed at ${x},${y}`);
  }
  assert.ok(!listed(1000, 800).length && !listed(400, 600).length, "nothing far from any hole");
  let set = 0;
  for (let k = 0; k < 512 * 512; k++) set += cells[k * 2 + 1]! > 0 ? 1 : 0;
  assert.ok(set < 0.05 * 512 * 512, `a small share of the cells list a hole (${set})`);
  // Many holes, far apart: each still listed where it is.
  const many = Array.from({ length: 600 }, (_, k) => ({ ax: (k % 30) * 300, ay: Math.floor(k / 30) * 300, bx: (k % 30) * 300 + 40, by: Math.floor(k / 30) * 300, half: 20 }));
  const g = holeGridOf(many);
  const at = (x: number, y: number) => {
    const c = Math.floor(((y - g.box[1]) / (g.box[3] - g.box[1])) * 512) * 512 + Math.floor(((x - g.box[0]) / (g.box[2] - g.box[0])) * 512);
    return g.list.slice(g.cells[c * 2]!, g.cells[c * 2]! + g.cells[c * 2 + 1]!);
  };
  for (const k of [0, 47, 48, 299, 599]) assert.ok(at(many[k]!.ax + 20, many[k]!.ay).includes(k), `hole ${k}`);
  assert.deepEqual(holeGridOf([]).box, [0, 0, -1, -1]);
});

test("a wide pit's ground is open right across: its holes fit the list the ground's shader reads", async () => {
  const { holeGridOf } = await import("../src/gpu-ground.ts");
  // The Moon's pit chain at 2.745 N, 52.810 W, as it was drawn on 2 Jan 2027: its northern half stayed roofed.
  const at = [-146, -292, -439, -577, -716, -852, -860, -868, -877, -885, -894, -902, -911, -919];
  const holes = at.slice(1).map((x, k) => ({ ax: at[k]! + 0.01, ay: 0, bx: x, by: 0, half: 90 }));
  const { cells, list } = holeGridOf([...holes, ...holes]);
  let asked = 0;
  for (let k = 0; k < 512 * 512; k++) {
    asked += cells[k * 2 + 1]!;
    assert.ok(cells[k * 2]! + cells[k * 2 + 1]! <= 512 * 512, "no cell's holes lie past the list's room");
  }
  assert.ok(asked > 512 * 512, "listed cell by cell they would not fit");
  assert.ok(list.length < 1000, `each set is listed once (${list.length})`);
});

test("where an open cut widens, rock closes the step between its walls (no slit to the ground beyond)", () => {
  const [w] = caveSolids(
    {
      passages: [
        {
          id: "lava-tube@0.1.2.2",
          kind: "lava-tube",
          nodes: [
            { x_m: 0, y_m: 0, ground_m: 100, floor_m: 70 },
            { x_m: 100, y_m: 0, ground_m: 100, floor_m: 70 },
            { x_m: 200, y_m: 0, ground_m: 100, floor_m: 70 },
          ],
          segments: [
            { from: 0, to: 1, width_m: 20, height_m: 12, roofed: false },
            { from: 1, to: 2, width_m: 30, height_m: 12, roofed: false },
          ],
        },
      ],
    },
    ground,
    () => [0.2, 0.2, 0.2],
    1.7e6,
  );
  assert.ok(w);
  const p = w.mesh.positions;
  // Triangles in the joint's plane spanning the step on each side (from 10 to 15 m out).
  const ix = w.mesh.indices;
  for (const side of [-1, 1]) {
    let faces = 0;
    for (let t = 0; t < ix.length; t += 3) {
      const v = [ix[t]!, ix[t + 1]!, ix[t + 2]!];
      if (!v.every((k) => Math.abs(p[k * 3]! - 100) < 1e-6 && side * p[k * 3 + 1]! > 9.99)) continue;
      if (v.some((k) => Math.abs(side * p[k * 3 + 1]! - 15) < 1e-6)) faces++;
    }
    assert.ok(faces >= 2, `the step on side ${side} is closed (${faces} triangles)`);
  }
});

test("the rubble holds the fallen roof's swollen area, heaped at its angle of repose and never over its cap", () => {
  const across = (e: number, cap: number) => {
    let a = 0;
    for (let i = 0; i < 20000; i++) a += heapAt({ e, cap, taper: Infinity }, TAN35, 10, -10 + (i + 0.5) * (20 / 20000)) * (20 / 20000);
    return a;
  };
  for (const area of [10, 70, 180, 400]) assert.ok(Math.abs(across(heapLevel(area, 10, TAN35, 30), 30) - area) < 0.01 * area, `area ${area}`);
  assert.equal(heapLevel(5000, 10, TAN35, 30), 30, "more than fills the cut: level with the broken edge");
  assert.ok(heapLevel(0, 10, TAN35, 30) <= -10 * TAN35 + 1e-9, "none: no rubble");
});

// The same passage with a 3 m loose layer over its rock, resting at tan 35°.
const LOOSE = 3;
const [loose] = caveSolids(survey, ground, () => [0.2, 0.2, 0.2], 1.7e6, () => ({ depth_m: LOOSE, tan: TAN35 }));

test("a loose layer slumps back from the cut's broken edge to the ground at its angle of repose", () => {
  assert.ok(loose);
  const rim = LOOSE / TAN35;
  const holed = (x: number, y: number) => loose.holes.some((h) => inHole(h, x, y));
  assert.ok(holed(250, 10 + rim - 0.1) && !holed(250, 10 + rim + 0.1), "the ground is cut out to the rim");
  // Half way up the slumped slope one stands half way between the rock's edge and the ground.
  assert.ok(Math.abs(standAt([loose], 250, 10 + rim / 2, 100, 100) - (100 - LOOSE / 2)) < 1e-9);
  // The walls end at the rock's broken edge, 3 m down; nothing in the cut rises over the ground.
  const p = loose.mesh.positions;
  let top = -Infinity;
  for (let k = 0; k < p.length / 3; k++) if (p[k * 3]! > 205 && p[k * 3]! < 295) top = Math.max(top, p[k * 3 + 2]!);
  assert.ok(top <= 100 + 1e-3, `highest ${top}`);
  // The slumped slope is open sky to the sun's test (across 0, no depth) and faces up.
  const cv = loose.mesh.cave;
  let rimSeen = 0;
  for (let k = 0; k < p.length / 3; k++)
    if (p[k * 3]! > 205 && p[k * 3]! < 295 && Math.abs(Math.abs(p[k * 3 + 1]!) - (10 + rim)) < 1e-3) {
      assert.ok(cv[k * 4] === 0 && cv[k * 4 + 2] === 0);
      rimSeen++;
    }
  assert.ok(rimSeen > 0);
  // Round each mouth's tip it runs on (half a cone, its own disc of ground cut); the roof's edge leaves the corners.
  assert.ok(holed(200 - rim / 2, 0) && holed(300 + rim / 2, 0), "round the tip of each mouth");
  assert.ok(!holed(200 - rim * 0.6, 10 + rim * 0.6) && !holed(201, 10), "no square corner: the roof stands there");
});

test("an open cut that ends with its passage below the ground ends round", () => {
  const [r] = caveSolids(
    {
      passages: [
        {
          id: "lava-tube@0.1.2.3",
          kind: "lava-tube",
          nodes: [
            { x_m: 0, y_m: 0, ground_m: 100, floor_m: 70 },
            { x_m: 100, y_m: 0, ground_m: 100, floor_m: 70 },
            { x_m: 200, y_m: 0, ground_m: 100, floor_m: 70 },
          ],
          segments: [
            { from: 0, to: 1, width_m: 20, height_m: 24, roofed: true },
            { from: 1, to: 2, width_m: 20, height_m: 24, roofed: false },
          ],
        },
      ],
    },
    ground,
    () => [0.2, 0.2, 0.2],
    1.7e6,
  );
  assert.ok(r);
  const holed = (x: number, y: number) => r.holes.some((h) => inHole(h, x, y));
  assert.ok(holed(209, 0) && holed(206, 6) && !holed(208, 8), "a half circle past the end, not a square");
  // The wall goes round: some of it stands straight beyond the end, every point of it 10 m from the end.
  const p = r.mesh.positions;
  let beyond = 0;
  for (let k = 0; k < p.length / 3; k++) {
    if (p[k * 3]! <= 200.01) continue;
    assert.ok(Math.hypot(p[k * 3]! - 200, p[k * 3 + 1]!) <= 10 + 1e-3);
    beyond++;
  }
  assert.ok(beyond > 20);
  assert.ok(standAt([r], 205, 0, 100, 100) < 90, "and one stands down in it, not in the air");
});

test("where an opening meets a standing roof, the roof's edge arches round in plan: no straight cut across the passage", () => {
  const holed = (x: number, y: number) => cave.holes.some((h) => inHole(h, x, y));
  // Half an ellipse as long as the passage is wide (10 m here): narrow near the mouth, the full width 10 m on.
  assert.ok(holed(202, 0) && holed(298, 0), "open in the middle almost to the mouth");
  assert.ok(!holed(201, 6) && !holed(299, 6), "the roof still stands at the sides near each mouth");
  assert.ok(holed(205, 7) && !holed(205, 9.5), "half way in, open to about nine tenths of the width");
  assert.ok(holed(211, 9.5) && holed(289, 9.5), "a width in, open wall to wall");
  // Under that edge the roof's underside faces down into the passage, in the open cut's own rock.
  const p = cave.mesh.positions;
  const ix = cave.mesh.indices;
  let under = 0;
  for (let t = 0; t < ix.length; t += 3) {
    const v = [ix[t]!, ix[t + 1]!, ix[t + 2]!];
    if (!v.every((k) => p[k * 3]! > 199.9 && p[k * 3]! < 210 && p[k * 3 + 2]! > 84 && p[k * 3 + 2]! < 94.1)) continue;
    const e1 = [p[v[1]! * 3]! - p[v[0]! * 3]!, p[v[1]! * 3 + 1]! - p[v[0]! * 3 + 1]!];
    const e2 = [p[v[2]! * 3]! - p[v[0]! * 3]!, p[v[2]! * 3 + 1]! - p[v[0]! * 3 + 1]!];
    if (e1[0]! * e2[1]! - e1[1]! * e2[0]! < -1e-6) under++;
  }
  assert.ok(under > 4, `${under} triangles of the roof's underside`);
});

test("under a roof's arched edge the open run's passage tapers to the roofed one's: no flat slab across the joint", () => {
  const [m] = caveSolids(
    {
      passages: [
        {
          id: "lava-tube@0.1.2.4",
          kind: "lava-tube",
          nodes: [
            { x_m: 0, y_m: 0, ground_m: 100, floor_m: 60 },
            { x_m: 100, y_m: 0, ground_m: 100, floor_m: 60 },
            { x_m: 200, y_m: 0, ground_m: 100, floor_m: 60 },
          ],
          segments: [
            { from: 0, to: 1, width_m: 20, height_m: 24, roofed: false },
            { from: 1, to: 2, width_m: 30, height_m: 24, roofed: true },
          ],
        },
      ],
    },
    ground,
    () => [0.2, 0.2, 0.2],
    1.7e6,
  );
  assert.ok(m && m.open);
  // Drawn with the open cut (the ground's own material), the roof's underside over it casting its shade.
  const p = m.open.positions;
  let wide = 0;
  for (let k = 0; k < p.length / 3; k++) if (Math.abs(p[k * 3]! - 100) < 0.01 && Math.abs(Math.abs(p[k * 3 + 1]!) - 15) < 0.01) wide++;
  assert.ok(wide >= 4, `the open run's walls reach the roofed passage's 15 m at the mouth (${wide})`);
  // Under the roof's edge, above every bit of rubble open to the sky's light, the roof's underside: a floor point a
  // little in from the mouth and out at the side has rock of the open cut over it (the sun's shade there).
  let over = 0;
  for (let k = 0; k < p.length / 3; k++) if (Math.abs(p[k * 3]! - 99) < 0.8 && Math.abs(p[k * 3 + 1]!) > 6 && Math.abs(p[k * 3 + 1]!) < 14 && p[k * 3 + 2]! > 60 + 0.6 * 24 - 0.1) over++;
  assert.ok(over >= 2, `the roof's underside stands over the passage's sides near the mouth (${over})`);
  const q = m.mesh.positions;
  const ix = m.mesh.indices;
  let slab = 0;
  for (let t = 0; t < ix.length; t += 3) {
    const v = [ix[t]!, ix[t + 1]!, ix[t + 2]!];
    if (v.every((k) => Math.abs(q[k * 3]! - 100) < 1e-6) && v.some((k) => Math.abs(q[k * 3 + 1]!) > 10.01)) slab++;
  }
  assert.equal(slab, 0, "nothing stands across the joint beside the narrower passage");
  // Each mouth's rounded end is cut from the ground as one shape, not a strip per slice (the ground draws the
  // nearest few dozen cuts only).
  assert.equal(m.holes.filter((h) => h.arch !== undefined && Math.min(h.ax, h.bx) >= 0).length, 1);
  const inEdge = m.holes.filter((h) => Math.min(h.ax, h.bx) >= 89 && Math.max(h.ax, h.bx) <= 101);
  assert.equal(inEdge.length, 1, `${inEdge.length} cuts under the roof's edge`);
  assert.ok(m.holes.some((h) => inHole(h, 99, 0)) && !m.holes.some((h) => inHole(h, 99, 8)), "open in the middle near the mouth, roof at the sides");
});

test("a cut never reaches past its open run into the roof: a short run's rounded end and a bend stay in the opening", () => {
  // A short open run (20 m) wider than it is long, its far end rounded below the ground, then a roof; and a run that
  // bends a little between two roofs. A whole disc at the rounded end, or at the bend, reached over the roof (the
  // ground cut away there, a flat sheet seen down the pit: RTX 4070, 15 Dec 2026).
  const [m] = caveSolids(
    {
      passages: [
        {
          id: "lava-tube@0.1.2.5",
          kind: "lava-tube",
          nodes: [
            { x_m: 0, y_m: 0, ground_m: 100, floor_m: 40 },
            { x_m: 20, y_m: 0, ground_m: 100, floor_m: 40 },
            { x_m: 120, y_m: 0, ground_m: 100, floor_m: 40 },
            { x_m: 140, y_m: 0, ground_m: 100, floor_m: 40 },
            { x_m: 160, y_m: 2, ground_m: 100, floor_m: 40 },
            { x_m: 260, y_m: 2, ground_m: 100, floor_m: 40 },
          ],
          segments: [
            { from: 0, to: 1, width_m: 60, height_m: 30, roofed: false },
            { from: 1, to: 2, width_m: 60, height_m: 30, roofed: true },
            { from: 2, to: 3, width_m: 60, height_m: 30, roofed: false },
            { from: 3, to: 4, width_m: 60, height_m: 30, roofed: false },
            { from: 4, to: 5, width_m: 60, height_m: 30, roofed: true },
          ],
        },
      ],
    },
    ground,
    () => [0.2, 0.2, 0.2],
    1.7e6,
  );
  assert.ok(m);
  const holed = (x: number, y: number) => m.holes.some((h) => inHole(h, x, y));
  // The rounded end is open out beyond it, and the roof past the short run stays.
  assert.ok(holed(-20, 0) && holed(10, 0), "the rounded end and its run are open");
  for (const [x, y] of [[25, 0], [25, 10], [30, 0]] as const) assert.ok(!holed(x, y), `roof at ${x}, ${y} past the short run`);
  // Round the slight bend the opening stays open in the middle and stops short of both roofs.
  assert.ok(holed(140, 0) && holed(140, 5) && holed(141, -5), "open round the bend");
  for (const [x, y] of [[115, 0], [112, 5], [165, 2], [168, 0]] as const) assert.ok(!holed(x, y), `roof at ${x}, ${y} beyond the bend's run`);
});

test("one material for a whole cave: rock under a roof carries no sun and its daylight share to the ground's material", () => {
  const open = { positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]), albedo: new Float32Array(9) };
  const roofed = { ...open, under: new Float32Array([0, 0.3, 0, 0.2, 0, 0.1]) };
  const m = groundMaterialMesh([open, roofed])!;
  assert.deepEqual(Array.from(m.under), [1, 1, 1, 1, 1, 1, 0, 0.30000001192092896, 0, 0.20000000298023224, 0, 0.10000000149011612]);
  assert.deepEqual(Array.from(m.indices), [0, 1, 2, 3, 4, 5]);
});

test("rock under a roof takes the share of its view the opening fills: a half at the mouth, falling fast inside", () => {
  // The view factor checked by sampling: cosine-weighted directions off an upward floor, counted where they leave
  // through the opening (the plane d metres along, `half` each side, `h` high). A fixed sequence, so it never flakes.
  let seed = 12345;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const sampled = (d: number, half: number, h: number) => {
    let hit = 0;
    const N = 200000;
    for (let i = 0; i < N; i++) {
      const r = Math.sqrt(rnd());
      const ph = 2 * Math.PI * rnd();
      const [dx, dy, dz] = [r * Math.cos(ph), r * Math.sin(ph), Math.sqrt(1 - r * r)];
      if (dx <= 0) continue;
      const t = d / dx;
      if (Math.abs(dy * t) <= half && dz * t <= h) hit++;
    }
    return hit / N;
  };
  for (const [d, half, h] of [[5, 60, 80], [60, 60, 80], [130, 60, 80], [40, 10, 24]] as const)
    assert.ok(Math.abs(openingView(d, half, h) - sampled(d, half, h)) < 0.006, `${d} ${half} ${h}`);
  assert.ok(Math.abs(openingView(0, 10, 24) - 0.5) < 1e-6, "half at the mouth: the roof hides the rest");
  // In the cave: no roofed rock is lit as if it stood in the open (the 4070's pale floor beyond a mouth, 16 Dec), and
  // one width in it already has under a fifth.
  const p = cave.mesh.positions;
  const cv = cave.mesh.cave;
  const sd = cave.mesh.caveSide;
  let most = 0;
  let inWidth = 0;
  for (let k = 0; k < p.length / 3; k++) {
    if (sd[k * 3 + 2] !== 2) continue;
    most = Math.max(most, cv[k * 4 + 3]!);
    if (Math.abs(p[k * 3]! - 320) < 0.5) inWidth = Math.max(inWidth, cv[k * 4 + 3]!);
  }
  assert.ok(most <= 0.5 + 1e-6, `${most}`);
  assert.ok(inWidth > 0 && inWidth < 0.2, `${inWidth}`);
});

test("a cave's rim and walls follow the ground as it is drawn, wherever that stands: its floor stays put", () => {
  // The drawn ground is only as fine as the eye's height lets it be, and the finer levels carry what is stamped below
  // the coarser: at one Moon pit the rim, built on the finest, stood 5 m off the ground drawn, its cut edge a black band
  // (RTX 4070, 16 Dec). Here the ground is drawn 5 m higher on one side of the cut and 4 m lower on the other.
  assert.equal(follow(101, 100, 70), 1);
  assert.equal(follow(100, 100, 70), 1);
  assert.equal(follow(85, 100, 70), 0.5);
  assert.equal(follow(70, 100, 70), 0);
  for (const solid of [loose!, cave!]) {
    const parts = [solid.open!, { ...solid.mesh, indices: solid.open!.inside }];
    const m = groundMaterialMesh(parts)!;
    const built = new Float32Array(m.positions.length / 3);
    for (let i = 0; i < built.length; i++) built[i] = m.positions[i * 3 + 2]!;
    const top = followTops(m.positions, m.pin);
    const drawn = (_x: number, y: number) => (y > 0 ? 105 : 96);
    assert.ok(followGround(m.positions, built, m.ground, m.pin, top, new Float32Array(built.length), drawn));
    let onRim = 0;
    let floor = 0;
    for (let i = 0; i < built.length; i++) {
      const [x, y, z] = [m.positions[i * 3]!, m.positions[i * 3 + 1]!, m.positions[i * 3 + 2]!];
      const drop = (x * x + y * y) / (2 * 1.7e6);
      // Every vertex built on or over the ground (a rim, or a wall's top without one) stands as far off the drawn
      // ground now; none rises over it.
      if (m.pin[i]! >= 1) (assert.ok(Math.abs(z + drop - drawn(x, y) - (built[i]! + drop - m.ground[i]!)) < 1e-2, `rim at ${z + drop}, drawn ${drawn(x, y)}`), onRim++);
      if (Math.abs(y) > 0.5) assert.ok(z + drop <= drawn(x, y) + 0.5 + 1e-2, `rock at ${z + drop} over the drawn ground ${drawn(x, y)}`);
      // The floor stays where the kernel put it.
      if (Math.abs(built[i]! + drop - 70) < 1e-3) (assert.equal(z, built[i]), floor++);
    }
    assert.ok(onRim > 0 && floor > 0, `${onRim} on the rim, ${floor} on the floor`);
  }
});

test("a long roofed tube with one opening reads the drawn ground near every vertex, never across the tube", () => {
  // Each following vertex takes the reading of one within its own few metres (its 4 m cell), so the work grows with
  // the tube, not with its square (a nearest-rim search took 35 s here and froze the page: RTX 4070 checks, 16 Dec).
  const nodes = Array.from({ length: 21 }, (_, i) => ({ x_m: i * 100, y_m: 0, ground_m: 100, floor_m: 70 }));
  const segments = Array.from({ length: 20 }, (_, i) => ({ from: i, to: i + 1, width_m: 20, height_m: 24, roofed: i !== 0 }));
  const tube = { passages: [{ id: "lava-tube@9", kind: "lava-tube", nodes, segments, openings: [{ kind: "skylight", form: "trench", node: 0, to_node: 1, width_m: 20 }] }] };
  const [c] = caveSolids(tube, ground, () => [0.2, 0.2, 0.2], 1.7e6, () => ({ depth_m: LOOSE, tan: TAN35 }));
  const m = groundMaterialMesh([c!.open!, { ...c!.mesh, indices: c!.open!.inside }])!;
  const top = followTops(m.positions, m.pin);
  let far = 0;
  for (let i = 0; i < top.length; i++) {
    if (!(m.pin[i]! > 0)) continue;
    const t = top[i]!;
    assert.equal(top[t], t, "a reading vertex reads for itself");
    if (Math.hypot(m.positions[t * 3]! - m.positions[i * 3]!, m.positions[t * 3 + 1]! - m.positions[i * 3 + 1]!) > 4 * Math.SQRT2 + 1e-6) far++;
  }
  assert.equal(far, 0, `${far} vertices take a reading from beyond their own cell`);
});

test("only the caves the baked ground reaches are shaped: one that comes within reach is whole, one beyond is left out", () => {
  const tube = (id: string, xs: readonly number[], y: number) => ({
    id,
    kind: "lava-tube",
    nodes: xs.map((x_m) => ({ x_m, y_m: y, ground_m: 100, floor_m: 70 })),
    segments: xs.slice(1).map((_, i) => ({ from: i, to: i + 1, width_m: 20, height_m: 24, roofed: true })),
  });
  const all = { passages: [tube("near", [0, 100], 50), tube("across", [-9000, 9000], 0), tube("comes-in", [7000, 6000, 4990], 0), tube("east", [5200, 9000], 0), tube("north", [-100, 100], 5200), tube("corner", [5200, 9000], 5200)] };
  assert.deepEqual(cavesWithin(all, 5000).passages.map((p) => p.id), ["near", "across", "comes-in"]);
  assert.equal(cavesWithin(all, 5000).passages[2], all.passages[2], "the same passage, so what was shaped from it is kept");
  assert.equal(cavesWithin(all, 5180).passages.length, 6, "a rim at the edge of what is seen counts");
  for (const none of [null, undefined, {}, { passages: [] }]) assert.deepEqual(cavesWithin(none, 5000).passages, []);
});

test("a fallen roof's pit is walled all round: no face by its tips looks away from the pit", () => {
  // Every upright face of the open cut, seen from the middle of the pit at its own height, shows its front.
  const { positions: p } = cave.mesh;
  const open = cave.open!;
  let upright = 0;
  for (let t = 0; t < open.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((i) => open.positions[open.indices[t + k]! * 3 + i]!)) as [number[], number[], number[]];
    const [u, v] = [b.map((x, i) => x - a[i]!), c.map((x, i) => x - a[i]!)];
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const l = Math.hypot(...n);
    const mid = [0, 1].map((i) => (a[i]! + b[i]! + c[i]!) / 3);
    if (!(l > 0.01) || Math.abs(n[2]!) > 0.2 * l || Math.abs(mid[1]!) < 0.5) continue;
    upright++;
    assert.ok(n[1]! * mid[1]! <= 0.05 * l * Math.abs(mid[1]!), `faces the pit at ${mid.map((x) => x.toFixed(1))}`);
  }
  assert.ok(p.length > 0 && upright > 8, `${upright}`);
});
