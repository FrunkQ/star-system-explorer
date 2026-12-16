// The Report sheet's sums (feedback loop FB1, handover/design/SSE4-feedback-loop-design.md sections 1 and 5).
//
// A report leaves the app as a link to GitHub's own issue form with its fields already filled in: nothing is hosted,
// the person reads every word before it goes (the preview), and presses Submit on GitHub. The repositories are public,
// so what is attached by default carries no names, notes or campaign text: the build, the browser, the desk and view,
// the kind of thing selected, the error the app raised, and the last few presses by command id only.
//
// Nothing here touches the page: the sheet (ReportSheet.svelte) and the shell hand it plain values, and the tests in
// tests/ui/report.test.ts read it in node.

/** The repository whose issue forms the sheet fills (`.github/ISSUE_TEMPLATE/`). */
export const REPORT_REPO = "FrunkQ/star-system-explorer";
/** Questions and ideas that are not yet a report (Discussions, switched on with FB1). */
export const DISCUSSIONS_URL = `https://github.com/${REPORT_REPO}/discussions`;
/**
 * The one public board across SSE4, SSE3 and Explorers (a GitHub Project on Alex's account). Empty until he has made
 * it; a link shows only once it has its real address here, none is guessed (as the support links in alpha.ts).
 */
export const BOARD_URL = "";

/** The three forms, by the file each one is in `.github/ISSUE_TEMPLATE/`. */
export const REPORT_KINDS = [
  { value: "broken", label: "Something is broken", form: "broken.yml", what: "What happened?", expected: "What did you expect to happen?" },
  { value: "import", label: "An import went wrong", form: "import.yml", what: "What went wrong with the import?", expected: "What did you expect to see?" },
  { value: "idea", label: "I have an idea", form: "idea.yml", what: "What would you like SSE4 to do?", expected: "What would it help you with?" },
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number]["value"];
export const kindOf = (k: ReportKind) => REPORT_KINDS.find((x) => x.value === k)!;

/** What the app knows about where the person is, none of it their own words or campaign. */
export interface ReportContext {
  /** "Beta build 1a2b3c4", "Release v4.0.1", or "Local build". */
  build: string;
  /** Kernel version, when it started. */
  kernel: string;
  browser: string;
  graphics: string;
  /** The measured device tier. */
  tier: string;
  desk: string;
  /** The screen in front, by its id (system, body, true...). */
  screen: string;
  /** The level on the place line (system, world, galaxy, workshop...). */
  level: string;
  /** The kind of thing selected (a moon, a star), never its name. */
  selected: string | null;
  /** The error the app raised, when the report came from one. */
  error: string | null;
  /** The last few presses, by command id only. */
  actions: readonly string[];
}

/** A browser's name and major version and the system, from its user agent: "Chrome 131 on Windows". */
export function browserName(ua: string): string {
  const hit = [/(Edg)\/(\d+)/, /(OPR)\/(\d+)/, /(Firefox)\/(\d+)/, /(Chrome)\/(\d+)/, /Version\/(\d+).*(Safari)\//].map((re) => ua.match(re)).find((m) => m);
  const names: Record<string, string> = { Edg: "Edge", OPR: "Opera", Firefox: "Firefox", Chrome: "Chrome", Safari: "Safari" };
  const name = hit ? (hit[2] === "Safari" ? `Safari ${hit[1]}` : `${names[hit[1]!]} ${hit[2]}`) : "Unknown browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "an unknown system";
  return `${name} on ${os}`;
}

/** The attached details as the issue shows them: one line each, in words. */
export function contextText(c: ReportContext): string {
  const lines = [
    `- Build: ${c.build}${c.kernel ? ` (kernel ${c.kernel})` : ""}`,
    `- Browser: ${c.browser}`,
    `- Graphics: ${c.graphics}, device tier ${c.tier || "not measured"}`,
    `- Where: ${c.desk} desk, ${c.screen} screen, ${c.level} level${c.selected ? `, a ${c.selected} selected` : ""}`,
  ];
  if (c.actions.length) lines.push(`- Last presses: ${c.actions.join(", ")}`);
  if (c.error) lines.push("", "Error the app raised:", "```", c.error.slice(0, 1500), "```");
  return lines.join("\n");
}

/** A title from the first sentence of what happened, short enough for a list. */
export function titleFrom(what: string, max = 70): string {
  const first = what.trim().split(/(?<=[.!?])\s|\n/)[0]?.trim() ?? "";
  return first.length <= max ? first : `${first.slice(0, max - 1).trimEnd()}…`;
}

/** GitHub's longest comfortable link; past it the context, then the person's text, is shortened with a note. */
export const URL_MAX = 7500;
const CUT = "\n\n(Shortened to fit the link: add the rest on GitHub.)";

export interface ReportDraft {
  kind: ReportKind;
  title: string;
  what: string;
  expected: string;
  /** The attached details as the person left them in the preview. */
  context: string;
}

/**
 * The link that opens GitHub's issue form for this draft with every field filled in (issue forms read each field from
 * the query string by its `id`). Kept under URL_MAX by shortening the attached details first, then the person's words.
 */
export function issueUrl(d: ReportDraft, repo = REPORT_REPO): string {
  const build = (x: ReportDraft) => {
    const q = new URLSearchParams({ template: kindOf(x.kind).form, title: x.title, what: x.what, expected: x.expected, context: x.context });
    return `https://github.com/${repo}/issues/new?${q.toString()}`;
  };
  let draft = { ...d };
  for (const field of ["context", "what", "expected"] as const) {
    let text = draft[field];
    while (build(draft).length > URL_MAX && text.length > 0) {
      text = text.slice(0, Math.floor(text.length * 0.8)).trimEnd();
      draft = { ...draft, [field]: text + CUT };
    }
    if (build(draft).length <= URL_MAX) break;
  }
  return build(draft);
}

// The last few presses, by command id only (no arguments: those can carry names and places). The shell's one door
// notes each command it runs; Help and Report themselves are left out, as they say nothing about the problem.
const PRESSES = 8;
const presses: string[] = [];
export function notePress(command: string): void {
  if (command === "help" || command === "report") return;
  if (presses[presses.length - 1] === command) return;
  presses.push(command);
  if (presses.length > PRESSES) presses.shift();
}
export const recentPresses = (): readonly string[] => [...presses];

// "Report this" on an error message anywhere in the shell, and "Report a problem" on the start sheet: the press is
// handed to the one door the shell sets, so it is a screen command (`report`) like any other trigger, wherever it is.
let door: ((error?: string) => void) | null = null;
export function setReportDoor(open: ((error?: string) => void) | null): void {
  door = open;
}
export function reportThis(error?: string): void {
  door?.(error);
}
// "Ask Tars" beside the same messages (Alex 16 Dec 2026: Tars should kick in whenever errors are shown): the error is put
// to Tars as a question, through the `agents` screen command.
let askDoor: ((error: string) => void) | null = null;
export function setAskDoor(open: ((error: string) => void) | null): void {
  askDoor = open;
}
export function askTarsAbout(error: string): void {
  askDoor?.(error);
}
/** The question Tars is asked about an error. */
export const errorQuestion = (error: string) => `The app showed this error: "${error.trim().slice(0, 400)}". What does it mean, and what can I do?`;
/** Errors the page meets that are not problems (the browser's own housekeeping), never offered to Tars or a report. */
export const quietError = (message: string) => /ResizeObserver loop|^Script error\.?$|AbortError/i.test(message);

// Away mode (FB2): Alex can put the loop on hold. The notice lives in one open issue labelled `away` in SSE4 (its
// title is the notice), so it changes without a release. Read once per page, only when the sheet opens, from GitHub's
// public data with no key.
export const AWAY_URL = `https://api.github.com/repos/${REPORT_REPO}/issues?labels=away&state=open&per_page=1`;
/** The notice from the issues list GitHub gives back, or null when there is none. */
export function awayNotice(issues: unknown): string | null {
  if (!Array.isArray(issues)) return null;
  const first = issues.find((i): i is { title: string } => !!i && typeof i === "object" && typeof (i as { title?: unknown }).title === "string" && !("pull_request" in i));
  return first ? first.title.trim().slice(0, 240) || null : null;
}
let away: Promise<string | null> | null = null;
export function readAwayNotice(get: typeof fetch = fetch): Promise<string | null> {
  away ??= get(AWAY_URL, { headers: { accept: "application/vnd.github+json" } })
    .then((r) => (r.ok ? r.json() : null))
    .then(awayNotice)
    .catch(() => null);
  return away;
}
