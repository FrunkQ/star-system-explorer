#!/usr/bin/env node
// The first pass's inbox (feedback loop FB2): what this run reads, what waits, what is parked, what has gone quiet,
// and whether Alex is away. Read-only: it changes nothing on GitHub. The run itself follows handover/feedback/first-pass.md.
//
//   node scripts/feedback/inbox.mjs [--state /mnt/project-files/sse4/feedback/state.json]
//
// Prints JSON. Needs `gh` signed in (public data only). The state file is the run's own notebook (see first-pass.md);
// only `oldest_unanswered_digest` is read here.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { awayState, pickForRun, quietToClose } from "./inbox-lib.mjs";

const spec = JSON.parse(readFileSync(new URL("./labels.json", import.meta.url), "utf8"));
const trusted = JSON.parse(readFileSync(new URL("../../handover/feedback/trusted.json", import.meta.url), "utf8")).github;
const statePath = process.argv.includes("--state") ? process.argv[process.argv.indexOf("--state") + 1] : null;
const state = statePath && existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : {};
const gh = (path) => JSON.parse(execFileSync("gh", ["api", "-X", "GET", path], { encoding: "utf8" }));

function issues(repo, label) {
  const out = [];
  for (let page = 1; ; page++) {
    const got = gh(`repos/${repo}/issues?state=open&labels=${encodeURIComponent(label)}&per_page=100&page=${page}`);
    out.push(...got.filter((i) => !i.pull_request).map((i) => ({ repo, number: i.number, title: i.title, user: i.user.login, created_at: i.created_at, updated_at: i.updated_at, labels: i.labels.map((l) => l.name), url: i.html_url })));
    if (got.length < 100) return out;
  }
}

const now = new Date().toISOString();
const reports = spec.repos.flatMap((r) => issues(r, "new"));
const accounts = {};
for (const who of new Set(reports.map((r) => r.user))) {
  try {
    accounts[who] = gh(`users/${who}`).created_at;
  } catch {
    /* left out: parked as an account GitHub could not describe */
  }
}
const picked = pickForRun({ reports, accounts, trusted, now });
const awayIssue = issues(spec.repos[0], "away")[0] ?? null;
console.log(
  JSON.stringify(
    {
      now,
      away: awayState({ awayIssue, oldestUnanswered: state.oldest_unanswered_digest ?? null, now }),
      take: picked.take,
      park: picked.park,
      wait: picked.wait.map((r) => `${r.repo}#${r.number}`),
      quiet: quietToClose(spec.repos.flatMap((r) => issues(r, "needs info")), now),
    },
    null,
    2,
  ),
);
