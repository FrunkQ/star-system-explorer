// Which reports a first-pass run reads (feedback loop FB2, handover/feedback/first-pass.md, design section 6).
// Pure: inbox.mjs fetches from GitHub and hands the lists here; tests/ui/feedback-inbox.test.ts reads it in node.
//
// The limits keep a flood cheap to ignore and the pace steady (Alex, 15 and 16 Dec 2026): at most RUN_MAX reports a
// run; at most PER_DAY from one reporter in a UTC day, or PER_DAY_TRUSTED from a trusted one; a report from an account
// younger than NEW_ACCOUNT_DAYS gets the cheap check only and is parked for Alex's digest. The rest wait for the next
// run, oldest first. A "needs info" report quiet for QUIET_DAYS is closed.

export const LIMITS = Object.freeze({ RUN_MAX: 20, PER_DAY: 3, PER_DAY_TRUSTED: 10, NEW_ACCOUNT_DAYS: 7, QUIET_DAYS: 14 });
const DAY = 86_400_000;

/**
 * @typedef {{ repo: string, number: number, title: string, user: string, created_at: string, updated_at: string, labels: string[], url: string }} Report
 * @param {{ reports: Report[], accounts: Record<string, string>, trusted: string[], now: string, limits?: typeof LIMITS }} o
 *   reports: open issues labelled "new", any repository; accounts: each reporter's account creation time.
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
    if (!isTrusted.has(who) && (!madeAt || t - Date.parse(madeAt) < limits.NEW_ACCOUNT_DAYS * DAY)) {
      park.push({ ...r, why: madeAt ? "a GitHub account under a week old" : "an account GitHub could not describe" });
      continue;
    }
    const cap = isTrusted.has(who) ? limits.PER_DAY_TRUSTED : limits.PER_DAY;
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
