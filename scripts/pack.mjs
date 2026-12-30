#!/usr/bin/env node
// One script for our own store packs (store packs design 9.4, SP9). `store-packs/<name>/` stays the source.
//   node scripts/pack.mjs check [folder ...]      check every folder (default: all of store-packs/)
//   node scripts/pack.mjs bundle <folder> <out>    check, then write the one file that goes on Explorers
//   node scripts/pack.mjs listing <folder>         show the listing as the store would, with both fingerprints
// The rules are packages/ui-contract/src/pack-check.ts (shared with tests/ui/store-packs.test.ts). Both fingerprints:
// the store's sha256 of the exact bytes, and the kernel's content hash (what a campaign pins), from `sse pack-info`,
// which also resolves the pack over the shipped base packs. Writes nothing into the repo; publishing stays Alex's own
// press on his account, and nothing here or in CI publishes.
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPack, listingOf, packFile } from "../packages/ui-contract/src/pack-check.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const [cmd, ...rest] = process.argv.slice(2);

function readFolder(folder) {
  const readJson = (p) => {
    try {
      return JSON.parse(readFileSync(join(folder, p), "utf8"));
    } catch {
      return null;
    }
  };
  const walk = (dir) =>
    readdirSync(join(folder, dir)).flatMap((n) => {
      const full = join(folder, dir, n);
      return statSync(full).isDirectory() ? walk(relative(folder, full)) : n.endsWith(".json") ? [relative(folder, full).split(sep).join("/")] : [];
    });
  const text = readFileSync(join(folder, "pack.json"), "utf8");
  return packFile(text, readJson, (d) => {
    try {
      return walk(d.replace(/\/$/, ""));
    } catch {
      return [];
    }
  });
}

/** The `sse` tool: SSE_BIN, else a built one, else build it. */
function sse() {
  if (process.env.SSE_BIN) return process.env.SSE_BIN;
  const exe = process.platform === "win32" ? "sse.exe" : "sse";
  for (const p of [`target/release/${exe}`, `target/debug/${exe}`]) if (existsSync(join(root, p))) return join(root, p);
  execFileSync("cargo", ["build", "-q", "-p", "sse-cli"], { cwd: root, stdio: "inherit" });
  return join(root, "target/debug", exe);
}

/** The shipped base packs a store pack loads over, bottom first (the shell's own stack). */
function basePacks() {
  const doc = JSON.parse(readFileSync(join(root, "packages/shell/src/documents/stack.json"), "utf8"));
  return doc.packs.map((p) => join(root, p.replace(/^packs\/(.*)\.json$/, "packs/$1/pack.json"))).filter(existsSync);
}

/** The bundled texts of the store packs this one requires that the base does not hold, needs first (a store pack may
 * require another of ours, as History of spaceflight requires Spaceflight history: parts and craft). */
function siblingNeeds(pack, seen = new Set()) {
  const base = new Set(basePacks().map((p) => JSON.parse(readFileSync(p, "utf8")).id));
  const out = [];
  for (const { id } of pack?.requires ?? []) {
    if (base.has(id) || seen.has(id)) continue;
    seen.add(id);
    const dir = readdirSync(join(root, "store-packs")).find((n) => {
      try {
        return JSON.parse(readFileSync(join(root, "store-packs", n, "pack.json"), "utf8")).id === id;
      } catch {
        return false;
      }
    });
    if (!dir) continue;
    const f = readFolder(join(root, "store-packs", dir));
    out.push(...siblingNeeds(f.pack, seen), f.text);
  }
  return out;
}

/** Kernel reading of the file: content hash, kinds, and whether it resolves over the base (and our packs it needs). */
function kernelInfo(text, needs = []) {
  const dir = mkdtempSync(join(tmpdir(), "sse-pack-"));
  try {
    const f = join(dir, "pack.json");
    writeFileSync(f, text);
    const lower = needs.map((t, i) => {
      const p = join(dir, `need-${i}.json`);
      writeFileSync(p, t);
      return p;
    });
    try {
      return JSON.parse(execFileSync(sse(), ["pack-info", f, ...basePacks(), ...lower], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
    } catch (e) {
      if (e.stdout) return JSON.parse(e.stdout);
      return { problems: [String(e.stderr || e.message).trim()] };
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function check(folder, { quiet = false } = {}) {
  const f = readFolder(folder);
  const c = f.pack ? checkPack(f.pack) : { problems: [], warnings: [] };
  const problems = [...f.problems, ...c.problems];
  const k = problems.length ? { problems: [] } : kernelInfo(f.text, siblingNeeds(f.pack));
  problems.push(...(k.problems ?? []).map((p) => `kernel: ${p}`));
  const sha256 = f.text ? createHash("sha256").update(f.text).digest("hex") : "";
  if (!quiet) {
    console.log(`${folder}: ${problems.length ? "NOT OK" : "ok"}${f.paths.length ? `, ${f.paths.length} files held` : ""}`);
    for (const p of problems) console.log(`  problem: ${p}`);
    for (const w of c.warnings) console.log(`  note: ${w}`);
    if (!problems.length) console.log(`  sha256 ${sha256.slice(0, 8)} · content hash ${String(k.content_hash).slice(0, 8)}`);
  }
  return { file: f, problems, warnings: c.warnings, sha256, kernel: k };
}

if (cmd === "check") {
  const folders = rest.length ? rest : readdirSync(join(root, "store-packs")).map((n) => join("store-packs", n)).filter((d) => existsSync(join(root, d, "pack.json"))).sort();
  const bad = folders.filter((d) => check(d).problems.length);
  process.exit(bad.length ? 1 : 0);
} else if (cmd === "bundle" && rest.length === 2) {
  const r = check(rest[0]);
  if (r.problems.length) process.exit(1);
  writeFileSync(rest[1], r.file.text);
  console.log(`${rest[1]}: ${(r.file.text.length / 1e6).toFixed(2)} MB`);
  // A file for the store is being made: say so if the store's key table is behind (printed, never a failure).
  spawnSync(process.execPath, [join(root, "scripts/store-table-reminder.mjs")], { stdio: "inherit" });
} else if (cmd === "listing" && rest.length === 1) {
  const r = check(rest[0], { quiet: true });
  if (r.problems.length) {
    console.error(r.problems.join("\n"));
    process.exit(1);
  }
  const l = listingOf(r.file.pack, r.file.text);
  console.log(JSON.stringify({ ...l, sha256: r.sha256, content_hash: r.kernel.content_hash, notes: r.warnings }, null, 2));
} else {
  console.error("usage: node scripts/pack.mjs check [folder ...] | bundle <folder> <out.json> | listing <folder>");
  process.exit(2);
}
