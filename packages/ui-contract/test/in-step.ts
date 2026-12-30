// A player's screen holds its audience's copy of the campaign, never the campaign's own state hash or how many changes
// there have been. So "in step" is: the GM's machine has nothing more to send it, and it holds what it was last sent.
import assert from "node:assert/strict";
import type { GmHost, PlayerReplica } from "../src/p2p.ts";

export async function inStep(host: GmHost, peer: string, p: PlayerReplica, what: string, ms = 30_000): Promise<void> {
  for (let i = 0; i < ms / 20; i++) {
    await host.upToDate();
    const sent = host.sent(peer);
    if (sent && p.status.state === "live" && p.status.seq === sent.seq && p.status.state_hash === sent.state_hash) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail(`timed out waiting for ${what}: ${JSON.stringify([p.status, host.sent(peer), host.state().problem])}`);
}
