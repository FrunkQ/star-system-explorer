// V10 acceptance in Node: seats and audiences. A three-empire table where
// each seat holds only its own discoveries, checked by inspecting the scenes
// the kernel builds (on the GM's machine and on a player's); disclosure is
// the GM's alone; auto-approve applies only inside its scope and fields.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { enterFacts, type AuthoredFacts } from "../src/data-views.ts";
import { GmHost, PlayerReplica, SealedHost, SealedReplica, memoryRoom, type Manifest, type Wire } from "../src/p2p.ts";
import { addSeat, checkSeats, defaultPlan, discoverIntent, fogViews, isDefaultPlan, joinLink, removeSeat, seatKeyOf, withEmbed, startIntents, updateSeat, type SeatPlan } from "../src/seats.ts";
import { observeOf } from "../src/data-views.ts";
import type { PackDoc } from "../src/physics.ts";
import { nodeKernel } from "./node-kernel.ts";

// Seat ids are minted with random letters (mintSeatId); these tests name theirs.
const same = (b: string) => b;

const root = new URL("../../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const base: PackDoc = json("packs/base-physics/pack.json");
const playerData: PackDoc = json("packages/shell/src/documents/kestrel.player-data.pack.json");
const facts: AuthoredFacts = json("packages/shell/src/documents/kestrel.player-facts.json");
const universe = { id: "kestrel", seed: "kestrel reach campaign" };
const SYS = "u:kestrel/sys:1";
const TARN = `${SYS}/body:3`;
const TARN_A = `${TARN}/body:0`;
const VAULT = `${SYS}/body:4`;
const VIEWS = ["long-range", "scanned", "survey", "rumour", "uncharted"];
const fog = { starts_with: "uncharted", discovered_view: "long-range" };

async function until(f: () => boolean, what: string) {
  for (let i = 0; i < 400; i++) {
    if (f()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail(`timed out waiting for ${what}`);
}

test("the default plan is one table and needs no seat UI; plans are checked", () => {
  const p = defaultPlan();
  assert.ok(isDefaultPlan(p));
  assert.deepEqual(checkSeats(p, { views: VIEWS }), []);
  const three = addSeat(addSeat(addSeat(p, { label: "Empire: Vesh", fog }, same), { label: "Empire: Orun", fog }, same), { label: "Empire: Kel", fog }, same);
  assert.ok(!isDefaultPlan(three));
  assert.deepEqual(three.seats.map((s) => s.id), ["table", "empire-vesh", "empire-orun", "empire-kel"]);
  assert.deepEqual(checkSeats(three, { views: VIEWS }), []);
  assert.equal(addSeat(three, { label: "Empire: Vesh" }, same).seats.at(-1)!.id, "empire-vesh-2", "ids stay unique");
  assert.match(addSeat(three, { label: "Empire: Vesh" }).seats.at(-1)!.id, /^empire-vesh-[0-9a-f]{6}$/, "a new role's id is its slug and six random letters, never the bare slug");
  const bad: SeatPlan = { ...three, seats: [...three.seats, { ...three.seats[1]!, id: "x", audience: "nobody", lens: "nope", sealed: true }] };
  const errs = checkSeats(bad, { views: VIEWS });
  assert.ok(errs.some((e) => /no audience nobody/.test(e)) && errs.some((e) => /no data view nope/.test(e)) && errs.some((e) => /no audience nobody/.test(e)), errs.join("; "));
  assert.deepEqual(removeSeat(three, "empire-orun").audiences.map((a) => a.id), ["everyone", "empire-vesh", "empire-kel"]);
  assert.deepEqual(fogViews(observeOf([playerData])!.setup), fog, "the campaign's blank view starts the fog; its before view is a discovery");
  assert.equal(fogViews({ views: [], campaign: { default_view: "a", before: "a", after: "b" } }), null);
  assert.equal(joinLink("https://v4.example/", "abcd1234"), "https://v4.example/players.html?join=abcd1234");
  assert.equal(joinLink("https://v4.example/", "abcd1234", "empire-vesh", "players.survey.screen.json"), "https://v4.example/players.html?join=abcd1234&seat=empire-vesh&screen=players.survey.screen.json");
  // The seat key rides in the fragment, never the query, so it stays out of server logs and referrers.
  const keyed = joinLink("https://v4.example/", "abcd1234", "empire-vesh", undefined, "k".repeat(24));
  assert.equal(keyed, `https://v4.example/players.html?join=abcd1234&seat=empire-vesh#key=${"k".repeat(24)}`);
  assert.equal(new URL(keyed).searchParams.get("key"), null);
  assert.equal(seatKeyOf(new URL(keyed).hash), "k".repeat(24));
  assert.equal(seatKeyOf(""), undefined);
  assert.equal(withEmbed(keyed), `https://v4.example/players.html?join=abcd1234&seat=empire-vesh&embed=1#key=${"k".repeat(24)}`);
  assert.equal(joinLink("https://v4.example/", "abcd1234", "table", undefined, "k".repeat(24)), "https://v4.example/players.html?join=abcd1234", "the table has no key");
});

test("full control: a role can become another GM screen and back, never the table or a sealed role", () => {
  let p = addSeat(defaultPlan(), { label: "Second GM" }, (b) => b);
  p = updateSeat(p, "second-gm", { fullControl: true });
  const s = p.seats.find((x) => x.id === "second-gm")!;
  assert.equal(s.authority, "gm");
  assert.equal(s.audience, "gm");
  assert.deepEqual(checkSeats(p), [], "a full-control role is a well-formed plan");
  assert.ok(s.may_send.includes("set_known"), "it may send what the GM sends (the kernel judges it as the GM: intent-parity.test.ts)");
  p = updateSeat(p, "second-gm", { fullControl: false });
  assert.equal(p.seats.find((x) => x.id === "second-gm")!.authority, "player");
  assert.equal(p.seats.find((x) => x.id === "second-gm")!.audience, "second-gm", "back to its own audience");
  assert.equal(updateSeat(p, "table", { fullControl: true }).seats.find((x) => x.id === "table")!.authority, "player", "never the table");
  const sealed = addSeat(defaultPlan(), { label: "Spy", sealed: true }, (b) => b);
  assert.equal(updateSeat(sealed, "spy", { fullControl: true }).seats.find((x) => x.id === "spy")!.authority, "player", "never a sealed role");
  const bad = { ...p, seats: p.seats.map((x) => (x.id === "second-gm" ? { ...x, authority: "gm" as const } : x)) };
  assert.ok(checkSeats(bad).some((e) => /full control sees as gm/.test(e)), "full control with a player's audience is refused");
});

test("three empires: each seat sees only its own discoveries (state inspection, GM and player side)", async () => {
  const kernels: ReturnType<typeof nodeKernel>[] = [];
  const kernel = () => {
    const k = nodeKernel();
    kernels.push(k);
    return k;
  };
  try {
    const gk = kernel();
    const gm = await Session.open(gk.client, gmSeat(), universe, [base, playerData], gk.scratch);
    const version = await gm.kernelVersion();
    const room = memoryRoom();
    const host = new GmHost(gm, room.hub("gm"), { run: "r10", kernel: version, app: "a", universe, packs: [base, playerData], opening_hash: await gm.stateHash(), clock_yr: 0, seats: defaultPlan().seats });
    assert.equal(await enterFacts(gm, facts), null);
    const everyoneBefore = await gm.scene(SYS, { audience: "everyone" });
    assert.ok(everyoneBefore.ok);

    let plan = defaultPlan();
    for (const label of ["Empire: Vesh", "Empire: Orun", "Empire: Kel"]) plan = addSeat(plan, { label, fog, names: true }, same);
    host.setState({ seats: plan.seats });
    for (const i of startIntents(plan, "u:kestrel", 0)) assert.equal((await gm.send(i)).status, "applied");
    const aud = (id: string) => plan.audiences.find((a) => a.id === id)!;
    const sees = async (s: Session, audience: string) => {
      const r = await s.scene(SYS, { audience });
      assert.ok(r.ok, r.ok ? "" : r.message);
      return r.scene.subjects.map((x) => x.address).sort();
    };
    for (const a of ["empire-vesh", "empire-orun", "empire-kel"]) assert.deepEqual(await sees(gm, a), [], `${a} starts knowing nothing`);

    // Vesh finds Tarn (its moon comes with it); Orun finds Vault; Kel charts the whole system.
    for (const [a, at] of [["empire-vesh", TARN], ["empire-orun", VAULT], ["empire-kel", SYS]] as const) {
      assert.equal((await gm.send(discoverIntent(aud(a), at, true, "long-range", 0))).status, "applied");
    }
    assert.deepEqual(await sees(gm, "empire-vesh"), [TARN, TARN_A]);
    assert.deepEqual(await sees(gm, "empire-orun"), [VAULT]);
    assert.deepEqual(await sees(gm, "empire-kel"), [SYS, TARN, TARN_A, VAULT].sort());
    const everyoneAfter = await gm.scene(SYS, { audience: "everyone" });
    assert.ok(everyoneAfter.ok);
    assert.equal(everyoneAfter.hash, everyoneBefore.hash, "the table's scene is untouched by the empires' grants");
    // The discovered view is the long-range one: names, not scan data.
    const vesh = await gm.scene(SYS, { audience: "empire-vesh" });
    assert.ok(vesh.ok && vesh.scene.subjects.every((s) => s.view === "long-range"));

    // A Vesh player's own kernel, replaying the GM's events, builds the same Vesh scene and nothing more.
    const open = async (m: Manifest) => {
      const k = kernel();
      return Session.open(k.client, m.seats.find((x) => x.id === m.you)!, m.universe, m.packs, k.scratch);
    };
    const p = new PlayerReplica(room.hub("vesh-1"), open, { kernel: version, app: "a", now: () => 0 });
    // A seat's link carries its key: the GM's machine joins the screen as that seat only with it.
    p.join({ id: "scr-vesh-1", name: "Vesh 1", role: "empire-vesh" }, host.seatKey("empire-vesh"));
    await until(() => p.status.state === "live", "Vesh live");
    assert.equal(p.session!.seat.audience, "empire-vesh");
    assert.deepEqual(await sees(p.session!, "empire-vesh"), [TARN, TARN_A]);
    const two = new PlayerReplica(room.hub("vesh-2"), open, { kernel: version, app: "a", now: () => 0 });
    two.join({ id: "scr-vesh-2", name: "Vesh 2", role: "empire-vesh" }, host.seatKey("empire-vesh"));
    await until(() => two.status.state === "live", "second Vesh window live");

    // Taking a discovery back is another event; both Vesh windows follow it in step.
    await gm.send(discoverIntent(aud("empire-vesh"), TARN, false, "long-range", 0));
    await until(() => (p.status as { seq?: number }).seq === host.state().seq && (two.status as { seq?: number }).seq === host.state().seq, "both windows in step");
    assert.deepEqual(await sees(p.session!, "empire-vesh"), []);
    assert.equal(await p.session!.stateHash(), await two.session!.stateHash());
    assert.equal(await p.session!.stateHash(), await gm.stateHash());

    // Disclosure is the GM's: a player seat can never grant itself a view, even through the GM.
    const grab = await p.request({ kind: "set_value", address: SYS, field: "observe.view.empire-vesh", value: "survey", at_yr: 0 });
    assert.equal(grab.ok, false);
    const forger = room.hub("forger");
    let forged: { status?: string; reason?: string } | null = null;
    forger.onMessage((m) => (m.t === "answer" && m.to === "forger" ? (forged = m) : null));
    forger.send({ t: "request", run: "r10", from: "forger", seat: "empire-vesh", id: "x", intent: { kind: "set_value", address: SYS, field: "observe.view.empire-vesh", value: "survey", at_yr: 0 } });
    await until(() => forged !== null, "forged answered");
    assert.equal(forged!.status, "declined");
    assert.match(forged!.reason!, /not joined/, "a screen that never joined is no seat at all");
  } finally {
    await Promise.all(kernels.map((k) => k.close()));
  }
});

test("auto-approve applies only inside its scope and fields; the rest waits for the GM", async () => {
  const kernels: ReturnType<typeof nodeKernel>[] = [];
  const kernel = () => {
    const k = nodeKernel();
    kernels.push(k);
    return k;
  };
  try {
    const gk = kernel();
    const gm = await Session.open(gk.client, gmSeat(), universe, [base, playerData], gk.scratch);
    const version = await gm.kernelVersion();
    const room = memoryRoom();
    const plan = addSeat(defaultPlan(), { label: "Survey ship", names: true, autoNames: [TARN] }, same);
    const seat = plan.seats.at(-1)!;
    // The one intent rule, in the GM's kernel, for this seat.
    assert.deepEqual(await gm.judge({ kind: "set_value", address: TARN_A, field: "name", value: "x", at_yr: 0 }, seat), { action: "apply" }, "inside the scope (moons included)");
    assert.equal((await gm.judge({ kind: "set_value", address: VAULT, field: "name", value: "x", at_yr: 0 }, seat)).action, "ask_gm");
    assert.equal((await gm.judge({ kind: "set_value", address: TARN, field: "body.mass", value: 1, at_yr: 0 }, seat)).action, "ask_gm", "only the named fields");
    assert.equal((await gm.judge({ kind: "set_value", address: TARN, field: "observe.view", value: "survey", at_yr: 0 }, { ...seat, auto_approve: [{ intent: "set_value", scope: [SYS] }] })).action, "refuse");

    const host = new GmHost(gm, room.hub("gm"), { run: "ra", kernel: version, app: "a", universe, packs: [base, playerData], opening_hash: await gm.stateHash(), clock_yr: 0, seats: plan.seats });
    const open = async (m: Manifest) => {
      const k = kernel();
      return Session.open(k.client, m.seats.find((x) => x.id === m.you)!, m.universe, m.packs, k.scratch);
    };
    const p = new PlayerReplica(room.hub("ship"), open, { kernel: version, app: "a", now: () => 0 });
    p.join({ id: "scr-ship", name: "Ship", role: seat.id }, host.seatKey(seat.id));
    await until(() => p.status.state === "live", "live");
    assert.ok((await p.request({ kind: "set_value", address: TARN, field: "name", value: "Haven", at_yr: 0 })).ok);
    await until(() => p.requests()[0]!.status === "approved" && host.state().seq === 1, "applied without the GM");
    assert.equal(host.requests().length, 0);
    assert.ok((await p.request({ kind: "set_value", address: VAULT, field: "name", value: "Anvil", at_yr: 0 })).ok);
    await until(() => host.requests().length === 1, "outside the scope it waits");
    assert.equal(host.state().seq, 1);
    await until(() => (p.status as { seq?: number }).seq === 1, "player replayed");
    assert.equal(await p.session!.stateHash(), await gm.stateHash());
  } finally {
    await Promise.all(kernels.map((k) => k.close()));
  }
});

test("a sealed seat's device receives no seed and no unfiltered fact", async () => {
  const gk = nodeKernel();
  try {
    const gm = await Session.open(gk.client, gmSeat(), universe, [base, playerData], gk.scratch);
    const version = await gm.kernelVersion();
    const shared = memoryRoom();
    const plan = addSeat(defaultPlan(), { label: "Empire: Vesh", fog, names: true, sealed: true }, same);
    const seat = plan.seats.at(-1)!;
    assert.equal(seat.sealed, true);
    assert.deepEqual(checkSeats(plan, { views: VIEWS }), []);
    const host = new GmHost(gm, shared.hub("gm"), { run: "rs", kernel: version, app: "a", universe, packs: [base, playerData], opening_hash: await gm.stateHash(), clock_yr: 0, seats: plan.seats });
    assert.equal(await enterFacts(gm, facts), null);
    for (const i of startIntents(plan, "u:kestrel", 0)) assert.equal((await gm.send(i)).status, "applied");

    // The sealed seat finds the shared room: it is not served there.
    const sneak = shared.hub("sneak");
    const heardShared: Wire[] = [];
    sneak.onMessage((m) => heardShared.push(m));
    sneak.send({ t: "hello", from: "sneak", protocol: "sse.p2p/1", seat: seat.id });
    await new Promise((r) => setTimeout(r, 30));
    assert.ok(!heardShared.some((m) => m.t === "manifest"), "no manifest for a sealed seat");

    // Its own room: scenes only.
    const room = memoryRoom();
    const sealedHost = new SealedHost(gm, host, room.hub("gm"), { seat, scope: SYS, app: "a", clock_yr: 0, data_views: VIEWS });
    const device = room.hub("vesh-tablet");
    const heard: Wire[] = [];
    device.onMessage((m) => heard.push(structuredClone(m)));
    let t = 0;
    const p = new SealedReplica(device, seat.id, { app: "a", now: () => t });
    p.join();
    await until(() => p.status.state === "live", "sealed seat live");
    assert.deepEqual(p.scene!.subjects, [], "knows nothing yet");

    await gm.send(discoverIntent(plan.audiences.at(-1)!, TARN, true, "long-range", 0));
    await until(() => (p.scene?.subjects.length ?? 0) > 0, "discovery arrives as a scene");
    assert.deepEqual(p.scene!.subjects.map((x) => x.address).sort(), [TARN, TARN_A]);

    // A request goes to the GM's queue and its answer comes back through the sealed room.
    assert.ok((await p.request({ kind: "set_value", address: TARN, field: "name", value: "Haven", at_yr: 0 })).ok);
    await until(() => host.requests().length === 1, "GM sees it");
    await host.approve(host.requests()[0]!.id, "vesh-tablet");
    await until(() => p.requests()[0]?.status === "approved", "approved");
    await until(() => JSON.stringify(p.scene).includes("Haven"), "renamed scene");

    // Everything the device ever received: no seed, no packs, no log, no fact it was not shown.
    const all = JSON.stringify(heard);
    assert.ok(!all.includes(universe.seed), "no seed");
    assert.ok(!all.includes('"packs"') && !all.includes('"log"') && !all.includes('"entry"') && !all.includes('"intent"'), "no packs, log or intents");
    assert.ok(!all.includes("Vault") && !all.includes(VAULT), "nothing about what Vesh has not found");
    assert.ok(heard.every((m) => ["sealed", "scene", "answer", "beat", "bye", "hello", "request"].includes(m.t)), [...new Set(heard.map((m) => m.t))].join());

    // Held (Switchboard): an empty scene and the card's words, nothing of the place; released, the place comes back.
    await sealedHost.setShown({ off: true, card: "Signal lost" });
    await until(() => p.held === "Signal lost", "held");
    assert.deepEqual(p.scene!.subjects, [], "nothing of the place behind the card");
    await sealedHost.setShown({ scope: SYS });
    await until(() => p.held === null && JSON.stringify(p.scene).includes("Haven"), "released");

    // The GM goes: read only on the last scene.
    sealedHost.close();
    await until(() => p.status.state === "offline", "offline");
    assert.ok(JSON.stringify(p.scene).includes("Haven"));
  } finally {
    await gk.close();
  }
});

test("the role card (PB7): a role may share another's knowledge; changes keep the seat's id; one layout per role", async () => {
  const { addSeat, defaultPlan, oneLayoutPerRole, updateSeat } = await import("../src/seats.ts");
  let p = addSeat(defaultPlan(), { label: "Bridge" }, same);
  p = addSeat(p, { label: "Telescope", audience: "bridge" }, same);
  assert.deepEqual(
    p.audiences.map((a) => a.id),
    ["everyone", "bridge"],
    "no audience of its own",
  );
  assert.equal(p.seats.find((s) => s.id === "telescope")!.audience, "bridge");
  p = updateSeat(p, "bridge", { label: "Command", names: true, autoNames: ["u:k"], brand: { name: "Vesh Navy" }, screen: "players.survey.screen.json", embedOrigins: ["https://vtt.example"] });
  const c = p.seats.find((s) => s.id === "bridge")!;
  assert.equal(c.label, "Command");
  assert.equal(p.audiences.find((a) => a.id === "bridge")!.label, "Command", "its own audience is renamed with it");
  assert.deepEqual(c.may_send, ["set_value"]);
  assert.deepEqual(c.auto_approve, [{ intent: "set_value", scope: ["u:k"], fields: ["name"] }]);
  assert.deepEqual([c.brand, c.screens, c.embed_origins], [{ name: "Vesh Navy" }, ["players.survey.screen.json"], ["https://vtt.example"]]);
  p = updateSeat(p, "bridge", { names: false, brand: null, screen: null, embedOrigins: [] });
  const d = p.seats.find((s) => s.id === "bridge")!;
  assert.deepEqual([d.may_send, d.auto_approve, d.brand, d.screens, d.embed_origins], [[], undefined, undefined, undefined, undefined]);
  assert.equal(updateSeat(p, "nobody", { label: "x" }), p);
  // The interface a role wears (AT14): a kit and one of its palettes; another kit forgets the palette.
  p = updateSeat(p, "bridge", { kit: "sse.kit.hauler", palette: "sse.palette.amber" });
  assert.deepEqual([p.seats[1]!.kit, p.seats[1]!.palette], ["sse.kit.hauler", "sse.palette.amber"]);
  assert.equal(updateSeat(p, "bridge", { kit: "sse.kit.hauler" }).seats[1]!.palette, "sse.palette.amber", "the same kit keeps its palette");
  assert.equal(updateSeat(p, "bridge", { kit: "sse.kit.corporate" }).seats[1]!.palette, undefined);
  const bare = updateSeat(p, "bridge", { kit: null }).seats[1]!;
  assert.deepEqual([bare.kit, bare.palette], [undefined, undefined]);
  const { checkSeats } = await import("../src/seats.ts");
  assert.deepEqual(checkSeats(p).filter((e) => /kit|palette/.test(e)), []);
  assert.equal(checkSeats({ ...p, seats: p.seats.map((x) => (x.id === "bridge" ? { ...x, kit: "Hauler Kit!" } : x)) }).filter((e) => /kit id/.test(e)).length, 1);
  assert.equal(checkSeats({ ...p, seats: p.seats.map((x) => (x.id === "bridge" ? { ...x, kit: undefined } : x)) }).filter((e) => /palette with no kit/.test(e)).length, 1);
  // The letterhead's two brand fields (AT6): an accent colour and a motto, checked.
  const { checkBrand } = await import("../src/brand.ts");
  assert.deepEqual(checkBrand({ name: "Hauler Co", accent: "#c0392b", motto: "Moving cargo since 2240" }), []);
  assert.equal(checkBrand({ name: "Hauler Co", accent: "red", motto: "x".repeat(61) }).length, 2);
  // A seat with two screens becomes two roles sharing its audience.
  const two = addSeat(defaultPlan(), { label: "Vesh", screens: ["players.screen.json", "players.survey.screen.json"] }, same);
  const one = oneLayoutPerRole(two);
  assert.deepEqual(
    one.seats.map((s) => [s.id, s.label, s.audience, s.screens]),
    [
      ["table", "Table", "everyone", undefined],
      ["vesh", "Vesh", "vesh", ["players.screen.json"]],
      ["vesh-survey", "Vesh: survey", "vesh", ["players.survey.screen.json"]],
    ],
  );
  assert.equal(oneLayoutPerRole(one), one);
});
