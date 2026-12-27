// A clear dome's glass and the ring it stands in: its panes close over all of it, and no length of wall leaves a gap.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { domePanes } from "../src/works-pieces.ts";
import { buildPieces, placeBuild } from "../src/ship-build.ts";
import { builtModel } from "../src/ground-built.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";

const palette = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8")).provides.other.palette as PartsPalette;
const dome = { format: "sse.build/1", name: "dome", parts: [{ key: "dome", part: "works-dome", radius_m: 40, length_m: 20 }] } as const;

test("its panes cover the whole roof: every edge is shared by two but those along its foot", () => {
  const edges = new Map<string, number>();
  const id = (p: readonly number[]) => p.map((v) => Math.round(v * 100) + 0).join();
  for (const pane of domePanes({ radius_m: 40, length_m: 20 }))
    for (let i = 0; i < 3; i++) {
      const [a, b] = [id(pane[i]!), id(pane[(i + 1) % 3]!)].sort();
      if (a !== b) edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) ?? 0) + 1);
    }
  const alone = [...edges].filter(([, n]) => n === 1);
  assert.equal(alone.length, 20, "only the foot's twenty edges are free");
  assert.ok([...edges.values()].every((n) => n <= 2));
});

test("the glass faces out, and stands on the model as its own thing", () => {
  const m = builtModel(dome as never, palette)!;
  assert.ok(m.glass && m.glass.positions.length === m.glass.normals.length);
  for (let i = 0; i < m.glass.normals.length; i += 3) assert.ok(m.glass.normals[i]! > 0, "up and out");
});

test("the ring's lengths meet: each ends where the next begins", () => {
  const { placed } = placeBuild(dome as never, palette);
  const walls = buildPieces(placed).filter((p) => p.prism && Math.abs(p.x1 - p.x0 - 3) < 1e-6 && p.tone === undefined);
  assert.equal(walls.length, 20);
  walls.forEach((p, i) => {
    const [a, b] = [p.prism!.foot, walls[(i + 1) % 20]!.prism!.foot];
    assert.ok(Math.hypot(a[1]![0] - b[0]![0], a[1]![1] - b[0]![1]) < 1e-6 && Math.hypot(a[2]![0] - b[3]![0], a[2]![1] - b[3]![1]) < 1e-6);
  });
});
