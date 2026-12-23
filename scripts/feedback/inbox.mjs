#!/usr/bin/env node
// The first pass's inbox (feedback loop FB2): what this run reads, what waits, what is parked, what has gone quiet,
// and whether Alex is away. Read-only: it changes nothing on GitHub. The run itself follows handover/feedback/first-pass.md.
//
//   node scripts/feedback/inbox.mjs [--state /mnt/project-files/sse4/feedback/state.json]
//
// Prints JSON. Reads through Tars's own sign-in (scripts/feedback/tars.mjs), falling back to `gh` where Tars is not
// set up: a project session's `gh` is refused `users/...`, so reporter accounts are always read as Tars (16 Dec 2026,
// the first run parked every reporter as an account GitHub could not describe). The state file is the run's own notebook (see first-pass.md);
// only `oldest_unanswered_digest` and `vanished_told` are read here.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { LOOP_DAYS, awayState, isUnread, loopChecks, pickForRun, quietToClose } from "./inbox-lib.mjs";
import { explorersReporter } from "./explorers-lib.mjs";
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

/** A repository's open issues: those with the label, or all of them. */
async function issues(repo, label = null) {
  const out = [];
  for (let page = 1; ; page++) {
    const got = await gh(`repos/${repo}/issues?state=open${label ? `&labels=${encodeURIComponent(label)}` : ""}&per_page=100&page=${page}`);
    // A report Tars filed for an explorer (FB4, explorers.mjs) is from that explorer, named in its body.
    out.push(
      ...got
        .filter((i) => !i.pull_request)
        .map((i) => {
          const site = /\[bot\]$/.test(i.user.login) ? explorersReporter(i.body) : null;
          return { repo, number: i.number, title: i.title, user: site ?? i.user.login, ...(site ? { via: "explorers" } : {}), created_at: i.created_at, updated_at: i.updated_at, labels: i.labels.map((l) => l.name), url: i.html_url };
        }),
    );
    if (got.length < 100) return out;
  }
}

const now = new Date().toISOString();
const all = async (label) => (await Promise.all(spec.repos.map((r) => issues(r, label)))).flat();
// A parked report comes back once Alex trusts its reporter (17 Dec 2026, issue 1223).
const open = (await Promise.all(spec.repos.map((r) => issues(r)))).flat();
const reports = open.filter((r) => isUnread(r.labels) || (r.labels.includes("parked") && trusted.includes(r.user)));
const accounts = {};
for (const who of new Set(reports.filter((r) => r.via !== "explorers").map((r) => r.user))) {
  try {
    accounts[who] = (await gh(`users/${who}`)).created_at;
  } catch {
    /* left out: parked as an account GitHub could not describe */
  }
}
const picked = pickForRun({ reports, accounts, trusted, now });
const awayIssue = (await issues(spec.repos[0], "away"))[0] ?? null;
const quiet = quietToClose(await all("needs info"), now);

// Closing the loop (first-pass.md section 4): every issue Tars has acted on lately, read as it stands now. Found
// through the repository's event list, which keeps naming an issue GitHub hides (issue 1236: the reporter's account was
// hidden, the issue and the replies answered 404 and dropped out of the comment and search lists; the events still
// carried the issue with its true comment count and last activity).
const BOT = "tars-starsystemx[bot]";
async function status(path) {
  if (hasTars) {
    const r = await api("GET", `/${path}`);
    return { status: r.status, body: r.status === 200 ? r.body : null };
  }
  try {
    return { status: 200, body: JSON.parse(execFileSync("gh", ["api", "-X", "GET", path], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })) };
  } catch (e) {
    return { status: /404|Not Found/.test(String(e.stderr ?? e.message)) ? 404 : 500, body: null };
  }
}
const since = Date.parse(now) - LOOP_DAYS * 86_400_000;
const tracked = [];
for (const repo of spec.repos) {
  const acted = new Map();
  for (let page = 1; page <= 10; page++) {
    const got = await gh(`repos/${repo}/issues/events?per_page=100&page=${page}`);
    for (const e of got) if (e.actor?.login === BOT && e.issue && !e.issue.pull_request && !acted.has(e.issue.number)) acted.set(e.issue.number, e.issue);
    if (got.length < 100 || Date.parse(got[got.length - 1].created_at) < since) break;
  }
  for (const [number, snap] of acted) {
    const i = await status(`repos/${repo}/issues/${number}`);
    const cs = await gh(`repos/${repo}/issues/${number}/comments?per_page=100`).catch(() => []);
    const comments = cs.map((c) => ({ user: c.user.login, created_at: c.created_at, body: c.body ?? "" }));
    const now_ = i.body ?? snap;
    tracked.push({ repo, number, status: i.status, total: now_.comments, updated_at: now_.updated_at, state: now_.state, title: now_.title, labels: (now_.labels ?? []).map((l) => l.name), comments });
  }
}
const loop = loopChecks({ tracked: tracked.filter((t) => t.status === 200 || t.status === 404), bot: BOT, told: state.vanished_told ?? [] });
console.log(
  JSON.stringify(
    {
      now,
      away: awayState({ awayIssue, oldestUnanswered: state.oldest_unanswered_digest ?? null, now }),
      take: picked.take,
      park: picked.park,
      wait: picked.wait.map((r) => `${r.repo}#${r.number}`),
      quiet,
      vanished: loop.vanished,
      replies: loop.replies,
    },
    null,
    2,
  ),
);
