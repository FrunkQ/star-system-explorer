// Clear all data always gets to its reload (CI 16 Dec 2026: on Firefox a delete held behind a write fired nothing).
import { test } from "node:test";
import assert from "node:assert/strict";
import { forget } from "../../packages/shell/src/your-data.ts";

type Req = { onsuccess: null | (() => void); onerror: null | (() => void); onblocked: null | (() => void) };
const idb = (then?: (r: Req) => void) => ({
  deleteDatabase: () => {
    const r: Req = { onsuccess: null, onerror: null, onblocked: null };
    if (then) setTimeout(() => then(r), 5);
    return r as unknown as IDBOpenDBRequest;
  },
});

test("a delete that never answers still lets Clear all go on", async () => {
  const t0 = Date.now();
  await forget("sse-packs", idb(), 50);
  assert.ok(Date.now() - t0 >= 45, "it waited for the delete first");
});

test("a delete that answers, or is blocked, settles at once", async () => {
  for (const ev of ["onsuccess", "onblocked", "onerror"] as const) {
    const t0 = Date.now();
    await forget("sse-packs", idb((r) => r[ev]?.()), 5000);
    assert.ok(Date.now() - t0 < 1000, ev);
  }
});

test("no IndexedDB at all (a private window) settles at once", async () => {
  await forget("sse-packs", undefined, 5000);
});
