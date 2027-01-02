// The kernel's priority lane: a held value's answer (a scratch branch resolve while a handle is held still) goes ahead
// of every background read already queued, and runs its asks back to back. Before, the one kernel worker took asks
// first in, first out, so the answer waited behind the Solar System's background reads (CI's editing test, 20 s).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAKE_COPY, Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { resolveWith } from "../src/reach.ts";
import { sceneFromResolved } from "../src/make.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];

test("a held value's answer goes ahead of queued background reads, its asks back to back", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const sys = a.result.systems[0]!;
    const r = await s.resolvedSystem(sys);
    assert.ok(r.ok);
    const world = sceneFromResolved(r.result).subjects.find((b) => b.label === "Earth");
    assert.ok(world);
    // What the kernel is asked, in order. The first background read is held in the kernel until everything else has
    // been asked, so the order never depends on the machine's speed.
    const sent: string[] = [];
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let holding = true;
    const raw = k.client.callRaw.bind(k.client);
    k.client.callRaw = async (req: string) => {
      const q = JSON.parse(req) as { op: string; at_s?: number; branch?: string };
      const name = q.op === "resolved_system" ? (q.branch ? "held read" : `background ${q.at_s}`) : q.op;
      // The state-hash confirm each system read makes is left out of the order tested.
      if (q.op !== "state_hash") sent.push(name);
      if (name === "background 1000000" && holding) ((holding = false), await held);
      return raw(req);
    };
    // Dated reads, so the session's kept read of today does not answer them without asking the kernel.
    const background = [s.resolvedSystem(sys, 1e6), s.resolvedSystem(sys, 2e6), s.resolvedSystem(sys, 3e6)];
    await new Promise((r) => setTimeout(r, 30));
    const answer = resolveWith(s, { system: sys, at_yr: 0, edits: [{ address: world.address, field: "body.mass", value: 1.2e24 }] });
    await new Promise((r) => setTimeout(r, 30));
    release();
    const [got] = await Promise.all([answer, ...background]);
    assert.ok(got.ok, JSON.stringify(got));
    const first = sent.indexOf("background 1000000");
    const second = sent.indexOf("background 2000000");
    const read = sent.indexOf("held read");
    assert.equal(first, 0, `the read already running finishes first: ${sent.join(", ")}`);
    assert.ok(read > 0 && read < second, `the held read goes before the queued background reads: ${sent.join(", ")}`);
    // Every ask of the held answer comes before the second background read: nothing slips in between them.
    assert.deepEqual(sent, ["background 1000000", "branch", "branch_set", "branch_state_hash", "held read", "discard", "background 2000000", "background 3000000"]);
  } finally {
    await k.close();
  }
});

test("asks keep their order with no urgent run, and pictures still go last", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const sys = a.result.systems[0]!;
    const urgent = await s.urgently(async () => "done");
    assert.equal(urgent, "done");
    const sent: number[] = [];
    const raw = k.client.callRaw.bind(k.client);
    k.client.callRaw = async (req: string) => {
      const q = JSON.parse(req) as { op: string; at_s?: number };
      if (q.op === "resolved_system" && q.at_s) sent.push(q.at_s);
      return raw(req);
    };
    await Promise.all([1e6, 2e6, 3e6].map((t) => s.resolvedSystem(sys, t)));
    assert.deepEqual(sent, [1e6, 2e6, 3e6]);
  } finally {
    await k.close();
  }
});

test("another caller's ask made during an urgent run keeps its own place", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const sys = a.result.systems[0]!;
    const sent: number[] = [];
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let holding = true;
    const raw = k.client.callRaw.bind(k.client);
    k.client.callRaw = async (req: string) => {
      const q = JSON.parse(req) as { op: string; at_s?: number };
      if (q.op === "resolved_system" && q.at_s) {
        sent.push(q.at_s);
        if (q.at_s === 1e6 && holding) ((holding = false), await held);
      }
      return raw(req);
    };
    const background = [s.resolvedSystem(sys, 1e6), s.resolvedSystem(sys, 2e6)];
    await new Promise((r) => setTimeout(r, 30));
    // The urgent run's own read goes first; a read another caller makes while the run is open waits its turn.
    const urgent = s.urgently((v) => v.resolvedSystem(sys, 5e6));
    const stranger = s.resolvedSystem(sys, 3e6);
    await new Promise((r) => setTimeout(r, 30));
    release();
    await Promise.all([urgent, stranger, ...background]);
    assert.deepEqual(sent, [1e6, 5e6, 2e6, 3e6]);
  } finally {
    await k.close();
  }
});

test("a world's quick ground goes ahead of queued sky reads, and comes coarse", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const sys = a.result.systems[0]!;
    const r = await s.resolvedSystem(sys);
    assert.ok(r.ok);
    const world = sceneFromResolved(r.result).subjects.find((b) => b.label === "Earth");
    assert.ok(world);
    const sent: string[] = [];
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let holding = true;
    const raw = k.client.callRaw.bind(k.client);
    k.client.callRaw = async (req: string) => {
      const q = JSON.parse(req) as { op: string; at_s?: number; tiles_only?: boolean };
      const name = q.op === "resolved_system" ? (q.tiles_only ? "ground" : `read ${q.at_s}`) : q.op;
      if (q.op !== "state_hash") sent.push(name);
      if (name === "read 1000000" && holding) ((holding = false), await held);
      // A sky read here takes many seconds; the order is what is tested, so it is answered at once.
      if (q.op === "sky_glow") return JSON.stringify({ type: "error", code: "stub", message: "not asked here" });
      return raw(req);
    };
    const first = s.resolvedSystem(sys, 1e6);
    await new Promise((r) => setTimeout(r, 30));
    const sky = s.skyGlow({ system: sys, behind: true } as Parameters<typeof s.skyGlow>[0]);
    const ground = s.coarseGround!(sys, world.address, 32);
    await new Promise((r) => setTimeout(r, 30));
    release();
    const [, , g] = await Promise.all([first, sky, ground]);
    assert.deepEqual(sent, ["read 1000000", "ground", "sky_glow"]);
    assert.ok(g.ok, JSON.stringify(g));
    assert.equal(g.tiles.length, 6);
    assert.ok(g.tiles.every((t) => t.samples === 32), "every face coarse");
  } finally {
    await k.close();
  }
});

test("a search of a whole world waits until the sky behind it is read too, however long before it was asked", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const sys = a.result.systems[0]!;
    const sent: string[] = [];
    const raw = k.client.callRaw.bind(k.client);
    k.client.callRaw = async (req: string) => {
      const { op } = JSON.parse(req) as { op: string };
      if (op !== "sky_glow" && op !== "record_caves") return raw(req);
      sent.push(op);
      return JSON.stringify(op === "sky_glow" ? { type: "error", code: "stub", message: "not asked here" } : { type: "record_caves_found", found: { caves: [] } });
    };
    const caves = s.recordCaves({ system: sys, body: "earth" });
    for (let i = 0; i < 2; i++) {
      await new Promise((r) => setTimeout(r, 400));
      await s.skyGlow({ system: sys, behind: true } as Parameters<typeof s.skyGlow>[0]);
    }
    assert.deepEqual(sent, ["sky_glow", "sky_glow"]);
    assert.ok((await caves).ok);
    assert.deepEqual(sent, ["sky_glow", "sky_glow", "record_caves"]);
  } finally {
    await k.close();
  }
});

test("a neighbour's face read ahead waits behind a screen's own ask", async () => {
  // The galaxies nearby read their neighbours' faces ahead (a chart, then its light, each about a second on CI). Asked
  // in the normal lane, the Grand Zoom opened again waited behind every one of them for its first answer and was not
  // back within a minute (journey e2e, red on main from 19 Dec 2026). Read in the background, they go after it.
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const sent: string[] = [];
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let holding = true;
    const raw = k.client.callRaw.bind(k.client);
    k.client.callRaw = async (req: string) => {
      const q = JSON.parse(req) as { op: string };
      sent.push(q.op);
      if (q.op === "galaxy_chart" && holding) ((holding = false), await held);
      return raw(req);
    };
    const faces = ["milky-way-like", "home"].map((halo) => s.galaxyChart({ halo }, { background: true }));
    await new Promise((r) => setTimeout(r, 30));
    const hash = s.stateHash();
    await new Promise((r) => setTimeout(r, 30));
    release();
    const [h, ...charts] = await Promise.all([hash, ...faces]);
    assert.ok(h.length > 0);
    for (const c of charts) assert.ok(c.ok, JSON.stringify(c).slice(0, 300));
    assert.equal(sent.indexOf("state_hash"), 1, `the screen's ask goes straight after the read already running: ${sent.join(", ")}`);
    assert.equal(sent.filter((o) => o === "scene_node").length, 2, `each face reads its light: ${sent.join(", ")}`);
  } finally {
    await k.close();
  }
});

test("a player's copy goes ahead of the GM's queued sums, and behind what the GM is waiting on", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok);
    const sys = a.result.systems[0]!;
    const sent: (number | string)[] = [];
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let holding = true;
    const raw = k.client.callRaw.bind(k.client);
    k.client.callRaw = async (req: string) => {
      const q = JSON.parse(req) as { op: string; at_s?: number };
      if (q.op === "audience_copy") sent.push("copy");
      if (q.op === "resolved_system" && q.at_s) {
        sent.push(q.at_s);
        if (q.at_s === 1e6 && holding) ((holding = false), await held);
      }
      return raw(req);
    };
    const sums = [1e6, 2e6, 3e6].map((t) => s.resolvedSystem(sys, t));
    await new Promise((r) => setTimeout(r, 30));
    const copy = s[MAKE_COPY]({ audience: "everyone" });
    const press = s.urgently((v) => v.resolvedSystem(sys, 5e6));
    await new Promise((r) => setTimeout(r, 30));
    release();
    await Promise.all([copy, press, ...sums]);
    assert.deepEqual(sent, [1e6, 5e6, "copy", 2e6, 3e6]);
  } finally {
    await k.close();
  }
});
