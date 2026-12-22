#!/usr/bin/env node
// Tars's side of reports sent through Explorers (feedback loop FB4; Explorers D-116). Alex, 18 Dec 2026: "If the
// users never feel they leave SSE - that is even better - use the mechanisms we have".
//
//   node scripts/feedback/explorers.mjs sync [--dry-run] [--since <ISO time>]
//   node scripts/feedback/explorers.mjs file <id> [<folder>]
//
// One pass, run at the start of every first-pass run and again at its end (handover/feedback/first-pass.md):
//   1. file    each report queued on Explorers becomes a GitHub issue, written by Tars, crediting the explorer's
//              handle, in the same shape as the issue forms, so the run reads it like any other report;
//   2. carry   each answer an explorer wrote in the app or on the site becomes a Tars comment on their issue, quoting
//              them (marked, so the run counts it as the reporter's reply, not Tars's own);
//   3. follow  each filed report still moving gets its state, bin and Tars's new replies written back to Explorers,
//              where the app and the site read them.
//   4. files   the private files sent with reports since --since (the last run), fast-tracked first, to open with
//              `file <id>`: it saves one into a private scratch folder (default: the system's temporary folder) for
//              this run to read, and prints where. Never commit, attach, upload or quote one (Explorers D-118).
//
// Reads EXPLORERS_AGENT_KEY (Tars's agent key on Explorers, D-115) and writes to GitHub only through tars.mjs (signed
// as the Tars GitHub App). Never prints either key. Prints one JSON summary.
import { fileURLToPath } from "node:url";
import { api } from "./tars.mjs";
import { stateOf } from "../../packages/shell/src/report/my-reports.ts";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { issueBody, labelsFor, newFiles, NOTE_MARK, tarsReplies } from "./explorers-lib.mjs";

export const EXPLORERS = process.env.EXPLORERS_ORIGIN || "https://explorers.starsystemx.com";
const BOT = "tars-starsystemx[bot]";

async function hub(method, path, body) {
  const key = process.env.EXPLORERS_AGENT_KEY;
  if (!key) throw new Error("EXPLORERS_AGENT_KEY is not set");
  const r = await fetch(`${EXPLORERS}${path}`, {
    method,
    // The hub refuses AI crawler agent strings (its guard.ts): a plain name of our own.
    headers: { authorization: `Bearer ${key}`, "user-agent": "tars-starsystemx/1", ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* a challenge page or an error page, not JSON */
  }
  if (!json) throw new Error(`Explorers ${method} ${path}: ${r.status}${/Just a moment/.test(text) ? " (Cloudflare challenged the call: see the hub's docs/flood-protection.md step 4)" : ""}`);
  return { status: r.status, json };
}

async function gh(method, path, body) {
  const r = await api(method, path, body);
  if (r.status >= 400) throw new Error(`GitHub ${method} ${path}: ${r.status} ${r.body?.message ?? ""}`.trim());
  return r.body;
}

/** An issue already carrying this report code (a run that filed it but could not write back). */
async function alreadyFiled(repo, code) {
  const found = await gh("GET", `/search/issues?q=${encodeURIComponent(`repo:${repo} is:issue in:body "${code}"`)}&per_page=5`);
  return (found?.items ?? []).find((i) => (i.body ?? "").includes(code)) ?? null;
}

export async function sync({ dry = false, since = null } = {}) {
  const out = { filed: [], carried: [], updated: [], files: [], problems: [] };
  const q = (await hub("GET", "/api/v4/feedback/queue")).json;
  if (!q?.ok) throw new Error(`Explorers would not give the queue: ${q?.message ?? "no answer"}`);
  out.waiting_for_tomorrow = q.file.length === 0 && q.filed_today >= q.ceiling;
  out.files = newFiles(q, since);

  for (const r of q.file) {
    try {
      let issue = await alreadyFiled(r.repo, r.code);
      if (!issue && !dry) issue = await gh("POST", `/repos/${r.repo}/issues`, { title: r.title, body: issueBody(r), labels: labelsFor(r.kind) });
      if (dry) {
        out.filed.push({ code: r.code, to: r.repo, from: r.reporter.handle, dry: true });
        continue;
      }
      await hub("POST", `/api/v4/feedback/${r.code}/tars`, { repo: r.repo, number: issue.number });
      out.filed.push({ code: r.code, issue: `${r.repo}#${issue.number}`, from: r.reporter.handle, trusted: r.reporter.trusted });
      for (const f of out.files) if (f.code === r.code) f.issue = `${r.repo}#${issue.number}`;
    } catch (e) {
      out.problems.push(`file ${r.code}: ${e.message}`);
    }
  }

  const byReport = new Map();
  for (const n of q.carry) byReport.set(n.code, [...(byReport.get(n.code) ?? []), n]);
  for (const [code, notes] of byReport) {
    const { repo, number, handle } = notes[0];
    try {
      if (!dry) {
        for (const n of notes) {
          const quoted = n.body.split("\n").map((l) => `> ${l}`).join("\n");
          await gh("POST", `/repos/${repo}/issues/${number}/comments`, { body: `**${handle}** answered in the app:\n\n${quoted}\n\n${NOTE_MARK}${n.id} -->` });
        }
        await hub("POST", `/api/v4/feedback/${code}/tars`, { carried: notes.map((n) => n.id) });
      }
      out.carried.push({ code, issue: `${repo}#${number}`, answers: notes.length, ...(dry ? { dry: true } : {}) });
    } catch (e) {
      out.problems.push(`carry ${code}: ${e.message}`);
    }
  }

  for (const f of q.follow) {
    try {
      const issue = await api("GET", `/repos/${f.repo}/issues/${f.number}`);
      if (issue.status !== 200) {
        out.problems.push(`follow ${f.code}: ${f.repo}#${f.number} answers ${issue.status}`);
        continue;
      }
      const comments = await gh("GET", `/repos/${f.repo}/issues/${f.number}/comments?per_page=100`);
      const state = stateOf(issue.body);
      const bin = issue.body.milestone?.title ?? null;
      const replies = tarsReplies(comments, BOT, f.tars_ids);
      const change = { ...(state !== f.state ? { state } : {}), ...(bin !== f.bin ? { bin } : {}), ...(replies.length ? { replies } : {}) };
      if (!Object.keys(change).length) continue;
      if (!dry) await hub("POST", `/api/v4/feedback/${f.code}/tars`, change);
      out.updated.push({ code: f.code, issue: `${f.repo}#${f.number}`, ...(change.state ? { state } : {}), ...(change.bin !== undefined ? { bin } : {}), replies: replies.length, ...(dry ? { dry: true } : {}) });
    } catch (e) {
      out.problems.push(`follow ${f.code}: ${e.message}`);
    }
  }
  return out;
}

/** Save one private file on a report into a scratch folder outside the repository, and say where. */
export async function fetchFile(id, folder = join(tmpdir(), "tars-files")) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("a file id is a UUID, as sync's files list gives it");
  const key = process.env.EXPLORERS_AGENT_KEY;
  if (!key) throw new Error("EXPLORERS_AGENT_KEY is not set");
  const r = await fetch(`${EXPLORERS}/api/v4/feedback/file/${id}`, { headers: { authorization: `Bearer ${key}`, "user-agent": "tars-starsystemx/1" } });
  if (r.status !== 200) throw new Error(`Explorers GET file ${id}: ${r.status}`);
  const name = (r.headers.get("content-disposition") ?? "").match(/filename="([^"]+)"/)?.[1] ?? "file";
  mkdirSync(folder, { recursive: true });
  const path = join(folder, `${id.slice(0, 8)}-${name}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  writeFileSync(path, bytes);
  return { id, path, bytes: bytes.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, arg, folder] = process.argv.slice(2);
  const sinceAt = process.argv.indexOf("--since");
  if (cmd === "file" && arg) {
    try {
      console.log(JSON.stringify(await fetchFile(arg, folder), null, 2));
    } catch (e) {
      console.error(`explorers: ${e.message}`);
      process.exitCode = 1;
    }
  } else if (cmd !== "sync") {
    console.log("usage: explorers.mjs sync [--dry-run] [--since <ISO time>] | explorers.mjs file <id> [<folder>]");
    process.exitCode = 2;
  } else {
    try {
      const out = await sync({ dry: process.argv.includes("--dry-run"), since: sinceAt > 0 ? process.argv[sinceAt + 1] ?? null : null });
      console.log(JSON.stringify(out, null, 2));
      if (out.problems.length) process.exitCode = 1;
    } catch (e) {
      console.error(`explorers: ${e.message}`);
      process.exitCode = 1;
    }
  }
}
