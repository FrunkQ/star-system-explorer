// Checkpoints (DL15): a screen with full control joins on the campaign as it stands, its record with it, and never
// replays how it got there; a screen that missed something is sent only what it lacks, without the packs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat, tableSeat, type Seat } from "../src/seat.ts";
import { GmHost, PlayerReplica, REPLAY_MOST, memoryRoom, type Hub, type Manifest, type Wire } from "../src/p2p.ts";
import { publicExport } from "../src/campaign.ts";
import { inStep } from "./in-step.ts";
import { nodeKernel } from "./node-kernel.ts";
import type { PackDoc } from "../src/physics.ts";

const root = new URL("../../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const base: PackDoc = json("packs/base-physics/pack.json");
const playerData: PackDoc = json("packages/shell/src/documents/kestrel.player-data.pack.json");
const universe = { id: "kestrel", seed: "kestrel reach campaign" };
const TARN = "u:kestrel/sys:1/body:3";
const packs = [base, playerData];
const second: Seat = { ...gmSeat(), id: "second", label: "Second screen" };
const set = (s: Session, value: string, field = "name") => s.send({ kind: "set_value", address: TARN, field, value, at_yr: 0 }).then((r) => assert.equal(r.status, "applied", JSON.stringify(r)));
const note = (s: Session, text: string) => s.addNote!({ address: TARN, text, audience: "gm", at_s: 0 }).then((r) => assert.ok(r.ok, JSON.stringify(r)));

/** A GM with a campaign saved before tonight, a room that keeps what is sent to each screen, and screens to join it. */
async function table(run: (t: { gm: Session; host: GmHost; room: ReturnType<typeof memoryRoom>; sent: Wire[]; join: (id: string, full: boolean) => Promise<PlayerReplica> }) => Promise<void>) {
  const kernels: ReturnType<typeof nodeKernel>[] = [];
  const open = async (seat: Seat, m: { universe: typeof universe; packs: unknown[] }) => {
    const k = nodeKernel();
    kernels.push(k);
    return Session.open(k.client, seat, m.universe, m.packs, k.scratch);
  };
  try {
    const before = await open(gmSeat(), { universe, packs });
    await set(before, "Tarn");
    await note(before, "said before tonight");
    const saved = await before.exportChronicle();
    assert.ok(saved.ok);
    const gm = await open(gmSeat(), { universe, packs });
    const im = await gm.importChronicle(saved.export);
    assert.ok(im.ok);
    const room = memoryRoom();
    const sent: Wire[] = [];
    const hub = room.hub("gm");
    const heard: Hub = { ...hub, send: (m) => (sent.push(JSON.parse(JSON.stringify(m)) as Wire), hub.send(m)) };
    const host = new GmHost(gm, heard, { run: "r", kernel: await gm.kernelVersion(), app: "a", universe, packs, opening_export: publicExport(saved.export), opening_hash: im.state_hash, seats: [tableSeat(), second] });
    const join = async (id: string, full: boolean) => {
      const p = new PlayerReplica(room.hub(id), (m: Manifest) => open(full ? second : tableSeat(), m as never), { kernel: await gm.kernelVersion(), app: "a", now: () => 0 });
      p.join(full ? { id, name: id, role: "second" } : undefined, full ? host.seatKey("second") : undefined);
      await inStep(host, id, p, `${id} joined`);
      return p;
    };
    await run({ gm, host, room, sent, join });
  } finally {
    await Promise.all(kernels.map((k) => k.close()));
  }
}
const manifests = (sent: Wire[], to: string) => sent.flatMap((m) => (m.t === "manifest" && m.to === to ? [m.manifest] : []));
const notes = async (s: Session) => JSON.stringify(await s.scene("u:kestrel", { audience: "gm" }));

test("full control joins on a checkpoint: nothing to replay, and the record it used to miss", () =>
  table(async ({ gm, host, sent, join }) => {
    for (let i = 0; i < 5; i++) await set(gm, `Tarn ${i}`);
    await note(gm, "said tonight");
    const p = await join("second", true);
    const [m] = manifests(sent, "second");
    assert.equal(m!.log.length, 0, "nothing to replay");
    const [theirs, ours] = [await notes(p.session as Session), await notes(gm)];
    assert.match(ours, /said before tonight/);
    assert.match(ours, /said tonight/);
    assert.equal(theirs, ours);
    // It follows from there as it always did.
    await set(gm, "Haven");
    await inStep(host, "second", p, "the next change");
    assert.equal(await (p.session as Session).stateHash(), await gm.stateHash());
  }));

test("a change made while a checkpoint is made is neither lost nor played twice", () =>
  table(async ({ gm, host, join }) => {
    const going = Array.from({ length: 30 }, (_, i) => set(gm, `Tarn ${i}`));
    const p = await join("second", true);
    await Promise.all(going);
    await inStep(host, "second", p, "in step");
    assert.equal(await (p.session as Session).stateHash(), await gm.stateHash());
    assert.equal(await notes(p.session as Session), await notes(gm));
  }));

test("full control: a change that replays differently is put right by a checkpoint, with no reload", () =>
  table(async ({ gm, host, sent, join }) => {
    const p = await join("second", true);
    await set(p.session as Session, "Elsewhere", "body.colour");
    await set(gm, "Haven");
    await inStep(host, "second", p, "put right");
    const m = manifests(sent, "second").at(-1)!;
    assert.ok(m.checkpoint && !m.rest, "sent the campaign whole");
    assert.equal(await (p.session as Session).stateHash(), await gm.stateHash());
  }));

for (const [who, full] of [["second", true], ["phone", false]] as const)
  test(`${who} sleeps through a few changes, then through many, and is sent only what it lacks, never the packs`, () =>
    table(async ({ gm, host, room, sent, join }) => {
      const p = await join(who, full);
      let opened = 0;
      p.onSession = () => (opened += 1);
      const sleep = async (changes: number) => {
        room.drop("gm");
        for (let i = 0; i < changes; i++) await set(gm, `Slept ${changes} ${i}`);
        await host.upToDate();
        room.undrop("gm");
        host.beat();
        await inStep(host, who, p, `${changes} missed`);
        const m = manifests(sent, who).at(-1)!;
        assert.equal(m.rest, true);
        assert.deepEqual(m.packs, [], "the packs are not sent again");
        return m;
      };
      const few = await sleep(3);
      if (full) assert.equal(few.log.length, 3);
      else assert.ok((few.copy as { since?: string }).since, "only the change");
      const many = await sleep(REPLAY_MOST + 1);
      if (full) assert.ok(many.checkpoint && !many.log.length);
      else assert.ok((many.copy as { since?: string }).since);
      assert.equal(opened, 0, "on the kernel it has");
      const audience = full ? "gm" : "everyone";
      assert.deepEqual(await (p.session as Session).scene("u:kestrel"), await gm.scene("u:kestrel", { audience }));
    }));
