// SS1: the ship tests' kernel. A ship's figures are the kernel's `ship_sums` (crates/sse-kernel/src/ship_sums.rs), so
// the designer, builder and broker tests ask a real kernel for them, with the base packs loaded (base-parts and
// base-ships are the kernel's built-in floor).
import { readFileSync } from "node:fs";
import { Session } from "../../ui-contract/src/session.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import { bundlePack, type ShipNeeds, type ShipSums, type ShipSumsAsk } from "../../ui-contract/src/index.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";

export const packOf = (n: string) => JSON.parse(readFileSync(new URL(`../../../packs/${n}/pack.json`, import.meta.url), "utf8"));

export interface ShipKernel {
  session: Session;
  sums(ask: ShipSumsAsk): Promise<ShipSums>;
  needs(ship: unknown, more?: Omit<ShipSumsAsk, "ship" | "build">): Promise<ShipNeeds>;
  close(): Promise<number>;
}

/** A kernel with base-physics and base-reference loaded, plus any packs named or given. */
export async function shipKernel(more: readonly (string | object)[] = []): Promise<ShipKernel> {
  const k = nodeKernel();
  const docs = ["base-physics", "base-reference", ...more].map((p) => (typeof p === "string" ? packOf(p) : p));
  const session = await Session.open(k.client, gmSeat(), { id: "ship", seed: "ship" }, docs as never);
  const sums = async (ask: ShipSumsAsk) => {
    const r = await session.shipSums(ask);
    if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
    return r.sums;
  };
  return { session, sums, needs: async (ship, m = {}) => (await sums({ ship, ...m })).needs, close: k.close };
}

/** The kernel's needs for each ship, asked once and the kernel closed: for tests that only draw. */
export async function needsOnce<T extends Record<string, unknown>>(ships: T): Promise<{ [K in keyof T]: ShipNeeds }> {
  const k = await shipKernel();
  try {
    const out = {} as { [K in keyof T]: ShipNeeds };
    for (const [id, s] of Object.entries(ships)) out[id as keyof T] = await k.needs(s);
    return out;
  } finally {
    await k.close();
  }
}

/** A pack holding builds' parts files (as Sol today holds its historic parts and rockets), bundled as the shell loads
 * a store pack, so the kernel's palette has them. */
export function heldPack(files: Record<string, unknown>): object {
  const pack = { format: "sse.pack/2", id: "sse.test.held", version: "0.0.1", kind: ["universe"], kernel_range: "^0.1", licence: "Apache-2.0", about: { summary: "Held parts" }, provides: { other: { files: { builds: "builds/" }, builds: { parts: Object.keys(files) } } } };
  const got = bundlePack(pack, (p: string) => (files[p] ?? null) as never, () => Object.keys(files));
  if (got.problems.length) throw new Error(got.problems.join("; "));
  return got.pack;
}
