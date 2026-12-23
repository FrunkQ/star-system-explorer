// Which reports a first-pass run reads (feedback loop FB2, handover/feedback/first-pass.md, design section 6).
// Pure: inbox.mjs fetches from GitHub and hands the lists here; tests/ui/feedback-inbox.test.ts reads it in node.
//
// The limits keep a flood cheap to ignore and the pace steady (Alex, 15 and 16 Dec 2026): at most RUN_MAX reports a
// run; at most PER_DAY from one reporter in a UTC day, or PER_DAY_TRUSTED from a trusted one; a report from an account
// younger than NEW_ACCOUNT_DAYS gets the cheap check only and is parked for Alex's digest. The rest wait for the next
// run, oldest first. A "needs info" report quiet for QUIET_DAYS is closed.

import { NOTE_MARK } from "./explorers-lib.mjs";

export const LIMITS = Object.freeze({ RUN_MAX: 20, PER_DAY: 3, PER_DAY_TRUSTED: 10, NEW_ACCOUNT_DAYS: 7, QUIET_DAYS: 14 });
const DAY = 86_400_000;

/**
 * Is an open issue a report nobody has read? The forms label it "new"; one opened any other way (GitHub's blank form,
 * the API) carries no label at all, and SSE3 issue 7 sat unseen that way on 23 Dec 2026.
 * @param {string[]} labels
 */
export const isUnread = (labels) => labels.length === 0 || labels.includes("new");

/**
 * @typedef {{ repo: string, number: number, title: string, user: string, created_at: string, updated_at: string, labels: string[], url: string }} Report
 * @param {{ reports: Report[], accounts: Record<string, string>, trusted: string[], now: string, limits?: typeof LIMITS }} o
 *   reports: open unread issues (isUnread), any repository; accounts: each reporter's account creation time.
 * @returns {{ take: Report[], park: (Report & { why: string })[], wait: Report[] }}
 */
export function pickForRun({ reports, accounts, trusted, now, limits = LIMITS }) {
  const t = Date.parse(now);
  const today = new Date(t).toISOString().slice(0, 10);
  const isTrusted = new Set(trusted.map((x) => x.toLowerCase()));
  const take = [];
  const park = [];
  const wait = [];
  /** How many of a reporter's reports made today are already read (this run counts too). */
  const usedToday = new Map();
  const sorted = [...reports].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.repo.localeCompare(b.repo) || a.number - b.number);
  for (const r of sorted) {
    const who = r.user.toLowerCase();
    const madeAt = accounts[r.user] ?? accounts[who];
    // Sent through Explorers (FB4): filed by Tars for a signed-in explorer, after the site's own account check and
    // daily limit (3, or 10 trusted), so never parked here and counted at the trusted cap.
    const viaSite = r.via === "explorers";
    if (!viaSite && !isTrusted.has(who) && (!madeAt || t - Date.parse(madeAt) < limits.NEW_ACCOUNT_DAYS * DAY)) {
      park.push({ ...r, why: madeAt ? "a GitHub account under a week old" : "an account GitHub could not describe" });
      continue;
    }
    const cap = viaSite || isTrusted.has(who) ? limits.PER_DAY_TRUSTED : limits.PER_DAY;
    const fromToday = r.created_at.slice(0, 10) === today;
    const used = usedToday.get(who) ?? 0;
    if (take.length >= limits.RUN_MAX || (fromToday && used >= cap)) {
      wait.push(r);
      continue;
    }
    if (fromToday) usedToday.set(who, used + 1);
    take.push(r);
  }
  return { take, park, wait };
}

/**
 * "needs info" reports with no word for QUIET_DAYS: closed with a kind note. `updated_at` moves on any comment, so a
 * reply from the reporter keeps it open (the run reads that reply instead).
 * @param {Report[]} needsInfo
 * @param {string} now
 */
export function quietToClose(needsInfo, now, limits = LIMITS) {
  const t = Date.parse(now);
  return needsInfo.filter((r) => t - Date.parse(r.updated_at) >= limits.QUIET_DAYS * DAY);
}

/**
 * Away mode (design section 3): on when an open issue labelled "away" exists in SSE4, its title the notice. It also
 * turns itself on when the oldest daily digest Alex has not answered is AUTO_AWAY_DAYS old; any answer turns that off.
 * @param {{ awayIssue: { title: string, number: number } | null, oldestUnanswered: string | null, now: string }} o
 */
export const AUTO_AWAY_DAYS = 7;
export const AUTO_AWAY_NOTICE = "Alex is away for now. Simple fixes carry on; everything else is on hold until he is back.";
export function awayState({ awayIssue, oldestUnanswered, now }) {
  if (awayIssue) return { away: true, notice: awayIssue.title, issue: awayIssue.number, auto: false };
  if (oldestUnanswered && Date.parse(now) - Date.parse(oldestUnanswered) >= AUTO_AWAY_DAYS * DAY) return { away: true, notice: AUTO_AWAY_NOTICE, issue: null, auto: true };
  return { away: false, notice: null, issue: null, auto: false };
}

/**
 * Closing the loop on reports Tars has already answered (issue 1236, 18 Dec 2026: the reporter said at 06:28 UTC that
 * the fix had not worked, and no run saw it). `tracked` is every issue Tars acted on in the last LOOP_DAYS, as GitHub
 * answers it now: `status` 200, or 404 when the issue has gone from view; `total` the comment count GitHub keeps for it
 * and `updated_at` its last activity (both from the repository's event list, which still carries a hidden issue); and,
 * where it can be read, its state, labels and visible comments.
 * - `vanished`: a report GitHub no longer shows, to Tars or to anyone. On 18 Dec this was a reporter's account hidden by
 *   GitHub: their issues and comments 404 or drop out of every list, while Tars's own comments stay. What they write
 *   cannot be read, so Alex is told, and told again whenever the report shows new activity (`told` holds
 *   `repo#n@updated_at` keys already in a digest).
 * - `replies`: someone other than Tars wrote after Tars's last word, or the report has comments GitHub counts but does
 *   not show (`hidden`). On a closed report this is the "still broken" case (first-pass.md section 4); on an open one an
 *   answer to read. The run reads the words and decides.
 * @param {{ tracked: { repo: string, number: number, status: number, total?: number, updated_at?: string, state?: string, labels?: string[], title?: string, comments?: { user: string, created_at: string, body: string }[] }[], bot: string, told?: string[] }} o
 */
export const LOOP_DAYS = 60;
export function loopChecks({ tracked, bot, told = [] }) {
  const key = (t) => `${t.repo}#${t.number}`;
  const was = new Set(told);
  const vanished = [];
  const replies = [];
  for (const t of tracked) {
    const cs = [...(t.comments ?? [])].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    const hidden = Math.max(0, (t.total ?? cs.length) - cs.length);
    if (t.status === 404) {
      const mark = `${key(t)}@${t.updated_at ?? ""}`;
      vanished.push({ report: key(t), mark, new: !was.has(mark), last_activity: t.updated_at ?? null, unseen_comments: hidden });
      continue;
    }
    if (t.status !== 200) continue;
    // An explorer's answer carried by Tars (FB4) is the reporter speaking, though Tars posted it.
    const carried = (c) => c.user === bot && c.body.includes(NOTE_MARK);
    let last = -1;
    cs.forEach((c, i) => {
      if (c.user === bot && !carried(c)) last = i;
    });
    if (last < 0) continue;
    const after = cs.slice(last + 1).filter((c) => carried(c) || (c.user !== bot && !/\[bot\]$/.test(c.user)));
    const lateHidden = hidden > 0 && t.updated_at && Date.parse(t.updated_at) > Date.parse(cs[last].created_at) + 5_000;
    if (after.length || lateHidden) {
      replies.push({
        report: key(t),
        title: t.title ?? "",
        closed: t.state === "closed",
        labels: t.labels ?? [],
        from: [...new Set(after.map((c) => (carried(c) ? (c.body.match(/^\*\*(\S+)\*\* answered in the app/)?.[1] ?? "an explorer") + " (through Explorers)" : c.user)))],
        since: after[0]?.created_at ?? t.updated_at,
        hidden,
        words: after.map((c) => c.body.slice(0, 600)),
      });
    }
  }
  return { vanished, replies };
}
