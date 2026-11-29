// Start fresh and Clear all data forget the campaign for good on this page: an autosave already in flight when the
// GM pressed must not write it back before the reload (main's campaign and fresh browser checks, 29 Nov 2026).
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
(globalThis as { indexedDB?: unknown }).indexedDB = {
  deleteDatabase: () => {
    const r: { onsuccess?: () => void } = {};
    setTimeout(() => r.onsuccess?.(), 5);
    return r;
  },
};

const { CAMPAIGN_KEY, writeStored } = await import("../../packages/shell/src/campaign-store.ts");
const { clearAll } = await import("../../packages/shell/src/your-data.ts");

test("a save that lands while everything is being cleared is refused, so the forgotten campaign stays gone", async () => {
  const save = { schema: "sse.campaign-save/1", root: "u:kestrel" } as never;
  assert.equal(writeStored(save), null, "saves are kept before a clear");
  assert.ok(store.has(CAMPAIGN_KEY));
  const clearing = clearAll();
  // The autosave that was already past its timer finishes now, between the clear and the reload.
  assert.notEqual(writeStored(save), null, "refused once the clear has begun");
  await clearing;
  assert.equal(writeStored(save), "this campaign is being forgotten");
  assert.equal(store.has(CAMPAIGN_KEY), false, "the campaign the GM forgot is not kept again");
});
