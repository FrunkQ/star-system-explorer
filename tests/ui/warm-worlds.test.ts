// World pictures in the background (Alex, 2 Dec 2026: "start at the 'most used' planets and render each in the
// background"): the order worlds are drawn in, the counts of worlds chosen, and the one-at-a-time builder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { noteWorldChosen, USE_KEEP, USE_KEY, warmCount, warmOrder, warmWorlds, worldUses } from "../../packages/views/body/src/warm-worlds.ts";
import { surfaceKept } from "../../packages/views/body/src/surface.ts";
import type { SceneSubject } from "../../packages/ui-contract/src/index.ts";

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
    await loadSurface(ctx, "s", "a");
    let e = false;
    await warmWorlds(ctx, "s", many, { stopped: () => e, mayRead: () => true, pause: async () => {}, selected: () => null, count: 5, built: (x) => (e = x === "e") });
    assert.ok(surfaceKept(ctx, "s", "a"), "shown recently, kept");
    assert.equal(surfaceKept(ctx, "s", "b"), undefined, "shown longest ago, dropped");
    assert.ok(surfaceKept(ctx, "s", "e"));
  } finally {
    keepSurfaces(16);
  }
});
