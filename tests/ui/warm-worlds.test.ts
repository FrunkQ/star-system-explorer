// World pictures in the background (Alex, 2 Dec 2026: "start at the 'most used' planets and render each in the
// background"): the order worlds are drawn in, the counts of worlds chosen, and the one-at-a-time builder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { noteWorldChosen, USE_KEEP, USE_KEY, warmCount, warmOrder, warmWorlds, worldUses } from "../../packages/views/body/src/warm-worlds.ts";
import { faceStale } from "../../packages/views/body/src/true-store.ts";
import { surfaceKept } from "../../packages/views/body/src/surface.ts";
import { holdBackground, type SceneSubject } from "../../packages/ui-contract/src/index.ts";

const body = (address: string, kind: string, a_au: number, parent?: string): SceneSubject => ({ address, kind, label: address, ...(parent ? { parent } : {}), orbit: { a_au, phase_deg: 0 } }) as unknown as SceneSubject;
const sun = { address: "sun", kind: "star", label: "Sun" } as unknown as SceneSubject;
const sol = [sun, body("jupiter", "planet", 5.2, "sun"), body("io", "moon", 0.0028, "jupiter"), body("earth", "planet", 1, "sun"), body("moon", "moon", 0.0026, "earth"), body("mercury", "planet", 0.39, "sun"), body("belt", "belt", 2.7, "sun"), body("europa", "moon", 0.0045, "jupiter")];

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

test("never chosen: planets nearest the star first, then moons by their planet's place, then their own", () => {
  assert.deepEqual(warmOrder(sol, "s", null, {}).map((x) => x.address), ["mercury", "earth", "jupiter", "moon", "io", "europa"]);
});

test("the chosen world goes first, then the most chosen", () => {
  const order = warmOrder(sol, "s", "europa", { "s|jupiter": 5, "s|io": 2, "other|mercury": 9 }).map((x) => x.address);
  assert.deepEqual(order, ["europa", "jupiter", "io", "mercury", "earth", "moon"], "counts are per system: another system's Mercury does not count here");
});

test("a choice is counted in storage; the least chosen go first past the cap; blocked storage gives nothing", () => {
  const st = memory();
  noteWorldChosen("s", "mars", st);
  noteWorldChosen("s", "mars", st);
  noteWorldChosen("s", "moon", st);
  assert.deepEqual(worldUses(st), { "s|mars": 2, "s|moon": 1 });
  const many: Record<string, number> = {};
  for (let i = 0; i < USE_KEEP; i++) many[`s|w${i}`] = 10 + i;
  st.setItem(USE_KEY, JSON.stringify(many));
  noteWorldChosen("s", "new", st);
  const after = worldUses(st);
  assert.equal(Object.keys(after).length, USE_KEEP);
  assert.equal(after["s|new"], undefined, "the one chosen once is the least chosen, so it goes");
  assert.equal(after["s|w0"], 10);
  const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  assert.deepEqual(worldUses(broken), {});
  noteWorldChosen("s", "x", broken);
});

test("how many worlds a device warms follows its memory", () => {
  assert.equal(warmCount(undefined), 4);
  assert.equal(warmCount(2), 4);
  assert.equal(warmCount(4), 6);
  assert.equal(warmCount(8), 12);
  assert.equal(warmCount(16), 24);
});

// A session with just enough for surface.ts: each world's ground is an empty answer, timed so overlap would show.
const fakeSession = (universe: object) => {
  const asked: string[] = [];
  let open = 0;
  let most = 0;
  return {
    asked,
    most: () => most,
    session: {
      universe,
      async campaignNow() {
        return { ok: false as const };
      },
      async surfaceTiles(_s: string, b: string) {
        asked.push(b);
        most = Math.max(most, ++open);
        await new Promise((r) => setTimeout(r, 5));
        open--;
        return { ok: true as const, tiles: [], refused: [] };
      },
      async readMatter() {
        return { ok: false as const };
      },
      async resolvedSystem() {
        return { ok: false as const, code: "x", message: "x" };
      },
    },
  };
};

test("the builder draws worlds one at a time, in order, up to its count, and skips a world already drawn", async () => {
  const f = fakeSession({ id: "a" });
  const ctx = { session: f.session } as never;
  const built: string[] = [];
  const n = await warmWorlds(ctx, "s", sol, { stopped: () => false, mayRead: () => true, pause: async () => {}, selected: () => null, count: 4, built: (a) => built.push(a) });
  assert.equal(n, 4);
  assert.deepEqual(built, ["mercury", "earth", "jupiter", "moon"]);
  assert.equal(f.most(), 1, "never two worlds at once");
  assert.ok(surfaceKept(ctx, "s", "earth"), "the card finds Earth drawn");
  const again = await warmWorlds(ctx, "s", sol, { stopped: () => false, mayRead: () => true, pause: async () => {}, selected: () => null, count: 4 });
  assert.equal(again, 0, "nothing drawn twice");
  assert.equal(new Set(f.asked).size, 4);
  // Each world's True look was asked for too (true-store.ts `readTrueWorld` reads its ground first, from the session's
  // kept answer in the page), so the card's globe and map find it drawn; this fake session can answer nothing more, so
  // the read stops there and is not asked again.
  assert.deepEqual(f.asked, ["mercury", "mercury", "earth", "earth", "jupiter", "jupiter", "moon", "moon"]);
});

test("a kept world wears the weather of the date in view: another card's clouds are read again once the clock rests", () => {
  const day = 86_400;
  const jan2027 = 853_315_269;
  // Earth read at a card of Saturn in 2017, or a day before, then looked at from the Moon.
  for (const skyAt_s of [548_856_069, jan2027 - day]) assert.equal(faceStale({ skyAt_s }, jan2027, false), true);
  assert.equal(faceStale({ skyAt_s: jan2027 - 1800 }, jan2027, false), false, "the same hours' weather is kept");
  assert.equal(faceStale({ skyAt_s: 548_856_069 }, jan2027, true), false, "nothing is read again while the clock runs");
  assert.equal(faceStale({}, jan2027, false), false, "a world with no clouds keeps its face whatever the date");
  assert.equal(faceStale(undefined, jan2027, false), false);
  // A giant's face, as before: two days on while it runs, a quarter of one at rest, and after a quick read.
  assert.equal(faceStale({ faceAt_s: 0 }, 1.9 * day, true), false);
  assert.equal(faceStale({ faceAt_s: 0 }, 2 * day, true), true);
  assert.equal(faceStale({ faceAt_s: 0 }, 0.2 * day, false), false);
  assert.equal(faceStale({ faceAt_s: 0 }, 0.3 * day, false), true);
  assert.equal(faceStale({ faceAt_s: 0, quick: true }, 0, false), true);
});

test("while the page is busy only the chosen world is drawn; the rest wait; a stop ends it between worlds", async () => {
  const f = fakeSession({ id: "b" });
  const ctx = { session: f.session } as never;
  let quiet = false;
  let pauses = 0;
  const built: string[] = [];
  const run = warmWorlds(ctx, "s", sol, {
    stopped: () => built.length >= 2,
    mayRead: () => quiet,
    pause: async () => {
      if (++pauses === 3) quiet = true;
    },
    selected: () => "io",
    count: 6,
    built: (a) => built.push(a),
  });
  assert.equal(await run, 2);
  assert.deepEqual(built, ["io", "mercury"], "the chosen world at once; the next only once quiet");
  assert.equal(pauses, 3);
});

test("OB1: a world coming into view between a warmed world's ground and its True look goes first", async () => {
  const f = fakeSession({ id: "between" });
  const ctx = { session: f.session } as never;
  let pauses = 0;
  const built: string[] = [];
  const run = warmWorlds(ctx, "s", sol, {
    stopped: () => built.length >= 1,
    // Quiet until the first world's ground is asked for; then a world in view is read, for three looks at the clock.
    mayRead: () => f.asked.length === 0 || pauses >= 3,
    pause: async () => {
      pauses++;
      assert.deepEqual(f.asked, ["mercury"], "its True look waits");
    },
    selected: () => null,
    count: 1,
    built: (a) => built.push(a),
  });
  assert.equal(await run, 1);
  assert.equal(pauses, 3);
  assert.deepEqual(f.asked, ["mercury", "mercury"], "then it is read");
});

test("while a live view holds background work (Land), nothing is drawn, not even the chosen world; let go, it carries on", async () => {
  const f = fakeSession({ id: "held" });
  const ctx = { session: f.session } as never;
  const release = holdBackground();
  let pauses = 0;
  const built: string[] = [];
  const run = warmWorlds(ctx, "s", sol, {
    stopped: () => built.length >= 1,
    mayRead: () => true,
    pause: async () => {
      if (++pauses === 3) {
        assert.deepEqual(f.asked, [], "nothing read while held");
        release();
      }
    },
    selected: () => "io",
    count: 6,
    built: (a) => built.push(a),
  });
  assert.equal(await run, 1);
  assert.deepEqual(built, ["io"], "the chosen world first once let go");
  assert.equal(pauses, 3);
  release();
});

test("past the keep, the world shown longest ago is dropped first", async () => {
  const { keepSurfaces } = await import("../../packages/views/body/src/surface.ts");
  const f = fakeSession({ id: "c" });
  const ctx = { session: f.session } as never;
  keepSurfaces(4);
  try {
    const many = [sun, ...["a", "b", "c", "d", "e"].map((x, i) => body(x, "planet", i + 1, "sun"))];
    await warmWorlds(ctx, "s", many, { stopped: () => false, mayRead: () => true, pause: async () => {}, selected: () => null, count: 4 });
    // "a" shown again, so "b" is now the oldest.
    const { loadSurface } = await import("../../packages/views/body/src/surface.ts");
    await loadSurface(ctx, "s", "a", undefined);
    let e = false;
    await warmWorlds(ctx, "s", many, { stopped: () => e, mayRead: () => true, pause: async () => {}, selected: () => null, count: 5, built: (x) => (e = x === "e") });
    assert.ok(surfaceKept(ctx, "s", "a"), "shown recently, kept");
    assert.equal(surfaceKept(ctx, "s", "b"), undefined, "shown longest ago, dropped");
    assert.ok(surfaceKept(ctx, "s", "e"));
  } finally {
    keepSurfaces(16);
  }
});

test("a seasonal world the builder drew is the very ground the card then asks for, not read again", async () => {
  // The builder and the card key a world's season by its own year (`yearOf`). The builder once left the year out, so
  // on a campaign date a world with ice was read again under another season, and the Body globe was handed the same
  // tiles anew when its air landed: the phone prepared the whole world a second time (render check, 3 Dec 2026).
  const { loadGround } = await import("../../packages/views/body/src/surface.ts");
  const { yearOf } = await import("../../packages/views/body/src/ground-season.ts");
  const ice = ["none", "water", "magma", "hydrocarbon", "ice"].indexOf("ice");
  const asked: string[] = [];
  const session = {
    universe: { id: "seasons" },
    async campaignNow() {
      return { ok: true as const, at_s: 500_000_000_000_000_000n };
    },
    async surfaceTiles(_s: string, b: string) {
      asked.push(b);
      const tile = { key: { face: 0, level: 0, x: 0, y: 0 }, samples: 1, elevation_dm: [0], material: [0], cover: [ice], slope_ddeg: [0] };
      return { ok: true as const, tiles: [tile], refused: [] };
    },
    async readMatter() {
      return { ok: false as const };
    },
    async resolvedSystem() {
      return { ok: false as const, code: "x", message: "x" };
    },
  };
  const ctx = { session } as never;
  const earthYear = 31_558_150;
  const worlds = [sun, { ...body("earth", "planet", 1, "sun"), orbit: { a_au: 1, phase_deg: 0, period_s: earthYear } } as unknown as SceneSubject];
  await warmWorlds(ctx, "s", worlds, { stopped: () => false, mayRead: () => true, pause: async () => {}, selected: () => null, count: 1 });
  const kept = surfaceKept(ctx, "s", "earth");
  assert.ok(kept, "drawn in the background");
  const before = asked.length;
  const v = await loadGround(ctx, "s", "earth", yearOf(worlds, "earth"));
  assert.equal(typeof v === "string" ? v : v.tiles, kept.tiles, "the card gets the builder's own tiles");
  assert.equal(asked.length, before, "and the kernel is not asked again");
});
