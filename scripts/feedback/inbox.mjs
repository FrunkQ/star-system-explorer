#!/usr/bin/env node
// The first pass's inbox (feedback loop FB2): what this run reads, what waits, what is parked, what has gone quiet,
// and whether Alex is away. Read-only: it changes nothing on GitHub. The run itself follows handover/feedback/first-pass.md.
//
//   node scripts/feedback/inbox.mjs [--state /mnt/project-files/sse4/feedback/state.json]
//
// Prints JSON. Reads through Tars's own sign-in (scripts/feedback/tars.mjs), falling back to `gh` where Tars is not
// set up: a project session's `gh` is refused `users/...`, so reporter accounts are always read as Tars (16 Dec 2026,
// the first run parked every reporter as an account GitHub could not describe). The state file is the run's own notebook (see first-pass.md);
// only `oldest_unanswered_digest` is read here.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { awayState, pickForRun, quietToClose } from "./inbox-lib.mjs";
import { api } from "./tars.mjs";

const spec = JSON.parse(readFileSync(new URL("./labels.json", import.meta.url), "utf8"));
const trusted = JSON.parse(readFileSync(new URL("../../handover/feedback/trusted.json", import.meta.url), "utf8")).github;
const statePath = process.argv.includes("--state") ? process.argv[process.argv.indexOf("--state") + 1] : null;
const state = statePath && existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : {};
const hasTars = !!(process.env.TARS_APP_ID && process.env.TARS_APP_PRIVATE_KEY);
async function gh(path) {
  if (hasTars) {
    const r = await api("GET", `/${path}`);
    if (r.status === 200) return r.body;
    throw new Error(`GET ${path}: ${r.status}`);
  }
  return JSON.parse(execFileSync("gh", ["api", "-X", "GET", path], { encoding: "utf8" }));
}

async function issues(repo, label) {
  const out = [];
  for (let page = 1; ; page++) {
    const got = await gh(`repos/${repo}/issues?state=open&labels=${encodeURIComponent(label)}&per_page=100&page=${page}`);
    out.push(...got.filter((i) => !i.pull_request).map((i) => ({ repo, number: i.number, title: i.title, user: i.user.login, created_at: i.created_at, updated_at: i.updated_at, labels: i.labels.map((l) => l.name), url: i.html_url })));
    if (got.length < 100) return out;
  }
}

const now = new Date().toISOString();
const all = async (label) => (await Promise.all(spec.repos.map((r) => issues(r, label)))).flat();
// A parked report comes back once Alex trusts its reporter (17 Dec 2026, issue 1223).
const reports = [...(await all("new")), ...(await all("parked")).filter((r) => trusted.includes(r.user) && !r.labels.includes("new"))];
const accounts = {};
for (const who of new Set(reports.map((r) => r.user))) {
  try {
    accounts[who] = (await gh(`users/${who}`)).created_at;
  } catch {
    /* left out: parked as an account GitHub could not describe */
  }
}
const picked = pickForRun({ reports, accounts, trusted, now });
const awayIssue = (await issues(spec.repos[0], "away"))[0] ?? null;
const quiet = quietToClose(await all("needs info"), now);
console.log(
  JSON.stringify(
    {
      now,
      away: awayState({ awayIssue, oldestUnanswered: state.oldest_unanswered_digest ?? null, now }),
      take: picked.take,
      park: picked.park,
      wait: picked.wait.map((r) => `${r.repo}#${r.number}`),
      quiet,
    },
    null,
    2,
  ),
);
