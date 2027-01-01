// V4 acceptance in Node (H9.2), on copies (SV8): two kernels, one GM, players
// each holding their audience's copy of the campaign and its changes over a
// room; a late joiner; a player with a different app version told to reload; a
// GM drop going read-only; a divergence repaired from a whole copy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat, sharedTableSeat, tableSeat } from "../src/seat.ts";
import { enterFacts, type AuthoredFacts } from "../src/data-views.ts";
import { GmHost, MANIFEST_GAP_MS, PlayerReplica, memoryRoom, type Hub, type Manifest, type ReplicaStatus } from "../src/p2p.ts";
import { inStep } from "./in-step.ts";
import type { PackDoc } from "../src/physics.ts";
import { nodeKernel } from "./node-kernel.ts";
import type { PartyShip } from "../src/party.ts";
import type { Json } from "../src/json.ts";

const root = new URL("../../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const base: PackDoc = json("packs/base-physics/pack.json");
const playerData: PackDoc = json("packages/shell/src/documents/kestrel.player-data.pack.json");
const facts: AuthoredFacts = json("packages/shell/src/documents/kestrel.player-facts.json");
const universe = { id: "kestrel", seed: "kestrel reach campaign" };
const SYS = "u:kestrel/sys:1";
const TARN = `${SYS}/body:3`;
const settle = () => new Promise((r) => setTimeout(r, 30));
// Waits on state, never a fixed pause. A V3 adopt is replayed by the phone's own kernel: seconds on a slow runner.
async function until(f: () => boolean, what: string, ms = 4000) {
  for (let i = 0; i < ms / 10; i++) {
    if (f()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail(`timed out waiting for ${what}`);
}

/** A game with nothing sent yet: the GM's machine in the room, at the start of its clock. */
async function plainHost(gm: Session, hub: Hub, packs: unknown[]): Promise<GmHost> {
  return new GmHost(gm, hub, { run: "r", kernel: await gm.kernelVersion(), app: "a", universe, packs, opening_hash: await gm.stateHash(), clock_yr: 0 });
}

test("players follow the GM on their own copies and see what their audience is told; GM drop goes read-only; version mismatch reloads", async () => {
  const kernels: ReturnType<typeof nodeKernel>[] = [];
  const kernel = () => {
    const k = nodeKernel();
    kernels.push(k);
    return k;
  };
  try {
    const room = memoryRoom();
    const gk = kernel();
    const gm = await Session.open(gk.client, gmSeat(), universe, [base, playerData], gk.scratch);
    const version = await gm.kernelVersion();
    const host = new GmHost(gm, room.hub("gm"), { run: "run-1", kernel: version, app: "test-app", universe, packs: [base, playerData], opening_hash: await gm.stateHash(), clock_yr: facts.at_yr });
    assert.equal(await enterFacts(gm, facts), null);

    let clock = 0;
    const open = async (m: Manifest) => {
      const k = kernel();
      return Session.open(k.client, tableSeat(), m.universe, m.packs, k.scratch);
    };
    const player = (id: string, app = "test-app") => {
      const p = new PlayerReplica(room.hub(id), open, { kernel: version, app, now: () => clock, offlineAfterMs: 6000 });
      const seen: ReplicaStatus["state"][] = [];
      p.onStatus = (s) => seen.push(s.state);
      p.join();
      return { p, seen };
    };

    // A phone joins after the facts were entered: it is given its copy of them.
    const phone = player("phone");
    await until(() => phone.p.status.state === "live", "phone live");
    await inStep(host, "phone", phone.p, "the phone in step");
    assert.notEqual((phone.p.status as { state_hash: string }).state_hash, await gm.stateHash(), "it is not told the campaign's own hash");

    // The GM edits: a desktop already in the room and the phone both follow.
    const desk = player("desk");
    await until(() => desk.p.status.state === "live", "desk live");
    const phoneSystem0 = phone.p.session!.stamp("system");
    const r = await gm.send({ kind: "set_value", address: TARN, field: "a_au", value: 0.55, at_yr: facts.at_yr });
    assert.equal(r.status, "applied");
    const r2 = await gm.send({ kind: "scan_toggle", address: TARN, audience: "everyone", at_yr: facts.at_yr });
    assert.equal(r2.status, "applied");
    await inStep(host, "phone", phone.p, "the phone caught up");
    await inStep(host, "desk", desk.p, "the desk caught up");
    assert.equal(await phone.p.session!.stateHash(), await desk.p.session!.stateHash(), "two screens of one audience hold the same");
    // KR2c: a change moves the player's stamps as what is in it says, so the player's screens redraw.
    assert.notEqual(phone.p.session!.stamp("system"), phoneSystem0, "the phone's system stamp moved with the GM's edit");
    // The players' scene shows the scanned disclosure, computed on their own kernel.
    const gs = await gm.scene(facts.scope, { audience: "everyone" });
    const ps = await phone.p.session!.scene(facts.scope);
    assert.ok(gs.ok && ps.ok);
    assert.equal(ps.hash, gs.hash, "the player's own scene equals what the GM's kernel says that audience sees");
    assert.equal(host.state().players, 2);

    // Data-view state: a player screen may look through a view only when the GM grants it.
    const view = (playerData as unknown as { provides: { other: { observe: { views: { id: string }[] } } } }).provides.other.observe.views[0]!.id;
    assert.equal((await phone.p.session!.scene(facts.scope, { data_view: view })).ok, false);
    host.setState({ data_views: [view], clock_yr: facts.at_yr });
    await settle();
    assert.equal((await phone.p.session!.scene(facts.scope, { data_view: view })).ok, true);

    // The campaign's date and how fast it runs, for the pictures each screen draws itself; a late joiner has it too.
    const told = { now_s: "435485000000000123", epoch_s: "435485000000000000", rate: 60 };
    host.setState({ clock: told });
    await until(() => phone.p.clockTold() !== null, "the clock told");
    assert.deepEqual(phone.p.clockTold(), told);
    assert.deepEqual(host.manifest().clock, told);

    // How the campaign's old screens look goes to every screen, and to one that joins late.
    assert.equal(phone.p.oldScreens.kind, "tube");
    const vector = { kind: "vector" as const, ink: "#FFB547", second: "#7FD4FF", level: 0.2 };
    host.setState({ old_screens: vector });
    await until(() => phone.p.oldScreens.kind === "vector", "the old screens' look");
    assert.deepEqual(phone.p.oldScreens, vector);
    assert.deepEqual(host.manifest().old_screens, vector);

    // Whether films say how fast they run: on until the game master turns it off, and told the same way.
    assert.equal(phone.p.speedMarks, true);
    host.setState({ speed_marks: false });
    await until(() => !phone.p.speedMarks, "the speed marks turned off");
    assert.equal(host.manifest().speed_marks, false);
    host.setState({ speed_marks: true });
    await until(() => phone.p.speedMarks, "and on again");

    // What the table is shown (the landing run-through): nothing sent yet, then a place, then screens off; a late joiner
    // gets the latest on its manifest.
    assert.equal(phone.p.shown(), undefined);
    host.setState({ shown: { scope: facts.scope, title: "Kestrel" } });
    await settle();
    assert.deepEqual(phone.p.shown(), { scope: facts.scope, title: "Kestrel" });
    host.setState({ shown: { off: true } });
    await settle();
    assert.deepEqual(desk.p.shown(), { off: true });
    assert.deepEqual(host.manifest().shown, { off: true });
    host.setState({ clock_yr: facts.at_yr });
    await settle();
    assert.deepEqual(phone.p.shown(), { off: true }, "a clock tick keeps what is shown");
    // UF5: the date is written on the GM's side, so every table reads the same words; a tick without words keeps them.
    host.setState({ clock_words: "Year 1, day 12" });
    await settle();
    assert.equal(phone.p.clockWords(), "Year 1, day 12");
    assert.equal(host.manifest().clock_words, "Year 1, day 12", "a late joiner reads it on the manifest");
    // The party's ship travels as its own key: the table always knows where it is.
    const kittiwake: PartyShip = { ship: "u:kestrel/sys:1/c:1", name: "Kittiwake", nav: "fusion-torch", at: TARN, voyage: { from: "u:kestrel/sys:1/body:1", to: TARN, days: 12 } };
    host.setState({ party: kittiwake as unknown as Json });
    await settle();
    assert.equal(phone.p.party(), undefined, "nobody has said how players are told of it: they are not");
    host.partyAs = (p, audience) => (audience === "everyone" ? p : null);
    host.setState({ party: kittiwake as unknown as Json });
    await settle();
    assert.equal((phone.p.party() as { name: string }).name, "Kittiwake");
    assert.equal((phone.p.party() as unknown as PartyShip).voyage?.days, 12);
    assert.equal((host.manifest().party as { at: string }).at, TARN);
    host.setState({ party: null });
    await settle();
    assert.equal(phone.p.party(), undefined, "no party ship any more");

    // The Switchboard (PB1): a screen says hello with its own id and name; one screen can be sent its own place or held
    // with a card, while the rest of the table carries on.
    const hellos: { id: string; name: string; role: string }[] = [];
    host.onScreen = (h) => hellos.push(h);
    const wall = new PlayerReplica(room.hub("wall"), open, { kernel: version, app: "test-app", now: () => clock, offlineAfterMs: 6000 });
    wall.join({ id: "scr-wall", name: "Wall TV", role: "table" });
    await until(() => wall.status.state === "live", "wall live");
    assert.deepEqual(hellos, [{ id: "scr-wall", name: "Wall TV", role: "table" }]);
    host.setState({ shown: { scope: facts.scope, title: "Kestrel" }, screens: { "scr-wall": { off: true, card: "Signal lost" } } });
    await settle();
    assert.deepEqual(wall.shown(), { off: true, card: "Signal lost" });
    assert.deepEqual(phone.p.shown(), { scope: facts.scope, title: "Kestrel" }, "the other screens carry on");
    host.setState({ screens: {} });
    await settle();
    assert.deepEqual(wall.shown(), { scope: facts.scope, title: "Kestrel" }, "back with the table");

    // A system the GM adds (a V3 import) reaches players' screens: their kernels hold it too.
    const added = await gm.adopt({ import_v3: readFileSync(new URL("tests/fixtures/v3/synthetic-sol.json", root), "utf8") });
    assert.ok(added.ok, added.ok ? "" : added.message);
    const sys = added.ok ? added.result.systems[0]! : "";
    await inStep(host, "phone", phone.p, "the phone has the adopt");
    const [theirs, ours] = [await phone.p.session!.scene(sys, { audience: "everyone" }), await gm.scene(sys, { audience: "everyone" })];
    assert.ok(theirs.ok && ours.ok, theirs.ok ? "" : `the player's kernel has the imported system: ${theirs.message}`);
    assert.deepEqual(theirs.scene, ours.scene, "and shows it as this audience is told of it");
    assert.equal((await phone.p.session!.adopt({ import_v3: "{}" })).ok, false, "a player seat never adds a system");

    // A player tries to change the universe: its seat cannot (V5 carries requests).
    const own = await phone.p.session!.send({ kind: "set_value", address: TARN, field: "a_au", value: 9, at_yr: facts.at_yr });
    assert.notEqual(own.status, "applied");

    // Heartbeats keep players live; silence makes them read-only offline.
    clock = 1000;
    host.beat();
    await settle();
    phone.p.tick();
    assert.equal(phone.p.status.state, "live");
    clock = 9000;
    phone.p.tick();
    assert.equal(phone.p.status.state, "offline");
    // Wait for delivery, not a fixed 30 ms: on a loaded runner the hub's
    // message can take longer. The clock stands still meanwhile, so only the
    // GM's beat or goodbye can change the state, never a heartbeat timeout.
    host.beat();
    await until(() => phone.p.status.state === "live", "the GM back: live again");
    host.close();
    await until(() => desk.p.status.state === "offline", "the GM's goodbye: read-only at once");

    // A player built from a different app version is told to reload, and never drifts.
    // (The GM's machine is always peer "gm" in a room: players hear the universe's changes from it alone.)
    const host2 = new GmHost(gm, room.hub("gm"), { run: "run-2", kernel: version, app: "test-app", universe, packs: [base, playerData], opening_hash: "", clock_yr: 0 });
    const old = player("old", "older-app");
    await until(() => old.p.status.state === "reload", "old reload");
    assert.match((old.p.status as { reason: string }).reason, /Reload/);
    assert.equal(old.p.session, null);
    host2.close();
  } finally {
    await Promise.all(kernels.map((k) => k.close()));
  }
});

test("a player that diverges asks for a snapshot and is given it whole again", async () => {
  const kernels: ReturnType<typeof nodeKernel>[] = [];
  const kernel = () => {
    const k = nodeKernel();
    kernels.push(k);
    return k;
  };
  try {
    const room = memoryRoom();
    const gk = kernel();
    const gm = await Session.open(gk.client, gmSeat(), universe, [base, playerData], gk.scratch);
    const version = await gm.kernelVersion();
    const host = await plainHost(gm, room.hub("gm"), [base, playerData]);
    const open = async (m: Manifest) => {
      const k = kernel();
      return Session.open(k.client, tableSeat(), m.universe, m.packs, k.scratch);
    };
    let sessions = 0;
    const p = new PlayerReplica(room.hub("p"), open, { kernel: version, app: "a", now: () => 0 });
    p.onSession = () => (sessions += 1);
    const states: string[] = [];
    const told = async () => {
      const r = await p.session!.scene(SYS);
      return r.ok ? JSON.stringify(r.scene) : r.message;
    };
    p.onStatus = (s) => states.push(s.state);
    p.join();
    await until(() => p.status.state === "live", "live");
    const first = (p.status as { seq: number }).seq;
    // The player misses a change (a dropped message): the next beat shows it is behind.
    room.drop("gm");
    await gm.send({ kind: "set_value", address: TARN, field: "name", value: "Haven", at_yr: 0 });
    await host.upToDate();
    await settle();
    assert.equal((p.status as { seq: number }).seq, first, "the change never arrived");
    // The GM is heard again (players take the universe's changes from peer "gm" alone): its next beat shows the player
    // is behind, the player asks for a snapshot, and the GM's machine answers it.
    room.undrop("gm");
    host.beat();
    await until(() => states.includes("resync"), "the player asks for it whole");
    await inStep(host, "p", p, "given it whole");
    assert.match(await told(), /Haven/);
    assert.equal(sessions, 1, "on the kernel it has: its views carry on");
  } finally {
    await Promise.all(kernels.map((k) => k.close()));
  }
});

test("a screen that asks again while it joins opens the universe once, and hears a hold straight after", async () => {
  const kernels: ReturnType<typeof nodeKernel>[] = [];
  const kernel = () => {
    const k = nodeKernel();
    kernels.push(k);
    return k;
  };
  try {
    const room = memoryRoom();
    const gk = kernel();
    const gm = await Session.open(gk.client, gmSeat(), universe, [base, playerData], gk.scratch);
    const version = await gm.kernelVersion();
    const host = await plainHost(gm, room.hub("gm"), [base, playerData]);
    let opened = 0;
    let letIn = () => {};
    const slow = new Promise<void>((ok) => (letIn = ok));
    const open = async (m: Manifest) => {
      opened += 1;
      await slow;
      const k = kernel();
      return Session.open(k.client, tableSeat(), m.universe, m.packs, k.scratch);
    };
    const p = new PlayerReplica(room.hub("p"), open, { kernel: version, app: "a", now: () => 0 });
    p.join();
    await until(() => opened === 1, "the first load");
    // Still loading: the page asks again, as it does every 1.5 s, and each ask is answered (the GM's machine sends one
    // screen at most a manifest a second, so the asks are spaced as the page's are).
    const again = async () => {
      p.join();
      await new Promise((r) => setTimeout(r, MANIFEST_GAP_MS + 50));
    };
    await again();
    await again();
    assert.equal((await gm.send({ kind: "set_value", address: TARN, field: "name", value: "Haven", at_yr: 0 })).status, "applied");
    await again(); // Answered with a copy that holds more than the first.
    host.setState({ shown: { off: true, card: "Back soon" } });
    letIn();
    await until(() => p.status.state === "live" && "off" in (p.shown() ?? {}), "the hold");
    await settle();
    assert.equal(opened, 1, "one load, however often it asked");
    await inStep(host, "p", p, "in step with the GM's edit");
    const seen = await p.session!.scene(SYS);
    assert.match(seen.ok ? JSON.stringify(seen.scene) : seen.message, /Haven/);
  } finally {
    for (const k of kernels) await k.close();
  }
});

test("V5: a player's request becomes an event only after the GM approves it", async () => {
  const kernels: ReturnType<typeof nodeKernel>[] = [];
  const kernel = () => {
    const k = nodeKernel();
    kernels.push(k);
    return k;
  };
  try {
    const room = memoryRoom();
    const gk = kernel();
    const gm = await Session.open(gk.client, gmSeat(), universe, [base, playerData], gk.scratch);
    const version = await gm.kernelVersion();
    const host = new GmHost(gm, room.hub("gm"), { run: "r5", kernel: version, app: "a", universe, packs: [base, playerData], opening_hash: await gm.stateHash(), clock_yr: 0, seats: [sharedTableSeat()] });
    const open = async (m: Manifest) => {
      const k = kernel();
      return Session.open(k.client, m.seats.find((x) => x.id === "table")!, m.universe, m.packs, k.scratch);
    };
    const p = new PlayerReplica(room.hub("p"), open, { kernel: version, app: "a", now: () => 0 });
    let answers = 0;
    p.onRequests = () => (answers += 1);
    p.join();
    await until(() => p.status.state === "live", "live");

    // The request travels; nothing changes until the GM acts.
    const before = p.status as { seq: number; state_hash: string };
    const name = { kind: "set_value" as const, address: TARN, field: "name", value: "Haven", at_yr: 0 };
    const sent = await p.request(name);
    assert.ok(sent.ok);
    await until(() => host.requests().length === 1, "GM sees the request");
    assert.equal(host.state().seq, 0, "no event before approval");
    assert.deepEqual(p.status, before);
    assert.equal(p.requests()[0]!.status, "waiting");

    // Approved: the GM's session applies it; it reaches the player as any change they know of does.
    await host.approve(host.requests()[0]!.id, "p");
    await until(() => p.requests()[0]!.status === "approved", "approved");
    assert.equal(host.state().seq, 1);
    await inStep(host, "p", p, "and on the player's copy");
    const named = await p.session!.scene(SYS);
    assert.match(named.ok ? JSON.stringify(named.scene) : named.message, /Haven/);
    const hist = await gm.history(TARN);
    assert.ok(hist.length >= 1, "chronicled on the GM's side");

    // Declined: no event, a reason comes back.
    const again = await p.request({ ...name, value: "Nope" });
    assert.ok(again.ok);
    await until(() => host.requests().length === 1, "second request");
    host.decline(host.requests()[0]!.id, "p", "Not tonight.");
    await until(() => p.requests()[1]!.status === "declined", "declined");
    assert.equal(p.requests()[1]!.reason, "Not tonight.");
    assert.equal(host.state().seq, 1);

    // A request the seat may never make is refused on the player's side; a forged one is declined by the GM.
    const never = await p.request({ kind: "scan_toggle", address: TARN, audience: "everyone", at_yr: 0 });
    assert.equal(never.ok, false);
    const forger = room.hub("forger");
    let forged: unknown = null;
    forger.onMessage((m) => (m.t === "answer" && m.to === "forger" ? (forged = m) : null));
    forger.send({ t: "request", run: "r5", from: "forger", seat: "gm", id: "x", intent: name });
    await until(() => forged !== null, "forged answered");
    assert.equal((forged as { status: string }).status, "declined");
    assert.equal(host.requests().length, 0);

    // While the GM is away, requests are disabled.
    host.close();
    await until(() => p.status.state === "offline", "offline");
    assert.equal((await p.request(name)).ok, false);
    assert.ok(answers >= 4);
  } finally {
    await Promise.all(kernels.map((k) => k.close()));
  }
});

// Record writes (a ship made, a note, a kept tank level, a flight log entry) travel as `record` intents, so what
// players know of them is on their screens (party run-through, 24 Nov).
test("record writes travel to players: a ship made and its flight log, and not the GM's note on it", async () => {
  const ks: ReturnType<typeof nodeKernel>[] = [];
  const kernel = () => {
    const k = nodeKernel();
    ks.push(k);
    return k;
  };
  try {
    const manifest: PackDoc = json("packs/base-manifest/pack.json");
    const rpg: PackDoc = json("tests/fixtures/packs/rpg-templates.json");
    const room = memoryRoom();
    const gk = kernel();
    const packs = [base, playerData, manifest, rpg];
    const gm = await Session.open(gk.client, gmSeat(), universe, packs, gk.scratch);
    const version = await gm.kernelVersion();
    const host = new GmHost(gm, room.hub("gm"), { run: "run-rec", kernel: version, app: "test-app", universe, packs, opening_hash: await gm.stateHash(), clock_yr: facts.at_yr });
    assert.equal(await enterFacts(gm, facts), null);
    const open = async (m: Manifest) => {
      const k = kernel();
      return Session.open(k.client, tableSeat(), m.universe, m.packs, k.scratch);
    };
    const p = new PlayerReplica(room.hub("phone"), open, { kernel: version, app: "test-app", now: () => 0, offlineAfterMs: 6000 });
    p.join();
    await until(() => p.status.state === "live", "phone live");
    const made = await gm.createFrom({ template: "freighter", under: "u:kestrel/sys:1", name: "Beowulf", at_s: 0 });
    assert.ok(made.ok, JSON.stringify(made));
    const ship = (made as { ok: true; result: { address: string } }).result.address;
    // Sent together, as Voyages does: they apply one at a time, in order.
    const [kept, log] = await Promise.all([
      gm.setKept!({ address: ship, kind: "fuel.propellant", value: 1, reason: "voyage to Tarn", at_s: 0 }),
      gm.logFlight({ construct: ship, at_s: 0, event: { at_s: 0, kind: "stop", type: "depart", place_id: "u:kestrel/sys:1", mark: "planned" } }),
    ]);
    assert.ok(kept.ok, JSON.stringify(kept));
    assert.ok(log.ok, JSON.stringify(log));
    assert.ok((await gm.addNote!({ address: ship, text: "the crew renamed the galley", audience: "gm", at_s: 0 })).ok);
    // A field change after them still replays to the same state.
    assert.equal((await gm.send({ kind: "set_value", address: TARN, field: "a_au", value: 0.6, at_yr: facts.at_yr })).status, "applied");
    assert.equal((await gm.send({ kind: "set_known", address: ship, audience: "everyone", landmark: "known", scope: "this", at_yr: 0 })).status, "applied");
    await inStep(host, "phone", p, "the phone in step after record writes");
    const [theirs, ours] = [await p.session!.scene(SYS), await gm.scene(SYS, { audience: "everyone" })];
    assert.ok(theirs.ok && ours.ok);
    assert.deepEqual(theirs.scene, ours.scene);
    assert.match(JSON.stringify(theirs.scene), /Beowulf/);
    assert.ok(!JSON.stringify(theirs.scene).includes("galley"), "a GM note");
    // A player seat cannot send one.
    const t = await p.session!.send({ kind: "write", op: "set_kept", ask: { address: ship, kind: "fuel.propellant", value: 9, at_s: 0 } });
    assert.equal(t.status, "refused");
  } finally {
    for (const k of ks) await k.close();
  }
});

test("a tag's picture goes to a screen that knows the tag, once, and never before (TG16)", async () => {
  const kernels: ReturnType<typeof nodeKernel>[] = [];
  const kernel = () => (kernels.push(nodeKernel()), kernels.at(-1)!);
  try {
    const room = memoryRoom();
    const gk = kernel();
    const gm = await Session.open(gk.client, gmSeat(), universe, [base, playerData], gk.scratch);
    const version = await gm.kernelVersion();
    const host = new GmHost(gm, room.hub("gm"), { run: "run-1", kernel: version, app: "test-app", universe, packs: [base, playerData], opening_hash: await gm.stateHash(), clock_yr: facts.at_yr });
    const png = (s: string) => `data:image/png;base64,${s}=`;
    const asked: string[] = [];
    host.pictureOf = async (ref) => (asked.push(ref), png(ref.slice(6)));
    assert.equal(await enterFacts(gm, facts), null);
    const say = async (field: string, value: Json) => assert.equal((await gm.send({ kind: "set_value", address: TARN, field, value, at_yr: facts.at_yr })).status, "applied", field);
    for (const id of ["earth", "ratcatchers"]) {
      assert.deepEqual(await gm.editTag({ id, label: id, group: "control", ...(id === "earth" ? { group_label: "Control" } : {}), carries: { image: `asset:${id}flag` } }), { ok: true });
      await say(`tag.${id}`, true);
    }
    assert.deepEqual(await gm.editTagGroup({ id: "control", colour: "#ffffff" }), { ok: true });
    const heard: string[] = [];
    const ear = room.hub("phone");
    ear.onMessage((m) => heard.push(JSON.stringify(m)));
    const open = async (m: Manifest) => {
      const k = kernel();
      return Session.open(k.client, tableSeat(), m.universe, m.packs, k.scratch);
    };
    const p = new PlayerReplica(ear, open, { kernel: version, app: "test-app", now: () => 0 });
    p.join();
    await until(() => p.status.state === "live", "phone live");
    await inStep(host, "phone", p, "the phone in step");
    assert.deepEqual(asked, [], "neither tag is known yet: no picture is even read");
    await say("observe.tag_tier.earth", "obvious");
    await until(() => Object.keys(p.pictures).length > 0, "the flag arrives");
    assert.deepEqual(p.pictures, { "asset:earthflag": png("earthflag") });
    assert.deepEqual((await p.session!.tagLooks()).earth, { colour: "#ffffff", image: "asset:earthflag" }, "its group's colour, its own picture");
    await say("name.common", "Tarn again");
    await host.upToDate();
    assert.deepEqual(asked, ["asset:earthflag"], "sent once");
    assert.ok(!heard.some((m) => m.includes("ratcatchers")), "nothing of the secret tag, its picture or its name");
    host.close();
    p.close();
  } finally {
    for (const k of kernels) k.close();
  }
});
