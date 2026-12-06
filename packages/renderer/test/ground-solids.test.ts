// True 3D pieces joined to the drawn ground (GU10): cave passages as holes, walls and floors one can stand on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { caveSolids, holesNear, inHole, standAt } from "../src/ground-solids.ts";

// Flat ground at 100 m. A passage running east: roofed, then a fallen stretch (a trench), then roofed to a blind end,
// with a shaft down at its first node.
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
        { from: 0, to: 1, width_m: 20, height_m: 12, roofed: true },
        { from: 1, to: 2, width_m: 20, height_m: 12, roofed: false },
        { from: 2, to: 3, width_m: 20, height_m: 12, roofed: true },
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

test("the walk drops in at an opening, follows the floor under the roof, and is stopped by rock", () => {
  assert.equal(standAt([cave], 250, 0, 100, 100), 70, "through the opening to the floor");
  assert.equal(standAt([cave], 400, 0, 100, 100), 100, "on the ground over the roof");
  assert.equal(standAt([cave], 400, 0, 70, 100), 70, "inside under the roof");
  assert.equal(standAt([cave], 400, 30, 70, 100), 100, "beside the passage is rock: only the ground over it");
});

test("the surfaces face inward and are lit by the openings", () => {
  const p = cave.mesh.positions;
  const ix = cave.mesh.indices;
  assert.ok(ix.length > 0 && ix.length % 3 === 0);
  // Every floor triangle (all three corners at the floor) faces up.
  let floors = 0;
  for (let t = 0; t < ix.length; t += 3) {
    const [a, b, c] = [ix[t]!, ix[t + 1]!, ix[t + 2]!];
    const z = (k: number) => p[k * 3 + 2]!;
    if (Math.abs(z(a) - z(b)) > 0.5 || Math.abs(z(a) - z(c)) > 0.5 || z(a) > 75) continue;
    const e1 = [p[b * 3]! - p[a * 3]!, p[b * 3 + 1]! - p[a * 3 + 1]!];
    const e2 = [p[c * 3]! - p[a * 3]!, p[c * 3 + 1]! - p[a * 3 + 1]!];
    const nz = e1[0]! * e2[1]! - e1[1]! * e2[0]!;
    if (Math.abs(nz) < 1e-6) continue;
    assert.ok(nz > 0, "a floor faces up into the passage");
    floors++;
  }
  assert.ok(floors > 10);
  // Deep inside, far from any opening, the rock is drawn darker than at an opening.
  const alb = cave.mesh.albedo;
  let dark = 1;
  let lit = 0;
  for (let k = 0; k < p.length / 3; k++) {
    const x = p[k * 3]!;
    if (Math.abs(x - 450) < 15) dark = Math.min(dark, alb[k * 3]!);
    if (Math.abs(x - 250) < 11) lit = Math.max(lit, alb[k * 3]!);
  }
  assert.ok(lit > 4 * dark, `${lit} ${dark}`);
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
  assert.equal(standAt([moved], 250, 0, 100, 100), 70, "30 m down, as the kernel says, under the drawn ground");
});

test("the ground's hole mask marks every texel a hole reaches, and little else", async () => {
  const { holeMaskOf } = await import("../src/gpu-ground.ts");
  const out = new Uint8Array(512 * 512 * 4);
  const holes = [...cave.holes, { ax: 2000, ay: 1500, bx: 2000, by: 1500, half: 5 }];
  const [x0, y0, x1, y1] = holeMaskOf(holes, out);
  const at = (x: number, y: number) => out[(Math.floor(((y - y0) / (y1 - y0)) * 512) * 512 + Math.floor(((x - x0) / (x1 - x0)) * 512)) * 4]! > 0;
  for (const [x, y] of [[250, 0], [250, 9.9], [0, 0], [2000, 1500], [2004, 1500]] as const) assert.ok(at(x, y), `set at ${x},${y}`);
  assert.ok(!at(1000, 800) && !at(400, 600), "clear far from any hole");
  let set = 0;
  for (let k = 0; k < out.length; k += 4) set += out[k]! > 0 ? 1 : 0;
  assert.ok(set < 0.05 * 512 * 512, `a small share of the mask is set (${set})`);
  assert.deepEqual(holeMaskOf([], out), [0, 0, -1, -1]);
});
