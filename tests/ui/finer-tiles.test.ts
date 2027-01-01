// VP3 part 2 and PQ0: finer tiles are read four at a time for the worlds drawn large, largest first, kept for the
// system in view, and not asked for again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { backgroundFree, countPictures, holdBackground, pictureBudget } from "../../packages/ui-contract/src/index.ts";
import { FINER_BATCH, IDLE_MS, SLOW_MS, TOO_SLOW_MS, WARM_LEVEL, finerSettled, finerTiles, FOCUS_PX, groundDepth, setGroundHost, keepSystem, mayReadAhead, measuredGround, noteInput, readingInView, onFinerDropped, resetFiner, wantFiner, finerNotWanted } from "../../packages/views/body/src/finer-tiles.ts";
import { faceDirection } from "../../packages/renderer/src/texture-ladder.ts";
import type { SurfaceTile } from "../../packages/ui-contract/src/index.ts";

const fake = (refuseFace = -1) => {
  const asked: number[] = [];
  const keys_: { face: number; level: number; x: number; y: number }[] = [];
  const bodies: string[] = [];
  return {
    asked,
    keys: keys_,
    bodies,
    session: {
      async surfaceTilesAt(_s: string, b: string, keys: readonly { face: number; level: number; x: number; y: number }[]) {
        asked.push(keys.length);
        keys_.push(...keys);
        bodies.push(b);
        const tiles = keys.filter((k) => k.face !== refuseFace).map((k) => ({ key: { ...k }, samples: 32, spacing_m: 1, hash: "h" }) as unknown as SurfaceTile);
        return { ok: true as const, tiles };
      },
    },
  };
};

// PQ0: one reader for the page, largest world on screen first, nearest the viewer first, at once.
const settle = () => new Promise((r) => setTimeout(r, 30));
const drained = () => finerSettled();

test("a world on screen is read at once to the level its size wants, near side first, four tiles a request", async () => {
  resetFiner();
  const f = fake();
  let calls = 0;
  wantFiner(f.session, "s", "a", 2, [1, 0, 0], 600, () => calls++);
  await settle();
  assert.ok(f.asked.length > 0, "no settling pause");
  await drained();
  assert.ok(f.asked.every((k) => k <= FINER_BATCH));
  const got = finerTiles("s|a");
  // The side in view only (not the far side) at levels 1 and 2.
  const l1 = got.filter((t) => t.key.level === 1).length;
  const l2 = got.filter((t) => t.key.level === 2).length;
  assert.ok(l1 > 0 && l1 < 24, `level 1: ${l1}`);
  assert.ok(l2 > 0 && l2 < 96, `level 2: ${l2}`);
  assert.ok(got.every((t) => faceDirection(t.key.face, -1 + (2 * (t.key.x + 0.5)) / (1 << t.key.level), -1 + (2 * (t.key.y + 0.5)) / (1 << t.key.level))[0] > -0.2), "nothing from the far side");
  assert.ok(calls > 0);
  // Level 1 of the near side is read before any level 2 tile.
  const order = f.keys.map((k) => k.level);
  assert.ok(order.lastIndexOf(1) < order.indexOf(2), order.join());
  // Asked again: nothing read twice.
  const again = fake();
  wantFiner(again.session, "s", "a", 2, [1, 0, 0], 600, () => {});
  await drained();
  assert.equal(again.asked.length, 0);
});

test("the larger world on screen is served first, and a small one wants no more than level 1", async () => {
  resetFiner();
  const f = fake();
  wantFiner(f.session, "s", "small", 1, [0, 0, 1], 200, () => {});
  wantFiner(f.session, "s", "big", 2, [0, 0, 1], 900, () => {});
  await drained();
  assert.equal(f.bodies[0], "big");
  assert.ok(finerTiles("s|small").every((t) => t.key.level === 1));
  assert.ok(finerTiles("s|small").length > 0);
});

test("worlds off screen are warmed only when idle, to level 1, the whole globe", async () => {
  resetFiner();
  const f = fake();
  noteInput(performance.now());
  wantFiner(f.session, "s", "off", 2, [1, 0, 0], 0, () => {});
  await settle();
  assert.equal(f.asked.length, 0, "not while the page is in use");
  noteInput(performance.now() - IDLE_MS - 1);
  await drained();
  const got = finerTiles("s|off");
  assert.equal(got.length, 24, "the whole globe at level 1");
  assert.ok(got.every((t) => t.key.level === WARM_LEVEL));
});

test("a world off screen has its first face read only when the page is quiet and nothing in view is still reading", async () => {
  resetFiner();
  noteInput(performance.now());
  assert.equal(mayReadAhead(), false, "not while the page is in use");
  noteInput(performance.now() - IDLE_MS - 1);
  assert.equal(mayReadAhead(), true, "quiet, nothing waiting");
  // A world on screen with finer ground still to read: the worlds ahead wait for it.
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  const f = fake();
  const slow = { async surfaceTilesAt(s: string, b: string, k: readonly { face: number; level: number; x: number; y: number }[]) { await held; return f.session.surfaceTilesAt(s, b, k); } };
  wantFiner(slow, "s", "big", 1, [0, 0, 1], 600, () => {});
  await settle();
  assert.equal(mayReadAhead(), false, "a world in view is still reading");
  release();
  await drained();
  assert.equal(mayReadAhead(), true, "its ground read, the rest may go");
  // A live view in front (Land, flying down or standing) holds it back until let go; two holds need both let go.
  const a = holdBackground();
  const b = holdBackground();
  assert.equal(mayReadAhead(), false, "held by a live view");
  a();
  a();
  assert.equal(mayReadAhead(), false, "one hold let go twice still leaves the other");
  b();
  assert.equal(mayReadAhead(), true, "every hold let go");
  // OB1: a world in view having its first face read holds the worlds ahead as well.
  const one = readingInView();
  const two = readingInView();
  assert.equal(mayReadAhead(), false, "a first face in view is being read");
  one();
  one();
  assert.equal(mayReadAhead(), false, "one read ended twice still leaves the other");
  two();
  assert.equal(mayReadAhead(), true, "both first faces are in");
});

test("a world zoomed in on reads one level deeper than its pixels want, except on Light", async () => {
  resetFiner();
  const f = fake();
  wantFiner(f.session, "s", "near", 1, [0, 0, 1], FOCUS_PX + 60, () => {});
  await drained();
  assert.ok(finerTiles("s|near").some((t) => t.key.level === 2), "in focus: level 2 as well");
  resetFiner();
  setGroundHost({}, "light");
  const g = fake();
  wantFiner(g.session, "s", "near", 1, [0, 0, 1], FOCUS_PX + 60, () => {});
  await drained();
  assert.ok(finerTiles("s|near").length > 0 && finerTiles("s|near").every((t) => t.key.level === 1), "Light keeps level 1");
  resetFiner();
});

test("a new system lets the old one's ground go", async () => {
  resetFiner();
  const f = fake();
  const gone: string[] = [];
  const off = onFinerDropped((k) => gone.push(k));
  wantFiner(f.session, "one", "a", 1, [1, 0, 0], 500, () => {});
  await drained();
  assert.ok(finerTiles("one|a").length > 0);
  keepSystem("two");
  assert.equal(finerTiles("one|a").length, 0);
  assert.deepEqual(gone, ["one|a"]);
  off();
});

test("the depth follows Quality, and on Auto this device's measured reads", () => {
  assert.equal(groundDepth("light", null).level, 1);
  assert.equal(groundDepth("full", 99999).level, 2);
  assert.equal(groundDepth("auto", null).level, 2);
  assert.equal(groundDepth("auto", 2000).level, 2);
  assert.equal(groundDepth("auto", SLOW_MS + 1).level, 1);
  assert.equal(groundDepth("auto", SLOW_MS + 1).warm, false);
  assert.equal(groundDepth("auto", TOO_SLOW_MS + 1).level, 0);
  assert.match(groundDepth("auto", TOO_SLOW_MS + 1).why, /took 12\.0 s/);
});

test("the device is timed on a second world, alone: not on the first one's far side, and its start-up work does not count", async () => {
  resetFiner();
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const f = fake();
  const slow = (ms: number) => ({ surfaceTilesAt: async (...a: Parameters<typeof f.session.surfaceTilesAt>) => (await wait(ms), f.session.surfaceTilesAt(...a)) });
  wantFiner(slow(60), "s", "first", 1, [1, 0, 0], 600, () => {});
  await drained();
  wantFiner(slow(60), "s", "first", 1, [-1, 0, 0], 600, () => {});
  await drained();
  assert.equal(measuredGround(), null, "one world read twice is not two");
  wantFiner(slow(0), "s", "second", 1, [1, 0, 0], 600, () => {});
  await drained();
  assert.ok(measuredGround()! < 60, String(measuredGround()));
  const was = measuredGround();
  wantFiner(slow(60), "s", "third", 1, [1, 0, 0], 600, () => {});
  await drained();
  assert.equal(measuredGround(), was);
});

test("the stack of fact levels (DN1): read coarse first while moving, never past the floor a refusal names, nothing twice", async () => {
  const { nearStack, nearTiles, NEAR_BUDGET_BYTES, tileBytes } = await import("../../packages/views/body/src/finer-tiles.ts");
  const { STACK_LEVELS, STACK_TOP } = await import("../../packages/renderer/src/ground-stack.ts");
  const asked: { level: number }[][] = [];
  const S = 16;
  const session = {
    async surfaceTilesAt(_s: string, _b: string, keys: readonly { face: number; level: number; x: number; y: number }[]) {
      asked.push(keys.map((k) => ({ level: k.level })));
      const ok = keys.filter((k) => k.level <= 7);
      const tiles = ok.map((k) => ({ key: { ...k }, samples: S, spacing_m: 1, hash: `h${k.face}${k.level}${k.x}${k.y}`, elevation_dm: new Array(S * S).fill(0), cover: new Array(S * S).fill(0), material: new Array(S * S).fill(0), albedo: new Array(S * S).fill(300) }) as unknown as SurfaceTile);
      const refused = keys.filter((k) => k.level > 7).map(() => ({ why: "BelowFactFloor { level: 9, floor_level: 7 }" }));
      return { ok: true as const, tiles, refused };
    },
  };
  const R = 1e6;
  const reports: { live: number[]; laid: number[]; floor: number | null }[] = [];
  const r = nearStack(session, "s", "stack", R, S, { n: 32, got: (x) => reports.push(x) });
  // Low over the ground: the pixels want a level far below the floor; the stack stops at the floor once it is named.
  const toward: [number, number, number] = [0.3, 0.4, 0.86];
  r.aim({ toward, m_per_px: 0.5 });
  await r.settled();
  const last = reports.at(-1)!;
  assert.equal(last.floor, 7);
  assert.deepEqual(last.live, [2, 3, 4, 5, 6, 7].filter((l) => l >= STACK_TOP).slice(-STACK_LEVELS));
  assert.deepEqual(last.laid, last.live, "every live level laid");
  assert.ok(asked.every((b) => b.length <= FINER_BATCH), "a request at most a batch");
  // Before the floor is known one request finds it (a refusal is answered at once); then coarse first.
  assert.equal(asked.filter((b) => b[0]!.level > 7).length, 1, "the floor costs one refused request");
  assert.equal(asked.find((b) => b[0]!.level <= 7)![0]!.level, STACK_TOP);
  assert.ok(last.stack.levels.every((p) => p && p.rgba.some((v, i) => i % 4 === 3 && v === 255)));
  // The same view again reads nothing and lays nothing.
  const before = asked.length;
  const reportsBefore = reports.length;
  r.aim({ toward, m_per_px: 0.5 });
  await r.settled();
  assert.equal(asked.length, before);
  assert.equal(reports.length, reportsBefore);
  // The near rung holds the tiles, within its budget, for Land to use.
  const held = nearTiles("s|stack");
  assert.ok(held.size > 0 && held.size * tileBytes(S) <= NEAR_BUDGET_BYTES);
  // From far off the globe's faces do: no live level.
  r.aim({ toward, m_per_px: 1e5 });
  await r.settled();
  assert.deepEqual(reports.at(-1)!.live, []);
  r.stop();
});

test("the stack asks again for a tile refused for now (a Solar System world still fetching its heights), and reads nothing Land kept", async () => {
  const { nearStack, keepNear, resetNear, STACK_RETRY_MS } = await import("../../packages/views/body/src/finer-tiles.ts");
  resetNear();
  const S = 16;
  const tile = (k: { face: number; level: number; x: number; y: number }) => ({ key: { ...k }, samples: S, spacing_m: 1, hash: `h${k.face}${k.level}${k.x}${k.y}`, elevation_dm: new Array(S * S).fill(0), cover: new Array(S * S).fill(0), material: new Array(S * S).fill(0), albedo: new Array(S * S).fill(300) }) as unknown as SurfaceTile;
  let first: string | null = null;
  const asked: string[] = [];
  const session = {
    async surfaceTilesAt(_s: string, _b: string, keys: readonly { face: number; level: number; x: number; y: number }[]) {
      const ok: SurfaceTile[] = [];
      const refused: { why: string }[] = [];
      for (const k of keys) {
        const id = `${k.face}/${k.level}/${k.x}/${k.y}`;
        asked.push(id);
        first ??= id;
        // The first tile asked is "not yet" the first time; above level 4 is below the floor.
        if (k.level > 4) refused.push({ why: "BelowFactFloor { level: 5, floor_level: 4 }" });
        else if (id === first && asked.filter((a) => a === id).length === 1) refused.push({ why: "MeasuredNotLoaded: fetching the world's height files" });
        else ok.push(tile(k));
      }
      return { ok: true as const, tiles: ok, refused };
    },
  };
  const R = 1e6;
  const reports: { laid: number[]; stack: { levels: ({ rgba: Uint8Array } | null)[] } }[] = [];
  const r = nearStack(session, "s", "later", R, S, { n: 16, got: (x) => reports.push(x) });
  const toward: [number, number, number] = [0.3, 0.4, 0.86];
  r.aim({ toward, m_per_px: 2000 });
  await r.settled();
  const before = asked.filter((a) => a === first).length;
  assert.equal(before, 1, "asked once, refused for now");
  await new Promise((res) => setTimeout(res, STACK_RETRY_MS + 300));
  await r.settled();
  assert.equal(asked.filter((a) => a === first).length, 2, "asked again after the wait");
  r.stop();
  // Tiles Land kept are not read again.
  resetNear();
  const k0 = { face: 0, level: 3, x: 1, y: 2 };
  keepNear("s|kept", [tile(k0)]);
  asked.length = 0;
  const r2 = nearStack(session, "s", "kept", R, S, { n: 16, got: () => {} });
  r2.aim({ toward: [1, 0, 0], m_per_px: 2000 });
  await r2.settled();
  r2.stop();
  assert.ok(!asked.includes("0/3/1/2"), "a kept tile is not read again");
});

test("laying finer tiles recomposes only the faces they touch, and the picture is the same as composing afresh", async () => {
  const { composeFaces, withFiner } = await import("../../packages/renderer/src/texture-ladder.ts");
  const S = 8;
  const tile = (face: number, level: number, x: number, y: number, h: number) =>
    ({ key: { face, level, x, y }, samples: S, spacing_m: 1, hash: `${face}${level}${x}${y}`, elevation_dm: Array.from({ length: S * S }, (_, i) => h + i), cover: new Array(S * S).fill(0), material: new Array(S * S).fill(0), albedo: new Array(S * S).fill(300) }) as unknown as SurfaceTile;
  const base = [0, 1, 2, 3, 4, 5].map((f) => tile(f, 0, 0, 0, 10 * f));
  const tex = { faces: composeFaces(base) };
  const fine = [tile(2, 1, 0, 0, 500), tile(2, 1, 1, 1, 700)];
  const laid = withFiner(tex, fine);
  const fresh = composeFaces([...base, ...fine]);
  assert.equal(laid.faces!.signature, fresh.signature);
  for (let f = 0; f < 6; f++) {
    assert.deepEqual(laid.faces!.faces[f]!.height_m, fresh.faces[f]!.height_m, `face ${f}`);
    assert.deepEqual(laid.faces!.faces[f]!.rgba, fresh.faces[f]!.rgba, `face ${f}`);
  }
  // OB8: whatever comes next, only new ground is laid, and the picture is still the one composed afresh: a finer level
  // on part of the face, the same level beside what is there, and a coarser tile that comes after finer ones on it.
  let on = laid;
  const all = [...base, ...fine];
  for (const next of [[tile(2, 2, 0, 1, 900)], [tile(2, 2, 3, 3, 40), tile(2, 2, 2, 0, 41)], [tile(2, 1, 1, 0, 1200)], [tile(2, 1, 0, 1, 3)]]) {
    on = withFiner(on, next);
    all.push(...next);
    const whole = composeFaces(all);
    assert.equal(on.faces!.signature, whole.signature);
    assert.deepEqual(on.faces!.faces, whole.faces);
  }
  assert.equal(laid.faces!.faces[0], tex.faces.faces[0], "an untouched face is the same picture");
  assert.notEqual(laid.faces!.faces[2], tex.faces.faces[2]);
});

test("a world that shrinks on screen stops reading the deep ground it wanted while large", async () => {
  resetFiner();
  const f = fake();
  const asked: number[] = [];
  const counting = { async surfaceTilesAt(s: string, b: string, k: readonly { face: number; level: number; x: number; y: number }[]) { asked.push(...k.map((x) => x.level)); return f.session.surfaceTilesAt(s, b, k); } };
  // Large during a fly-in: level 2 wanted. Then it shrinks to a few dozen pixels (its note wants level 0).
  wantFiner(counting, "s", "mars", 2, [0, 0, 1], 1400, () => {});
  finerNotWanted("s", "mars");
  await drained();
  assert.equal(asked.filter((l) => l === 2).length, 0, "no level-2 tile read once it is drawn small");
  assert.equal(mayReadAhead(), true, "nothing on screen left waiting");
});

test("OB2: beside a ship the stack is laid over the ground in the picture; a turn drops what is not read yet; tipping down keeps a picture on until the next is laid", async () => {
  resetFiner();
  const { nearStack } = await import("../../packages/views/body/src/finer-tiles.ts");
  const { groundAhead } = await import("../../packages/renderer/src/close-up.ts");
  const { wantedAt, aheadShare } = await import("../../packages/renderer/src/ground-stack.ts");
  const R = 6.371e6;
  const S = 256;
  const d = 1 + 4e5 / R;
  const look = (tip_deg: number, turn: number) => {
    const t = (tip_deg * Math.PI) / 180;
    return groundAhead({ eye: [0, 0, d], look: [Math.sin(t) * Math.cos(turn), Math.sin(t) * Math.sin(turn), d - Math.cos(t)], fovY: 0.8, width: 1920, height: 1080 }, [0, 0, 0], 1, R);
  };
  const asked: { face: number; level: number; x: number; y: number }[] = [];
  let turnAt = Infinity;
  let turn = () => {};
  const session = {
    async surfaceTilesAt(_s: string, b: string, keys: readonly { face: number; level: number; x: number; y: number }[]) {
      asked.push(...keys);
      if (asked.length >= turnAt) ((turnAt = Infinity), turn());
      const n = 8;
      const flat = () => new Array(n * n).fill(0);
      const tiles = keys.map((key) => ({ address: b, key: { ...key }, samples: n, spacing_m: 1, hash: `h${key.face}${key.level}${key.x}${key.y}`, elevation_dm: flat(), cover: flat(), material: flat(), albedo: new Array(n * n).fill(300) }) as unknown as SurfaceTile);
      return { ok: true as const, tiles, refused: [] };
    },
  };
  const reports: { stack: { levels: ({ n: number; level: number } | null)[] }; laid: number[] }[] = [];
  const r = nearStack(session, "s", "ahead", R, S, { n: 16, got: (x) => reports.push(x as never) });
  const view = (ahead: ReturnType<typeof look>) => ({ toward: [0, 0, 1], m_per_px: 330, ...(ahead ? { ahead } : {}) });
  const first = look(60, 0)!;
  const other = look(60, Math.PI)!;
  // Turned right round while the first level's tiles are coming.
  turnAt = 1;
  turn = () => r.aim(view(other));
  r.aim(view(first));
  await r.settled();
  const last = reports.at(-1)!;
  assert.ok(last.laid.length >= 3, `laid ${last.laid}`);
  const want = wantedAt(other, R, S, 30);
  assert.ok(aheadShare(last.stack.levels[0]! as never, other, want) > 0.6, "level 3 over the ground in the new picture");
  assert.ok(aheadShare(last.stack.levels[0]! as never, first, wantedAt(first, R, S, 30)) < 0.3, "and not over the old");
  const { faceDirection } = await import("../../packages/renderer/src/texture-ladder.ts");
  const behind = asked.filter((k) => { const n = 1 << k.level; return k.level >= 5 && faceDirection(k.face, -1 + (2 * (k.x + 0.5)) / n, -1 + (2 * (k.y + 0.5)) / n)[0] > 0.02; });
  assert.deepEqual(behind, [], "no fine tile read for the view that was left");
  // Down to the ground below: never a report with nothing on in between.
  const before = reports.length;
  r.aim(view(undefined));
  await r.settled();
  assert.ok(reports.length > before);
  for (const x of reports.slice(before)) assert.ok(x.stack.levels.some((p) => p), "a picture stays on");
  assert.equal(reports.at(-1)!.stack.levels.find((p) => p)!.n, 16, "the pictures of the ground below are the usual size");
  r.stop();
});

test("a long piece of background work waits until every live view has let go", async () => {
  await backgroundFree();
  const [a, b] = [holdBackground(), holdBackground()];
  let went = false;
  const free = backgroundFree().then(() => (went = true));
  a();
  a();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(went, false, "one still holds it");
  b();
  await free;
  assert.equal(went, true);
});

test("MEM1: a system of many worlds is warmed once, as far as there is room, and never given up to be warmed again", async () => {
  resetFiner();
  noteInput(performance.now() - IDLE_MS - 1);
  const f = fake();
  const big = { async surfaceTilesAt(s: string, b: string, k: readonly { face: number; level: number; x: number; y: number }[]) { const r = await f.session.surfaceTilesAt(s, b, k); return { ...r, tiles: r.tiles.map((t) => ({ ...t, samples: 256 })) }; } };
  const gone: string[] = [];
  const off = onFinerDropped((k) => gone.push(k));
  // Each world's picture lays them and says what it holds of them: 8 bytes a sample.
  const lay = (tiles: readonly { key: unknown }[]) => tiles.map((t) => ({ key: t.key, n: 256, spacing_m: 1, hash: "h", rgbk: { byteLength: 256 * 256 * 4 }, height_m: { byteLength: 256 * 256 * 4 } })) as never;
  for (let sweep = 0; sweep < 3; sweep++) {
    for (let w = 0; w < 40; w++) wantFiner(big, "s", `w${w}`, WARM_LEVEL, [1, 0, 0], 0, lay);
    await drained();
  }
  off();
  assert.deepEqual(gone, []);
  const warmed = new Set(f.bodies);
  assert.ok(warmed.size >= 5 && warmed.size < 12, `${warmed.size} worlds warmed`);
  assert.equal(f.keys.length, 24 * warmed.size, "each tile read once");
  assert.ok(finerTiles("s|w0").every((t) => "rgbk" in t), "the kernel's tiles are let go once laid");
  resetFiner();
});

test("MEM1: worlds on screen keep their finer ground when the page's pictures are over their budget", async () => {
  resetFiner();
  const f = fake();
  let other = pictureBudget() + 50e6;
  countPictures("test", () => other);
  const gone: string[] = [];
  const off = onFinerDropped((k) => gone.push(k));
  for (let sweep = 0; sweep < 3; sweep++) {
    for (const w of ["a", "b", "c"]) wantFiner(f.session, "s", w, 1, [1, 0, 0], 300, () => {});
    await drained();
  }
  off();
  other = 0;
  assert.deepEqual(gone, []);
  assert.equal(new Set(f.keys.map((k, i) => `${f.bodies[Math.floor(i / FINER_BATCH)]}|${JSON.stringify(k)}`)).size, f.keys.length, "each tile read once");
  resetFiner();
});
