// The goes list (push to the store, PS1, design section 7): a campaign seeded with a marked string in every stays and
// asks place, and in sections the list has never heard of, is pushed with every tick off and the bytes are searched.
// The store runs the same table (crates/sse-pack/push-goes.json), so a hand-built upload gets the same treatment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedLicences, builtOnFor, campaignForPush, campaignVerdict, DEFAULT_LICENCE, licenceOf, LICENCES, packForPush, TICKS } from "../../packages/ui-contract/src/push-goes.ts";

const MARK = (where: string) => `MARK-${where}-MARK`;

/** A /2 campaign save with every section the app writes filled in, marks wherever nothing may leave unasked. */
function seeded() {
  return {
    schema: "sse.campaign-save/2",
    campaign: { id: "c-1" },
    made_by: { app: "4.0.0" },
    saved_at: "2026-12-09T12:00:00Z",
    title: "Kestrel Reach",
    root: "u:abc",
    state_hash: "h",
    export: {
      format: "sse.chronicle-export/1",
      root: "u:abc",
      events: [{ id: "e1", kind: "k", cbor: "00" }],
      record: [{ id: "r1", kind: "note", cbor: MARK("gm-record") }],
      record_head: MARK("gm-record-head"),
      future_secret: MARK("export-unknown"),
    },
    workspace: {
      applied: { a: { value: 1, display: "1", event_id: "e1" } },
      undo: [{ note: MARK("undo") }],
      redo: [{ note: MARK("redo") }],
      now_yr: 2351,
      party: { name: MARK("party") },
      bookmarks: [{ name: MARK("bookmark") }],
      playbook: { steps: [MARK("playbook")] },
      unread: { bookmarks: [MARK("unread")] },
      credits: [{ text: "mine" }],
      someday_section: MARK("workspace-unknown"),
    },
    stack: { added: [], campaign: null, changes: [] },
    seats: { seats: [{ name: MARK("seat-name"), key: MARK("seat-key") }], audiences: [] },
    assets: { items: [{ name: MARK("picture") }] },
    record_public: true,
    agent_keys: { anthropic: MARK("agent-key") },
    kept_results: MARK("cache"),
  };
}

const STAYS = ["undo", "redo", "unread", "seat-name", "seat-key", "agent-key", "cache", "export-unknown", "workspace-unknown"];
const ASKS = ["gm-record", "gm-record-head", "party", "bookmark", "playbook", "picture"];

test("with every tick off, no marked string leaves", () => {
  const { doc, left } = campaignForPush(seeded());
  const bytes = JSON.stringify(doc);
  for (const m of [...STAYS, ...ASKS]) assert.ok(!bytes.includes(MARK(m)), `${m} leaked`);
  // The campaign itself goes.
  assert.equal(doc.title, "Kestrel Reach");
  assert.deepEqual((doc.export as { events: unknown[] }).events.length, 1);
  assert.equal(doc.licence, DEFAULT_LICENCE);
  // The GM's own "include notes" flag is the tick's to set, not the save's.
  assert.equal(doc.record_public, undefined);
  // Each thing left behind is named with a reason, for the sheet.
  const paths = left.map((l) => l.path);
  for (const p of ["workspace.undo", "seats", "agent_keys", "export.future_secret", "workspace.someday_section", "assets"]) assert.ok(paths.includes(p), p);
});

test("each tick brings exactly its own things and nothing that stays", () => {
  const all = TICKS.map((t) => t.id);
  const { doc } = campaignForPush(seeded(), { ticks: all });
  const bytes = JSON.stringify(doc);
  for (const m of ASKS) assert.ok(bytes.includes(MARK(m)), `${m} should go when ticked`);
  for (const m of STAYS) assert.ok(!bytes.includes(MARK(m)), `${m} leaked with every tick on`);
  assert.equal(doc.record_public, true);
  const notes = JSON.stringify(campaignForPush(seeded(), { ticks: ["gm-notes"] }).doc);
  assert.ok(notes.includes(MARK("gm-record")) && !notes.includes(MARK("party")) && !notes.includes(MARK("picture")));
});

test("the table never lets a whole container through by accident", () => {
  // Unknown paths stay, and a path with named children is a container.
  assert.equal(campaignVerdict("workspace.someday_section"), "stays");
  assert.equal(campaignVerdict("seats"), "stays");
  assert.equal(campaignVerdict("export.record"), "asks");
  // Every ask names a tick that exists.
  for (const p of ["export.record", "workspace.party", "assets"]) assert.equal(campaignVerdict(p), "asks");
});

test("a pack keeps only its manifest's fields", () => {
  const { doc, left } = packForPush({ format: "sse.pack/2", id: "alex.a", version: "1.0.0", licence: "CC0-1.0", provides: { other: {} }, secret: MARK("pack") });
  assert.ok(!JSON.stringify(doc).includes("MARK"));
  assert.deepEqual(left.map((l) => l.path), ["secret"]);
});

test("licences: the list, the default, and unknown words read as all rights reserved", () => {
  assert.deepEqual(LICENCES.map((l) => l.id), ["CC-BY-4.0", "CC-BY-SA-4.0", "CC-BY-NC-4.0", "CC0-1.0", "all-rights-reserved"]);
  assert.equal(DEFAULT_LICENCE, "CC-BY-4.0");
  assert.equal(licenceOf("Do what you like").copy, false);
});

test("a copy of share-alike work cannot be given CC BY; a copy of closed work cannot go at all (PS6)", () => {
  const sa = builtOnFor({ pack: "kestrel.yards", version: "1.2.0", maker: "kestrel", licence: "CC-BY-SA-4.0" });
  const a = allowedLicences(sa);
  assert.deepEqual(a.allowed.map((l) => l.id), ["CC-BY-SA-4.0"]);
  assert.ok(!a.allowed.some((l) => l.id === "CC-BY-4.0"));
  // Share-alike two copies deep still carries forward.
  const deep = builtOnFor({ pack: "alex.fork", version: "0.1.0", licence: "CC-BY-SA-4.0", built_on: sa });
  assert.equal(deep[0]!.built_on![0]!.pack, "kestrel.yards");
  assert.deepEqual(allowedLicences(deep).allowed.map((l) => l.id), ["CC-BY-SA-4.0"]);
  assert.deepEqual(allowedLicences(builtOnFor({ pack: "x.nc", version: "1.0.0", licence: "CC-BY-NC-4.0" })).allowed.map((l) => l.id), ["CC-BY-NC-4.0"]);
  const closed = allowedLicences(builtOnFor({ pack: "x.paid", version: "1.0.0", licence: "all-rights-reserved" }));
  assert.equal(closed.allowed.length, 0);
  assert.match(closed.refused!, /cannot be published/);
  // The list only grows: copying the same source again adds nothing, and nothing is ever taken out.
  assert.equal(builtOnFor({ pack: "kestrel.yards", version: "1.2.0" }, sa).length, 1);
});
