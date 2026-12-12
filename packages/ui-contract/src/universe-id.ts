// Every campaign its own universe (launch review 3.2, Alex 7 Dec 2026).
//
// A universe is named by two things: its seed (its identity: the kernel keys every draw on the seed and the address
// BELOW the root, so the id never reaches a random number) and its id (a label, the `u:<id>` root of every address).
// A new campaign mints a fresh seed and takes an id made from that seed, so two campaigns with the same seed are the
// same universe and anything still keyed on a whole address follows the seed too.
//
// The Kestrel campaign is the sample: a first visit opens it (u:kestrel, seed "kestrel reach campaign"), and its
// hand-made home system is re-rooted under any campaign's id, so a new universe still opens on a known place while
// everything drawn around it comes from its own seed.

export interface UniverseIdentity {
  /** The universe's id: its addresses start `u:<id>`. A label only. */
  id: string;
  /** The seed text the kernel makes the universe from: the universe's identity. */
  seed: string;
}

/** The sample campaign's universe, as the fixture scene names it. */
export const SAMPLE_UNIVERSE: UniverseIdentity = { id: "kestrel", seed: "kestrel reach campaign" };

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";

/** FNV-1a 64 of a text, as a bigint: a label hash only (nothing secret or drawn rests on it). */
function fnv64(text: string): bigint {
  let h = 0xcbf29ce484222325n;
  for (const b of new TextEncoder().encode(text)) {
    h ^= BigInt(b);
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h;
}

/** The id a seed's universe is labelled with: "c" and ten base-32 letters of the seed's hash. */
export function universeIdOf(seed: string): string {
  let h = fnv64(seed);
  let out = "c";
  for (let i = 0; i < 10; i++) {
    out += BASE32[Number(h & 31n)];
    h >>= 5n;
  }
  return out;
}

/** A fresh seed: twenty base-32 letters (100 bits) from the device's random source. */
export function freshSeed(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  return Array.from(random(20), (b) => BASE32[b & 31]).join("");
}

/** A new campaign's universe: the seed given (trimmed; a GM may type one), else a fresh one, and the id made from it. */
export function mintUniverse(seed?: string | null): UniverseIdentity {
  const s = seed?.trim() || freshSeed();
  return { id: universeIdOf(s), seed: s };
}

/** Problems with a universe identity read from a save or a link, as sentences; empty when it can be opened. */
export function checkUniverse(u: unknown): string[] {
  const x = u as Partial<UniverseIdentity> | null;
  if (!x || typeof x !== "object") return ["no universe"];
  const out: string[] = [];
  if (typeof x.id !== "string" || !/^[A-Za-z0-9._:@-]+$/.test(x.id)) out.push("its universe id is not a valid address key");
  if (typeof x.seed !== "string" || !x.seed) out.push("its seed is missing");
  return out;
}

/**
 * A document with its universe root moved: every `u:<from>` that starts an address (followed by `/` or the end of
 * the text) becomes `u:<to>`. For the sample's fixture documents (scene, recorded facts) under a campaign's own id.
 */
export function reroot<T>(doc: T, from: string, to: string): T {
  if (from === to) return doc;
  const esc = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const text = JSON.stringify(doc).replace(new RegExp(`u:${esc}(?=[/"])`, "g"), `u:${to}`);
  return JSON.parse(text) as T;
}

/** The universe a kept save belongs to: its campaign block where it has one, else its export's root and seed. */
export function universeOfSave(save: unknown): UniverseIdentity | null {
  const d = save as { campaign?: { universe?: unknown; seed?: unknown }; root?: unknown; export?: { root?: unknown; seed?: unknown } } | null;
  if (!d || typeof d !== "object") return null;
  const fromRoot = (r: unknown) => (typeof r === "string" && r.startsWith("u:") ? r.slice(2) : undefined);
  const id = typeof d.campaign?.universe === "string" ? fromRoot(d.campaign.universe) ?? d.campaign.universe : fromRoot(d.root ?? d.export?.root);
  const seed = typeof d.campaign?.seed === "string" ? d.campaign.seed : typeof d.export?.seed === "string" ? d.export.seed : undefined;
  const u = { id, seed };
  return checkUniverse(u).length ? null : (u as UniverseIdentity);
}
