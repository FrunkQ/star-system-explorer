// The pure parts of Tars's Explorers sync (explorers.mjs): the issue a report becomes, its labels, and which of Tars's
// GitHub comments are replies the reporter has not been given yet. Tested in tests/ui/feedback-explorers.test.ts.

/** The marker on a comment carrying an explorer's answer: Tars posts it, but the words are the reporter's. */
export const NOTE_MARK = "<!-- explorers-note:";
/** The line that says who sent a report through Explorers; inbox.mjs reads the reporter from it. */
export const SENT_BY = "- Sent through Explorers by: ";

/** The labels each issue form puts on (.github/ISSUE_TEMPLATE/). */
export function labelsFor(kind) {
  return kind === "idea" ? ["new", "idea"] : kind === "import" ? ["new", "area: import"] : ["new"];
}

const HEADINGS = {
  broken: ["What happened?", "What did you expect to happen?"],
  import: ["What went wrong with the import?", "What did you expect to see?"],
  idea: ["What would you like SSE4 to do?", "What would it help you with?"],
};

/**
 * The issue body, in the shape GitHub's issue forms write (### headings), so a run reads it like any report. It says
 * who sent it and that they follow it in the app, and carries the report code (and "Follows: #n") in its details.
 */
export function issueBody(r) {
  const [what, expected] = HEADINGS[r.kind] ?? HEADINGS.broken;
  const lines = [r.context?.trim() || "_No details from the app: sent from the Explorers site._"];
  if (r.follows && !/Follows: #\d+/.test(r.context ?? "")) lines.push(`- Follows: #${r.follows}, still broken after the fix`);
  if (!(r.context ?? "").includes(r.code)) lines.push(`- Report code: ${r.code} (lets the app that sent this follow it)`);
  // Private files (Explorers D-118): a count only. Their names and contents never go on GitHub.
  if (r.files?.length) lines.push(`- Private files with it: ${r.files.length} (on Explorers; only Alex and Tars can open them)`);
  lines.push(`${SENT_BY}${r.reporter.handle}`);
  return [
    `_Sent through Explorers by **${r.reporter.handle}**, who has no need of a GitHub account: Tars's replies here reach them in the app and on the site, and their answers come back here as Tars's quotes._`,
    "",
    `### ${what}`,
    "",
    r.what,
    "",
    `### ${expected}`,
    "",
    r.expected?.trim() || "_No response_",
    "",
    "### Details from the app",
    "",
    lines.join("\n"),
  ].join("\n");
}

/** Tars's own comments not yet copied to Explorers (by GitHub comment id), oldest first; carried answers left out. */
export function tarsReplies(comments, bot, have = []) {
  const known = new Set(have.map(Number));
  return (comments ?? [])
    .filter((c) => c.user?.login === bot && !(c.body ?? "").includes(NOTE_MARK) && !known.has(Number(c.id)))
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
    .map((c) => ({ id: c.id, body: c.body ?? "", at: c.created_at }));
}

/** Who a report filed by Tars for an explorer is from ("explorers:<handle>"), or null for an ordinary issue. */
export function explorersReporter(body) {
  const m = String(body ?? "").match(/^- Sent through Explorers by: (\S+)\s*$/m);
  return m ? `explorers:${m[1]}` : null;
}

/**
 * The private files on reports in the queue (Explorers D-118) that arrived after `since` (ISO; all of them when null),
 * fast-tracked first: what this run should open and read. Each says which report and issue it belongs to.
 */
export function newFiles(q, since = null) {
  const after = since ? Date.parse(since) : -Infinity;
  const out = [];
  for (const r of q.file ?? []) for (const f of r.files ?? []) if (Date.parse(f.at) > after) out.push({ ...f, code: r.code, issue: null, from: r.reporter?.handle ?? null });
  for (const r of q.follow ?? []) for (const f of r.files ?? []) if (Date.parse(f.at) > after) out.push({ ...f, code: r.code, issue: `${r.repo}#${r.number}`, from: null });
  return out.sort((a, b) => Number(!!b.fast_tracked) - Number(!!a.fast_tracked) || Date.parse(a.at) - Date.parse(b.at));
}
