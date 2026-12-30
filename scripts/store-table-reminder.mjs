#!/usr/bin/env node
// A reminder, never a check: Explorers (the store, repo starsystemx-creator-hub) keeps a copy of the pack key table,
// crates/sse-pack/pack-contents.json, at src/lib/v4/pack-contents.json, and works out each pack's labels and contents
// list from it. When the table here changes, that copy is behind until someone refreshes it. This prints one line
// saying so and always exits 0. After refreshing the store, run it with --store-has to record what the store now has.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const HAS = join(root, "scripts/store-table-has.json");

/** The line to print, or null when the store's copy is the table as it is here. */
export function storeTableReminder(table, has) {
  const now = createHash("sha256").update(table).digest("hex");
  if (now === has.sha256) return null;
  const keys = (t) => new Set(JSON.parse(t).keys.map((k) => k.key));
  const here = [...keys(table)];
  const more = here.filter((k) => !has.keys.includes(k));
  const what = more.length ? `${more.length === 1 ? "key" : "keys"} ${more.join(", ")}` : "changed rows";
  return `Reminder: the store's pack key table is behind this one (${what}). Copy crates/sse-pack/pack-contents.json to src/lib/v4/pack-contents.json in starsystemx-creator-hub, then run: node scripts/store-table-reminder.mjs --store-has`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const table = readFileSync(join(root, "crates/sse-pack/pack-contents.json"), "utf8");
  if (process.argv.includes("--store-has")) {
    const keys = JSON.parse(table).keys.map((k) => k.key);
    writeFileSync(HAS, `${JSON.stringify({ about: "The pack key table the store (Explorers) was last given: scripts/store-table-reminder.mjs.", sha256: createHash("sha256").update(table).digest("hex"), keys }, null, 2)}\n`);
  } else {
    let line;
    try {
      line = storeTableReminder(table, JSON.parse(readFileSync(HAS, "utf8")));
    } catch (e) {
      line = `Reminder: could not tell whether the store's pack key table is behind (${e.message}).`;
    }
    if (line) console.log(line);
  }
}
