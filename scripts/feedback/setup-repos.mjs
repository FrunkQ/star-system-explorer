#!/usr/bin/env node
// Writes the shared label set and the bins (milestones) from labels.json to the three public repositories, and turns
// Discussions on in SSE4 (feedback loop FB1). Outward-facing: it changes public repositories, so it runs only with
// Alex's go-ahead. Without --apply it prints what it would change and changes nothing. Needs `gh` signed in.
//
//   node scripts/feedback/setup-repos.mjs            # what would change
//   node scripts/feedback/setup-repos.mjs --apply    # change it
//   node scripts/feedback/setup-repos.mjs --apply --only FrunkQ/star-system-explorer
//
// GitHub's default labels are left alone except where ours has the same name (bug, duplicate), which takes our colour
// and words. Nothing is ever deleted.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const spec = JSON.parse(readFileSync(new URL("./labels.json", import.meta.url), "utf8"));
const apply = process.argv.includes("--apply");
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
const gh = (args, input) => JSON.parse(execFileSync("gh", ["api", ...args], { encoding: "utf8", input }) || "null");
const list = (path) => {
  const out = [];
  for (let page = 1; ; page++) {
    const got = gh(["-X", "GET", `${path}?per_page=100&page=${page}&state=all`]);
    out.push(...got);
    if (got.length < 100) return out;
  }
};
const say = (s) => console.log(`${apply ? "" : "(dry run) "}${s}`);

for (const repo of spec.repos.filter((r) => !only || r === only)) {
  const have = new Map(list(`repos/${repo}/labels`).map((l) => [l.name.toLowerCase(), l]));
  for (const l of spec.labels) {
    const h = have.get(l.name.toLowerCase());
    if (!h) {
      say(`${repo}: add label "${l.name}"`);
      if (apply) gh(["-X", "POST", `repos/${repo}/labels`, "--input", "-"], JSON.stringify(l));
    } else if (h.color !== l.color || (h.description ?? "") !== l.description) {
      say(`${repo}: update label "${l.name}"`);
      if (apply) gh(["-X", "PATCH", `repos/${repo}/labels/${encodeURIComponent(h.name)}`, "--input", "-"], JSON.stringify({ new_name: l.name, color: l.color, description: l.description }));
    }
  }
  const ms = new Set(list(`repos/${repo}/milestones`).map((m) => m.title));
  for (const m of spec.milestones.filter((m) => !ms.has(m.title))) {
    say(`${repo}: add bin (milestone) "${m.title}"`);
    if (apply) gh(["-X", "POST", `repos/${repo}/milestones`, "--input", "-"], JSON.stringify(m));
  }
  if (repo === "FrunkQ/star-system-explorer") {
    const r = gh([`repos/${repo}`]);
    if (!r.has_discussions) {
      say(`${repo}: turn Discussions on (categories Q&A, Ideas, Announcements come with it)`);
      if (apply) gh(["-X", "PATCH", `repos/${repo}`, "-F", "has_discussions=true"]);
    }
  }
}
