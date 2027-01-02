// My reports (feedback loop FB3, design section 4; Alex 16 Dec 2026: "close the loop... keep a track of any requests
// sent. And informed if it's updated. Not using AI or anything, just periodically probing").
//
// The person presses Submit on GitHub, not here, so the app never learns the issue's number. Each report therefore
// carries a short random code in its details ("Report code: r-7f3k2"), kept on this device when the person opens the
// form. When the app opens it asks GitHub's public data, with no key, where each code is and how its issue stands, at
// most every CHECK_EVERY_MS; a report whose state moved since last seen puts a dot on Help. Only the issue's own
// public state is read: its labels, bin (milestone), open or closed, and Tars's latest comment for the reason.
//
// The sums are pure (tests/ui/my-reports.test.ts); `checkReports` takes the fetch it uses.

import { REPORT_REPO } from "./report.ts";

/** One report this device sent, as kept. */
export interface KeptReport {
  code: string;
  title: string;
  /** When the form was opened, ISO. */
  sent: string;
  /** Found on GitHub: its number and page. */
  number?: number;
  url?: string;
  /** The state as last read, and as last shown to the person. */
  state?: ReportState;
  seen?: ReportState;
  /** Why, in a line: Tars's latest comment, first sentence or two. */
  why?: string;
  bin?: string | null;
  /**
   * Sent through Explorers (FB4, Alex 18 Dec 2026: "If the users never feel they leave SSE"): its state, Tars's replies
   * and the person's answers are read from Explorers with this device's key, never from GitHub.
   */
  via?: "explorers";
  notes?: { from: "you" | "tars"; body: string; at: string; carried: boolean }[];
  /** Names of files sent privately with it through Explorers (D-118 there): only Alex and Tars can open them. */
  files?: string[];
  /** How many of Tars's replies the person has seen: a new one is a move too, whatever the state. */
  heard?: number;
}

/** Tars's replies under a report sent through Explorers. */
export const tarsReplies = (r: KeptReport): number => (r.notes ?? []).filter((n) => n.from === "tars").length;

export type ReportState = "sent" | "queued" | "received" | "needs-info" | "confirmed" | "waiting" | "planned" | "being-fixed" | "fixed-in-beta" | "released" | "answered" | "duplicate" | "not-planned" | "closed";

/** States after which the person may say the fix did not work (Alex, 17 Dec 2026: "allow users to reopen"). */
export const REOPENABLE: ReadonlySet<ReportState> = new Set(["fixed-in-beta", "released", "answered", "closed"]);
export const canSayStillBroken = (r: KeptReport): boolean => !!r.number && !!r.state && REOPENABLE.has(r.state);

/**
 * The line a "still broken" report carries: which report it follows. Tars reads it, reopens that report with what
 * the person still sees, and hands it back to whoever made the fix (handover/feedback/first-pass.md).
 */
export const followsLine = (r: KeptReport): string => `- Follows: #${r.number}${r.url ? ` (${r.url})` : ""}, still broken after the fix`;
export const stillBrokenTitle = (r: KeptReport): string => `Still broken: ${r.title || `#${r.number}`}`.slice(0, 120);

export const STATE_WORDS: Record<ReportState, string> = {
  sent: "Sent; not found on GitHub yet",
  queued: "Sent; Tars picks it up within a few hours",
  received: "Received; Tars reads it within a few hours",
  "needs-info": "Needs more from you",
  confirmed: "Confirmed",
  waiting: "Read; waiting for Alex to decide",
  planned: "Planned",
  "being-fixed": "Being fixed",
  "fixed-in-beta": "Fixed on the beta site",
  released: "Fixed and released",
  answered: "Answered",
  duplicate: "Already reported; followed there",
  "not-planned": "Not planned",
  closed: "Closed",
};

const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
/** A short code no one would type by chance: "r-" and seven letters or digits. */
export function newReportCode(random: () => number = Math.random): string {
  let s = "r-";
  for (let i = 0; i < 7; i++) s += ALPHABET[Math.floor(random() * ALPHABET.length)];
  return s;
}
export const codeLine = (code: string) => `- Report code: ${code} (lets the app that sent this follow it)`;

/** The fields of a GitHub issue this reads (REST `issues` or `search/issues` item). */
export interface IssueData {
  number: number;
  html_url: string;
  state: "open" | "closed";
  state_reason?: string | null;
  labels: ({ name: string } | string)[];
  milestone?: { title: string } | null;
  body?: string | null;
  pull_request?: unknown;
}

/** Where an issue stands, in the board's words, from its public labels, bin and state. */
export function stateOf(i: IssueData): ReportState {
  const has = new Set(i.labels.map((l) => (typeof l === "string" ? l : l.name).toLowerCase()));
  if (i.state === "closed") {
    if (has.has("duplicate") || i.state_reason === "duplicate") return "duplicate";
    if (has.has("not planned") || i.state_reason === "not_planned") return "not-planned";
    if (has.has("fixed in beta")) return "fixed-in-beta";
    if (has.has("user issue")) return "answered";
    if (has.has("bug") || has.has("idea") || has.has("confirmed")) return "released";
    return "closed";
  }
  if (has.has("fixed in beta")) return "fixed-in-beta";
  if (has.has("needs info")) return "needs-info";
  if (i.milestone?.title === "Now") return "being-fixed";
  if (i.milestone) return "planned";
  if (has.has("waiting for alex")) return "waiting";
  if (has.has("confirmed")) return "confirmed";
  return "received";
}

/** The first sentence or two of one of Tars's comments, without its signature: the reason beside a report's state. */
export function firstWords(body: string): string {
  const text = body
    .split("\n")
    .filter((l) => !/^\s*>?\s*—\s*Tars/.test(l))
    .join(" ")
    .replace(/[*_`#>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const two = text.match(/^(.+?[.!?])(\s+.+?[.!?])?(\s|$)/);
  return (two ? two[1]! + (two[2] ?? "") : text).slice(0, 280);
}

/** The first sentence or two of Tars's latest comment, without its signature, as the reason beside the state. */
export function reasonOf(comments: readonly { body?: string | null }[]): string | undefined {
  for (let k = comments.length - 1; k >= 0; k--) {
    const body = comments[k]!.body ?? "";
    if (/Tars/.test(body)) return firstWords(body);
  }
  return undefined;
}

/** Reports whose state moved since the person last looked: the dot on Help. */
export const moved = (rs: readonly KeptReport[]) =>
  rs.filter((r) => (r.state && r.state !== "sent" && r.state !== "queued" && r.state !== r.seen) || tarsReplies(r) > (r.heard ?? 0));

/** The GitHub search for codes not yet found: one query per five codes, so a busy device stays inside the no-key limit. */
export function searchUrls(codes: readonly string[], repo = REPORT_REPO): string[] {
  const out: string[] = [];
  for (let i = 0; i < codes.length; i += 5) {
    const q = `repo:${repo} is:issue in:body ${codes.slice(i, i + 5).map((c) => `"${c}"`).join(" OR ")}`;
    out.push(`https://api.github.com/search/issues?per_page=20&q=${encodeURIComponent(q)}`);
  }
  return out;
}

// Looking for replies as the app opens is the person's choice, off until they tick it (OF1, 2 Jan 2027: nothing is asked
// of anyone outside this device unasked). Opening Report a problem always looks.
const LOOK = "sse4.reports.look";
export function looksAtOpen(): boolean {
  try {
    return localStorage.getItem(LOOK) === "yes";
  } catch {
    return false;
  }
}
export function lookAtOpen(on: boolean): void {
  try {
    if (on) localStorage.setItem(LOOK, "yes");
    else localStorage.removeItem(LOOK);
  } catch {
    /* blocked storage: the choice is simply not kept */
  }
}

/** How often the app asks GitHub, and how long a report is followed after it ends. */
export const CHECK_EVERY_MS = 3 * 3600_000;
export const FOLLOW_DAYS = 120;
const ENDED: ReadonlySet<ReportState> = new Set(["released", "answered", "duplicate", "not-planned", "closed"]);

/**
 * Read every kept report's state from GitHub and give the list back updated (nothing kept is lost on a failed read).
 * Ended reports seen by the person are read no more; a report never found stops being searched after FOLLOW_DAYS.
 */
export async function checkReports(kept: readonly KeptReport[], now: Date, get: typeof fetch, repo = REPORT_REPO): Promise<KeptReport[]> {
  const head = { headers: { accept: "application/vnd.github+json" } };
  const json = async (url: string): Promise<unknown> => {
    const r = await get(url, head);
    return r.ok ? r.json() : null;
  };
  const fresh = (r: KeptReport) => now.getTime() - Date.parse(r.sent) < FOLLOW_DAYS * 86_400_000;
  const out = kept.map((r) => ({ ...r }));
  // Reports sent through Explorers are read there (through-explorers.ts), never searched for here.
  const lost = out.filter((r) => r.number === undefined && fresh(r) && r.via !== "explorers");
  for (const url of searchUrls(lost.map((r) => r.code), repo)) {
    const found = (await json(url).catch(() => null)) as { items?: IssueData[] } | null;
    for (const item of found?.items ?? []) {
      if (item.pull_request) continue;
      const r = lost.find((x) => item.body?.includes(x.code));
      if (r) Object.assign(r, { number: item.number, url: item.html_url });
    }
  }
  for (const r of out) {
    if (r.number === undefined || r.via === "explorers") continue;
    if (r.state && ENDED.has(r.state) && r.seen === r.state) continue;
    const issue = (await json(`https://api.github.com/repos/${repo}/issues/${r.number}`).catch(() => null)) as IssueData | null;
    if (!issue) continue;
    const state = stateOf(issue);
    if (state !== r.state) {
      const comments = (await json(`https://api.github.com/repos/${repo}/issues/${r.number}/comments?per_page=30`).catch(() => null)) as { body?: string }[] | null;
      r.why = (Array.isArray(comments) && reasonOf(comments)) || r.why;
    }
    Object.assign(r, { state, bin: issue.milestone?.title ?? null });
  }
  return out;
}

// Kept on this device, beside the other per-device choices.
const KEY = "sse4.reports";
const CHECKED = "sse4.reports.checked";
export function loadReports(): KeptReport[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? (v as KeptReport[]).filter((r) => typeof r?.code === "string") : [];
  } catch {
    return [];
  }
}
export function saveReports(rs: readonly KeptReport[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(rs.slice(-50)));
  } catch {
    /* blocked storage: the list is simply not kept */
  }
}
/** Keep a report as its form opens (pressing the link is as far as the app can see). */
export function keepReport(code: string, title: string, now = new Date(), via?: "explorers"): void {
  const rs = loadReports();
  const state: ReportState = via ? "queued" : "sent";
  if (!rs.some((r) => r.code === code)) saveReports([...rs, { code, title, sent: now.toISOString(), state, seen: state, ...(via ? { via } : {}) }]);
}
/** The person has looked: every state as read is now seen. */
export function markReportsSeen(): void {
  saveReports(loadReports().map((r) => ({ ...r, seen: r.state, ...(r.via ? { heard: tarsReplies(r) } : {}) })));
}
/**
 * Check GitHub if it is time (at most every CHECK_EVERY_MS); gives the list, read or as kept. With `explorers` (this
 * device's connection), the reports sent through Explorers are read there each time: one small call to our own site,
 * which also brings reports this account sent from another device or the site.
 */
export async function refreshReports(now = new Date(), get: typeof fetch = fetch, force = false, explorers?: (kept: KeptReport[]) => Promise<KeptReport[]>): Promise<KeptReport[]> {
  let rs = loadReports();
  if (explorers) {
    rs = await explorers(rs).catch(() => rs);
    saveReports(rs);
  }
  let last = 0;
  try {
    last = Number(localStorage.getItem(CHECKED) ?? 0);
  } catch {
    /* blocked storage */
  }
  if (!rs.some((r) => r.via !== "explorers") || (!force && now.getTime() - last < CHECK_EVERY_MS)) return rs;
  const next = await checkReports(rs, now, get).catch(() => rs);
  // Merge with what was kept meanwhile (a report sent while reading).
  const merged = [...next, ...loadReports().filter((r) => !next.some((x) => x.code === r.code))];
  saveReports(merged);
  try {
    localStorage.setItem(CHECKED, String(now.getTime()));
  } catch {
    /* blocked storage */
  }
  return merged;
}

/** Confirmed, still-open problems for anyone to see before reporting ("yes, we know"). */
export const KNOWN_URL = `https://api.github.com/repos/${REPORT_REPO}/issues?labels=confirmed&state=open&per_page=20`;
export function knownProblems(issues: unknown): { number: number; title: string; url: string }[] {
  if (!Array.isArray(issues)) return [];
  return issues.filter((i) => i && typeof i.title === "string" && typeof i.number === "number" && !i.pull_request).map((i) => ({ number: i.number, title: i.title, url: i.html_url }));
}
