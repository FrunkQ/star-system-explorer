// Launch review 3.1: a kernel names its build by the SHA-256 of its own wasm bytes (the worker hashes what it
// compiles and stamps the kernel), and says its generator epoch. The room's "kernel must match" check reads it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);

test("the kernel's build is the hash of its wasm bytes, and it says its epoch", async () => {
  const k = nodeKernel();
  try {
    const want = createHash("sha256").update(readFileSync(new URL("packages/kernel-client/wasm/sse_wasm_bg.wasm", root))).digest("hex");
    const s = await Session.open(k.client, gmSeat(), { id: "t", seed: "t" }, [JSON.parse(readFileSync(new URL("packs/base-physics/pack.json", root), "utf8"))], k.scratch);
    const id = await s.kernelIdentity();
    assert.equal(id.build, want);
    assert.equal(await s.kernelVersion(), want, "the room compares builds, not the crate version");
    assert.equal(id.version, "0.1.0");
    assert.ok(typeof id.epoch === "number" && id.epoch >= 1, `epoch ${id.epoch}`);
  } finally {
    await k.close();
  }
});
