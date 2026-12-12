// The JavaScript half of the contract test. Same expansion rules as
// crates/sse-kernel/src/contract.rs; responses must match the golden lines
// byte for byte.
import type { KernelClient } from "./client.ts";

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

function expand(v: Json, packs: Record<string, Json>, branch: string): Json {
  if (typeof v === "string") {
    if (v === "$branch") return branch;
    if (v.startsWith("$pack:")) {
      const p = packs[v.slice(6)];
      if (p === undefined) throw new Error(`no fixture pack ${v}`);
      return p;
    }
    return v;
  }
  if (Array.isArray(v)) return v.map((x) => expand(x, packs, branch));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, expand(x, packs, branch)]));
  return v;
}

// What the golden keeps of a response line: the hello op list and the unknown-op message are masked, so a new op
// changes no golden line (crates/sse-kernel/src/contract.rs `mask_ops`, which checks the lists against ops()).
const HELLO = '{"type":"hello"';
const OPS_FROM = '"ops":[';
const OPS_TO = '],"tiers":';
const OPS_MASK = '"ops":"every op, checked against ops()"';
const UNKNOWN_FROM = "unknown variant `nonsense`, expected one of ";
const UNKNOWN_TO = " at line ";
const UNKNOWN_MASK = "every op, checked against ops()";

// The reach report's per-block lists go to tests/golden/reach/<constant>/<block>.txt (checked natively), one file
// per block. The mask text below still names the old contract-reach.txt: it is in the core golden.
const REACH = '{"type":"reach"';
const REACH_FROM = '"follows":[';
const REACH_MASK = '"lists":"one line per block in tests/golden/contract-reach.txt"';

// A baked table names the physics in force by its hash, which every new or edited block moves: masked when it is
// one (64 hex digits); that a new physics bakes afresh is checked natively (bake_tests).
const BAKED = '{"type":"baked"';
const PHYSICS_FROM = '"physics":"';
const PHYSICS_MASK = "the physics in force";

// The build id and generator epoch (launch review 3.1) are masked wherever they appear (hello, the chronicle
// export): the build is whatever the host stamped, and the epoch rises with every golden move
// (crates/sse-kernel/src/contract.rs `mask_identity`).
const BUILD_FROM = '"build":"';
const BUILD_MASK = "the build";
const EPOCH_FROM = '"generator_epoch":';
const EPOCH_MASK = '"the generator epoch"';

export function maskIdentity(line: string): string {
  let out = line;
  const b = out.indexOf(BUILD_FROM);
  if (b >= 0) {
    const s = b + BUILD_FROM.length;
    const e = out.indexOf('"', s);
    if (e >= 0) out = out.slice(0, s) + BUILD_MASK + out.slice(e);
  }
  const g = out.indexOf(EPOCH_FROM);
  if (g >= 0) {
    const s = g + EPOCH_FROM.length;
    const n = /^[0-9]*/.exec(out.slice(s))![0].length;
    if (n > 0) out = out.slice(0, s) + EPOCH_MASK + out.slice(s + n);
  }
  return out;
}

export function maskOps(raw: string): string {
  const line = maskIdentity(raw);
  if (line.startsWith(BAKED)) {
    const p = line.indexOf(PHYSICS_FROM);
    if (p >= 0) {
      const s = p + PHYSICS_FROM.length;
      if (/^[0-9a-f]{64}"/i.test(line.slice(s, s + 65))) return line.slice(0, s) + PHYSICS_MASK + line.slice(s + 64);
    }
  }
  if (line.startsWith(REACH)) {
    const s = line.indexOf(REACH_FROM);
    if (s >= 0 && line.endsWith("]}")) return line.slice(0, s) + REACH_MASK + "}";
  }
  if (line.startsWith(HELLO)) {
    const s = line.indexOf(OPS_FROM);
    const e = line.indexOf(OPS_TO);
    if (s >= 0 && e >= 0 && s < e) return line.slice(0, s) + OPS_MASK + line.slice(e + 1);
  }
  const u = line.indexOf(UNKNOWN_FROM);
  if (u >= 0) {
    const s = u + UNKNOWN_FROM.length;
    const e = line.indexOf(UNKNOWN_TO, s);
    if (e >= 0) return line.slice(0, s) + UNKNOWN_MASK + line.slice(e);
  }
  return line;
}

export async function runContract(client: KernelClient, requests: Json[], packs: Record<string, Json>): Promise<string[]> {
  const out: string[] = [];
  let branch = "";
  for (const r of requests) {
    const resp = await client.callRaw(JSON.stringify(expand(r, packs, branch)));
    const parsed = JSON.parse(resp);
    if (parsed.type === "branch_opened") branch = parsed.branch;
    out.push(maskOps(resp));
  }
  return out;
}
