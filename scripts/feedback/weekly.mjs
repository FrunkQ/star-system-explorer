#!/usr/bin/env node
// The weekly digest "This week in StarSystemX" (first-pass.md section 7): gathers what the week changed in all three
// products, and posts the written digest to GitHub as Tars and to Discord.
//
//   node scripts/feedback/weekly.mjs gather [--state <state.json>] [--since <ISO>]    read only; prints JSON
//   node scripts/feedback/weekly.mjs check <digest.md>                                is it the right shape?
//   node scripts/feedback/weekly.mjs post <digest.md>                                 GitHub, then Discord if set up
//   node scripts/feedback/weekly.mjs discord <digest.md> --link <GitHub copy>         Discord alone, after the fact
//
// Everything on GitHub goes through Tars's own sign-in (tars.mjs). DISCORD_DIGEST_WEBHOOK is a secret: never printed.
import { existsSync, readFileSync } from "node:fs";
import { explorersReporter } from "./explorers-lib.mjs";
import { api } from "./tars.mjs";
import { TITLE, behindTheScenes, checkPost, closes, greenLit, newSections, plainBody, weekWindow } from "./weekly-lib.mjs";

const SSE4 = "FrunkQ/star-system-explorer";
const SSE3 = "FrunkQ/star-system-generator";
const EXPLORERS = "FrunkQ/starsystemx-creator-hub";
/** File lists read together: a busy week has eighty pull requests. */
const AT_ONCE = 8;
const BOT = "tars-starsystemx[bot]";

const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);

async function get(path) {
  const r = await api("GET", `/${path}`);
  if (r.status !== 200) throw new Error(`GET ${path}: ${r.status}`);
  return r.body;
}

/** Every page of a newest-first list, until `past` says a page has gone back far enough. */
async function pages(path, past) {
  const out = [];
  for (let page = 1; ; page++) {
    const got = await get(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
    out.push(...got);
    if (got.length < 100 || past(got.at(-1))) return out;
  }
}

async function mergedPulls(repo, { since, until }) {
  const from = Date.parse(since);
  const pulls = await pages(`repos/${repo}/pulls?state=closed&base=main&sort=updated&direction=desc`, (p) => Date.parse(p.updated_at) <= from);
  const merged = pulls.filter((p) => p.merged_at && Date.parse(p.merged_at) > from && Date.parse(p.merged_at) <= Date.parse(until));
  merged.sort((a, b) => Date.parse(a.merged_at) - Date.parse(b.merged_at));
  const out = [];
  for (let i = 0; i < merged.length; i += AT_ONCE)
    out.push(
      ...(await Promise.all(
        merged.slice(i, i + AT_ONCE).map(async (p) => {
          const files = (await pages(`repos/${repo}/pulls/${p.number}/files`, () => false)).map((f) => f.filename);
          return { number: p.number, title: p.title, behind: behindTheScenes(files), closes: closes(p.body, repo), says: plainBody(p.body) };
        }),
      )),
    );
  return out;
}

/** A changelog as a branch had it at a moment (now when `at` is null). Read as a blob: SSE3's is over a megabyte. */
async function changelogAt(repo, branch, file, at) {
  const commit = (await get(`repos/${repo}/commits?sha=${branch}&per_page=1${at ? `&until=${at}` : ""}`))[0];
  if (!commit) return "";
  const entry = (await get(`repos/${repo}/git/trees/${commit.sha}`)).tree.find((t) => t.path === file);
  if (!entry) throw new Error(`${repo} has no ${file} on ${branch}`);
  return Buffer.from((await get(`repos/${repo}/git/blobs/${entry.sha}`)).content, "base64").toString("utf8");
}
const gained = async (repo, branch, file, w) => newSections(await changelogAt(repo, branch, file, w.since), await changelogAt(repo, branch, file, w.until));

/** Reports closed as done in the window, with who to credit. */
async function closedReports(repo, { since, until }) {
  const issues = await pages(`repos/${repo}/issues?state=closed&since=${since}&sort=updated&direction=desc`, () => false);
  return issues
    .filter((i) => !i.pull_request && i.state_reason === "completed" && Date.parse(i.closed_at) > Date.parse(since) && Date.parse(i.closed_at) <= Date.parse(until))
    .map((i) => ({ report: `${repo}#${i.number}`, title: i.title, labels: i.labels.map((l) => l.name), reporter: explorersReporter(i.body) ?? i.user.login }));
}

async function gather() {
  const statePath = opt("--state");
  const state = statePath && existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : {};
  const w = weekWindow({ now: new Date().toISOString(), last: state.last_weekly_digest ?? null });
  if (opt("--since")) w.since = new Date(opt("--since")).toISOString();
  else if (!w.due) return { due: false, since: w.since };
  const pulls = await mergedPulls(SSE4, w);
  const fixed = [];
  const binned = [];
  for (const repo of [SSE4, SSE3, EXPLORERS]) {
    fixed.push(...(await closedReports(repo, w)));
    const events = await pages(`repos/${repo}/issues/events`, (e) => Date.parse(e.created_at) <= Date.parse(w.since));
    binned.push(...greenLit(events, w.since, w.until).map((b) => ({ ...b, report: `${repo}#${b.number}` })));
  }
  return {
    ...w,
    sse4: pulls.filter((p) => !p.behind).map(({ behind: _, ...p }) => p),
    sse4_behind_the_scenes: pulls.filter((p) => p.behind).map((p) => `${p.number} ${p.title}`),
    sse3_beta: await gained(SSE3, "beta", "changelog.md", w),
    sse3_live: await gained(SSE3, "main", "changelog.md", w),
    explorers: await gained(EXPLORERS, "main", "CHANGELOG.md", w),
    fixed,
    binned,
  };
}

function readPost(file) {
  const text = readFileSync(file, "utf8").trim();
  const bad = checkPost(text);
  if (bad.length) throw new Error(`not posted:\n- ${bad.join("\n- ")}`);
  return text;
}

/** The digest as a comment on its own issue. The same digest twice (a run that died before its state file) is one comment. */
async function toGitHub(text) {
  const open = await pages(`repos/${SSE4}/issues?state=open&labels=docs`, () => false);
  let issue = open.find((i) => i.title === TITLE && i.user.login === BOT);
  if (!issue) {
    const body = "What changed in Star System Explorer and Explorers each week, in plain words. Subscribe to this issue to get it.\n\nSomething broken, or an idea? Send it from Help in the app rather than here.";
    const made = await api("POST", `/repos/${SSE4}/issues`, { title: TITLE, body, labels: ["docs"] });
    if (made.status !== 201) throw new Error(`could not open the issue: ${made.status}`);
    issue = made.body;
  }
  const first = text.split("\n")[0];
  const had = (await pages(`repos/${SSE4}/issues/${issue.number}/comments`, () => false)).find((c) => c.user.login === BOT && c.body.split("\n")[0].trim() === first);
  if (had) return had.html_url;
  const said = await api("POST", `/repos/${SSE4}/issues/${issue.number}/comments`, { body: text });
  if (said.status !== 201) throw new Error(`could not comment: ${said.status}`);
  return said.body.html_url;
}

/** "sent", "not set up", or what went wrong (never the address). Nobody is pinged and links make no preview. */
async function toDiscord(text, link) {
  const hook = process.env.DISCORD_DIGEST_WEBHOOK;
  if (!hook) return "not set up";
  try {
    const r = await fetch(hook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: `${text}\n${link}`, allowed_mentions: { parse: [] }, flags: 4 }),
    });
    return r.ok ? "sent" : `refused (${r.status})`;
  } catch {
    return "could not be reached";
  }
}

const [cmd, file] = args;
try {
  if (cmd === "gather") console.log(JSON.stringify(await gather(), null, 2));
  else if (cmd === "check" && file) {
    readPost(file);
    console.log("the right shape");
  } else if (cmd === "post" && file) {
    const text = readPost(file);
    const github = await toGitHub(text);
    console.log(JSON.stringify({ github, discord: await toDiscord(text, github) }, null, 2));
  } else if (cmd === "discord" && file && opt("--link")) console.log(JSON.stringify({ discord: await toDiscord(readPost(file), opt("--link")) }));
  else {
    console.log("usage: weekly.mjs gather [--state f] [--since ISO] | check <file> | post <file> | discord <file> --link <url>");
    process.exitCode = 2;
  }
} catch (e) {
  console.error(`weekly: ${e.message}`);
  process.exitCode = 1;
}
