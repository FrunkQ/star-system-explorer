// The one permission check in the room (access.ts, p2p.ts). Who a screen is gets decided on the GM's machine, once,
// when it joins: never from what a later message names. What its seat may not see (a GM note, a note for another
// audience) never leaves the GM's machine, live, on a late join, or on a resync, and the screen stays in step.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../../packages/ui-contract/src/session.ts";
import { gmSeat, sharedTableSeat, type Seat } from "../../packages/ui-contract/src/seat.ts";
import { GM_PEER, GmHost, PlayerReplica, entryShown, memoryRoom, type LogEntry, type Manifest, type Wire } from "../../packages/ui-contract/src/p2p.ts";
import { nodeKernel } from "../../packages/ui-contract/test/node-kernel.ts";

const root = new URL("../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];
const universe = { id: "kestrel", seed: "k" };
const SECRET = "The duke is the smuggler";
const CREW_ONLY = "Our hidden cache is on the third moon";
const crew: Seat = { id: "crew", label: "Crew", audience: "crew", authority: "player", may_send: ["set_value"], sealed: false };
const vesh: Seat = { id: "vesh", label: "Vesh", audience: "vesh", authority: "player", may_send: ["set_value"], sealed: false };
// A role with full control: another GM screen. What it sees comes from its seat's authority, not from being the host.
const coGm: Seat = { id: "second", label: "Second GM", audience: "gm", authority: "gm", may_send: ["set_value"], sealed: false };

async function until(f: () => boolean, what: string, ms = 30000) {
  for (let i = 0; i < ms / 20; i++) {
    if (f()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail(`timed out waiting for ${what}`);
}

test("which log entries a seat is sent: notes by audience, everything else whole", () => {
  const note = (audience: unknown): LogEntry => ({ seq: 1, event_id: "e", state_hash: "h", intent: { kind: "write", op: "add_note", ask: { address: "u:k", text: "t", audience } as never } });
  assert.equal(entryShown(note("gm"), "crew"), false, "a GM note");
  assert.equal(entryShown(note(undefined), "crew"), false, "a note with no audience is the GM's (the kernel's default)");
  assert.equal(entryShown(note(["crew"]), "crew"), true);
  assert.equal(entryShown(note(["crew"]), "vesh"), false, "another audience's note");
  assert.equal(entryShown(note("everyone"), "vesh"), true);
  assert.equal(entryShown(note("gm"), "gm"), true, "the GM sees all");
  assert.equal(entryShown({ seq: 1, event_id: "e", state_hash: "h", intent: { kind: "write", op: "set_home", ask: { galaxy: "x" } as never } }, "crew"), true, "a change to the universe goes to all");
});

test("a GM note never reaches a player: not live, not on a late join, not on a resync; and the player stays in step", async () => {
  const ks: ReturnType<typeof nodeKernel>[] = [];
  const kernel = () => {
    const k = nodeKernel();
    ks.push(k);
    return k;
  };
  try {
    const room = memoryRoom();
    const gk = kernel();
    const gm = await Session.open(gk.client, gmSeat(), universe, packs, gk.scratch);
    const version = await gm.kernelVersion();
    const host = new GmHost(gm, room.hub(GM_PEER), { run: "r", kernel: version, app: "a", universe, packs, opening_hash: await gm.stateHash(), clock_yr: 0, seats: [sharedTableSeat(), crew, vesh, coGm] });
    // Everything any screen in the room hears, as text.
    const heard = new Map<string, string[]>();
    const join = (id: string, seat?: string, key?: string) => {
      const hub = room.hub(id);
      const got: string[] = [];
      heard.set(id, got);
      hub.onMessage((m: Wire) => got.push(JSON.stringify(m)));
      const p = new PlayerReplica(hub, (m: Manifest) => {
        const k = kernel();
        const s = m.seats.find((x) => x.id === (m.you ?? "table")) ?? sharedTableSeat();
        return Session.open(k.client, s, m.universe, m.packs, k.scratch);
      }, { kernel: version, app: "a", now: () => 0 });
      p.join(seat ? { id: `scr-${id}`, name: id, role: seat } : undefined, key);
      return p;
    };
    const ship = join("ship", "crew", host.seatKey("crew"));
    const rival = join("rival", "vesh", host.seatKey("vesh"));
    await until(() => ship.status.state === "live" && rival.status.state === "live", "both screens live");
    assert.equal(ship.session!.seat.id, "crew", "the key held: joined as its link's seat");

    const SYS = "u:kestrel";
    assert.ok((await gm.addNote({ address: SYS, text: SECRET, audience: "gm" })).ok);
    assert.ok((await gm.addNote({ address: SYS, text: CREW_ONLY, audience: ["crew"] })).ok);
    assert.ok((await gm.setHome("u:kestrel/cell:0.0.0/halo:0")).ok, "a change to the universe after them");
    const h = await gm.stateHash();
    await until(() => ship.status.state === "live" && (ship.status as { state_hash: string }).state_hash === h, "the crew in step");
    await until(() => rival.status.state === "live" && (rival.status as { state_hash: string }).state_hash === h, "the rival in step");

    // Live: neither GM note went out; the crew's own note reached the crew, never the rival.
    const all = (id: string) => heard.get(id)!.join("\n");
    assert.ok(!all("ship").includes(SECRET) && !all("rival").includes(SECRET), "a GM note in a live event");
    assert.ok(all("ship").includes(CREW_ONLY), "the crew's note reaches the crew");
    assert.ok(!all("rival").includes(CREW_ONLY), "the crew's note never reaches another audience");
    // A screen's hello carries its seat's key; it goes to the GM's machine only, never to another screen.
    assert.ok(!all("rival").includes(host.seatKey("crew")), "the rival never hears the crew's key");
    assert.ok(!all("ship").includes(host.seatKey("vesh")), "nor the crew the rival's");

    // A role with full control, joined with its key, is sent everything: GM notes and every audience's.
    const second = join("second", "second", host.seatKey("second"));
    await until(() => second.status.state === "live", "the second GM screen live");
    assert.equal(second.session!.seat.authority, "gm");
    assert.ok(all("second").includes(SECRET) && all("second").includes(CREW_ONLY), "another GM screen sees what the GM sees");
    // ...and without its key, the same link is only the table.
    const notSecond = join("not-second", "second", "guess");
    await until(() => notSecond.status.state === "live", "the guesser live");
    assert.equal(notSecond.session!.seat.id, "table");
    assert.ok(!all("not-second").includes(SECRET));

    // Without the key, a link naming a seat joins as the table; a late join's manifest holds no note.
    const sneak = join("sneak", "crew", "not-the-key");
    await until(() => sneak.status.state === "live", "the late joiner live");
    assert.equal(sneak.session!.seat.id, "table", "a wrong key joins as the table");
    assert.ok(!all("sneak").includes(SECRET) && !all("sneak").includes(CREW_ONLY), "a late join's manifest");
    const man = JSON.parse(heard.get("sneak")!.find((t) => t.includes('"manifest"'))!) as { manifest: Manifest };
    assert.deepEqual(man.manifest.seats.map((s) => s.id), ["table"], "a screen is told only its own seat");
    assert.equal(man.manifest.you, "table");

    // A resync (a snapshot asked for) gives the same withheld log.
    const before = heard.get("rival")!.length;
    rival.join({ id: "scr-rival", name: "rival", role: "vesh" }, host.seatKey("vesh"));
    await until(() => heard.get("rival")!.length > before, "the resync answered");
    assert.ok(!all("rival").includes(SECRET) && !all("rival").includes(CREW_ONLY), "a resync's manifest");

    // A request names a seat; the GM's machine checks the seat the screen joined as.
    const asked: Wire[] = [];
    const forger = room.hub("forger");
    forger.onMessage((m) => asked.push(m));
    forger.send({ t: "hello", from: "forger", protocol: "sse.p2p/1" });
    await until(() => asked.some((m) => m.t === "manifest"), "the forger joined");
    forger.send({ t: "request", run: "r", from: "forger", seat: "crew", id: "x", intent: { kind: "set_value", address: SYS, field: "name", value: "Mine", at_yr: 0 } });
    await until(() => asked.some((m) => m.t === "answer"), "the forged request answered");
    const ans = asked.find((m) => m.t === "answer") as { status: string; reason?: string };
    assert.equal(ans.status, "declined");
    assert.match(String(ans.reason), /joined as table, not crew/);
    // Another screen cannot feed a player events: only the GM's machine is heard.
    const h2 = (ship.status as { state_hash: string }).state_hash;
    forger.send({ t: "event", run: "r", entry: { seq: 999, event_id: "x", state_hash: "forged", intent: { kind: "set_value", address: SYS, field: "name", value: "Forged", at_yr: 0 } } });
    forger.send({ t: "state", run: "r", clock_yr: 0, data_views: ["top"] });
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(ship.status.state, "live", "a forged event is not taken up");
    assert.equal((ship.status as { state_hash: string }).state_hash, h2);
    host.close();
  } finally {
    await Promise.all(ks.map((k) => k.close()));
  }
});
