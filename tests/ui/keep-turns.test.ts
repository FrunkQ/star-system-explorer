// Keeping a save and letting go of what no save names take turns, and a page opening another campaign keeps nothing
// after it (saves e2e line 79, Firefox, 9 to 11 Dec 2026: a file opened in a fresh browser just after its first autosave
// reopened without its events, because the autosave's clean-up deleted them as the file's save was being kept).
import { test } from "node:test";
import assert from "node:assert/strict";

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};

// A small IndexedDB: one store per database, each request answered a tick later, as a real one is.
const dbs = new Map<string, Map<string, unknown>>();
const later = (f: () => void) => setTimeout(f, 1);
function request<T>(tx: { done: () => void }, get: () => T) {
  const r: { result?: T; onsuccess?: () => void } = {};
  later(() => ((r.result = get()), r.onsuccess?.(), tx.done()));
  return r;
}
(globalThis as { indexedDB?: unknown }).indexedDB = {
  open(name: string) {
    const r: { result?: unknown; onsuccess?: () => void; onupgradeneeded?: () => void } = {};
    later(() => {
      const fresh = !dbs.has(name);
      if (fresh) dbs.set(name, new Map());
      const data = dbs.get(name)!;
      r.result = {
        createObjectStore: () => ({}),
        close: () => {},
        transaction() {
          const tx: { oncomplete?: () => void; onerror?: () => void; onabort?: () => void; done: () => void; objectStore: () => unknown } = {
            done: () => later(() => tx.oncomplete?.()),
            objectStore: () => ({
              count: (k: string) => request(tx, () => (data.has(k) ? 1 : 0)),
              get: (k: string) => request(tx, () => data.get(k)),
              put: (v: unknown, k: string) => request(tx, () => (data.set(k, v), k)),
              delete: (k: string) => request(tx, () => (data.delete(k), undefined)),
              getAllKeys: () => request(tx, () => [...data.keys()]),
            }),
          };
          return tx;
        },
      };
      if (fresh) r.onupgradeneeded?.();
      r.onsuccess?.();
    });
    return r;
  },
};

const { CAMPAIGN_KEY, PACK_DB, keepForReload, keepSave, pruneKeptPacks } = await import("../../packages/shell/src/campaign-store.ts");
const { PACKED_EVENTS, toBase64 } = await import("../../packages/ui-contract/src/index.ts");

const packed = (n: number) => ({ format: PACKED_EVENTS, count: n, base64: toBase64(new Uint8Array(64).fill(n)) });
const save = (n: number, pack?: object) =>
  ({ schema: "sse.campaign-save/1", root: "u:kestrel", state_hash: `h${n}`, export: { events: packed(n) }, ...(pack ? { stack: { added: [pack] } } : {}) }) as never;
const kept = () => JSON.parse(store.get(CAMPAIGN_KEY) ?? "null");
const idb = () => dbs.get(PACK_DB) ?? new Map();

test("a clean-up started while an opened file is being kept leaves that file's events and pack in place", async () => {
  // The fresh browser's first autosave has kept its own campaign.
  assert.equal(await keepSave(save(1)), null);
  const before = new Set(idb().keys());
  // The GM opens a file; while its save is being kept, that autosave's clean-up starts.
  const opening = keepForReload(save(2, { id: "paper.pack", version: "1.0.0", provides: [] }));
  while ([...idb().keys()].every((k) => before.has(k))) await new Promise((r) => setTimeout(r, 0));
  const cleaning = pruneKeptPacks();
  assert.equal(await opening, null, "the opened file is kept");
  await cleaning;
  const k = kept();
  assert.equal(k.state_hash, "h2");
  assert.ok(idb().has(k.export.events.sha256), "its events are still kept for the reload");
  assert.ok(idb().has(k.stack.added[0].sha256), "its pack is still kept for the reload");
});

test("an autosave that finishes after another campaign was kept to open is refused", async () => {
  const k = kept();
  assert.notEqual(await keepSave(save(3)), null, "nothing is kept once another campaign is being opened");
  assert.equal(kept().state_hash, "h2", "the opened campaign is what the reload finds");
  await pruneKeptPacks();
  assert.ok(idb().has(k.export.events.sha256) && idb().has(k.stack.added[0].sha256), "a later clean-up lets the reload decide");
});

test("a save's record and its state are of one moment: a change landing between the two is in both", async () => {
  const { recordOf } = await import("../../packages/shell/src/campaign-store.ts");
  let events = 46;
  let lands = 1;
  const session = {
    stateHash: async () => `state of ${events}`,
    // A change lands just after the record has been read, as a scan's points did (surface-map e2e, 1 Jan 2027).
    exportChronicle: async () => {
      const read = { ok: true as const, export: { events } };
      if (lands-- > 0) events++;
      return read;
    },
  };
  assert.deepEqual(await recordOf(session), { record: { ok: true, export: { events: 47 } }, state_hash: "state of 47" });
  assert.equal(await recordOf({ stateHash: session.stateHash, exportChronicle: async () => ({ ok: false as const }) }), null);
});
