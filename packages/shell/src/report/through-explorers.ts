// Reports sent through Explorers (feedback loop FB4; Alex, 18 Dec 2026: "If the users never feel they leave SSE - that
// is even better - use the mechanisms we have").
//
// A device connected to Explorers (the pairing the Publish sheet already uses, push.ts) sends its report straight to
// Explorers with that key: no GitHub page opens and no GitHub account is needed. Tars collects it on his next run,
// files it on GitHub under his own name crediting the person's Explorers handle, and writes back where it stands and
// what he said (Explorers D-116; scripts/feedback/explorers.mjs). The app reads that back here, with the same key, and
// the person answers here too. GitHub stays where the work is tracked; a GitHub account hidden or lost can no longer
// cut a reporter off (issues 1223 and 1236, 18 Dec 2026).
//
// Pure apart from the fetch it is handed: tests/ui/through-explorers.test.ts reads it in node.

import { EXPLORERS_ORIGIN } from "../../../ui-contract/src/index.ts";
import { firstWords, type KeptReport, type ReportState } from "./my-reports.ts";
import type { ReportDraft } from "./report.ts";

/** A report as Explorers gives it back (its `Shown`, src/lib/server/feedback.ts there). */
export interface ExplorersReport {
  code: string;
  title: string;
  state: string;
  bin: string | null;
  sent: string;
  number: number | null;
  url: string | null;
  notes: { from: "you" | "tars"; body: string; at: string; carried: boolean }[];
  /** Files sent privately with it (Explorers D-118): names only, since only Alex and Tars can open them. */
  files?: { name: string; size: number; at: string }[];
}

type Fetch = typeof fetch;
export type Answer<T> = ({ ok: true } & T) | { ok: false; why: string; status?: number };

const STATES: readonly ReportState[] = ["queued", "received", "needs-info", "confirmed", "waiting", "planned", "being-fixed", "fixed-in-beta", "released", "answered", "duplicate", "not-planned", "closed"];
const asState = (s: string): ReportState => (STATES.includes(s as ReportState) ? (s as ReportState) : "received");

async function call(token: string, path: string, get: Fetch, body?: unknown): Promise<{ status: number; json: Record<string, unknown> | null } | { why: string }> {
  try {
    const r = await get(`${EXPLORERS_ORIGIN}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: r.status, json };
  } catch (e) {
    return { why: `Explorers could not be reached (${(e as Error).message}).` };
  }
}

const refusal = (a: { status: number; json: Record<string, unknown> | null }): { ok: false; why: string; status: number } => ({
  ok: false,
  status: a.status,
  why:
    a.status === 401
      ? "Explorers no longer knows this device: connect again."
      : typeof a.json?.message === "string"
        ? a.json.message
        : a.status === 404
          ? "Explorers is not taking reports yet (its update has not reached the site)."
          : `Explorers answered ${a.status}.`,
});

/** The issue a "still broken" report follows, from the line the sheet puts in its details. */
export const followsOf = (details: string): number | null => {
  const m = details.match(/Follows: #(\d+)/);
  return m ? Number(m[1]) : null;
};

/** Send one report. Sending the same code twice is safe: Explorers keeps it once. */
export async function sendThroughExplorers(token: string, d: ReportDraft, code: string, get: Fetch = fetch): Promise<Answer<{ report: ExplorersReport }>> {
  const a = await call(token, "/api/v4/feedback", get, { product: "sse4", kind: d.kind, title: d.title, what: d.what, expected: d.expected, context: d.context, code, follows: followsOf(d.context) });
  if ("why" in a) return { ok: false, why: a.why };
  if (a.status !== 200 || !a.json?.ok) return refusal(a);
  return { ok: true, report: a.json.report as ExplorersReport };
}

/**
 * Send a file privately with a report (Explorers D-118): a save or anything else that shows the problem. It goes into
 * Explorers' private store, never on GitHub; only Alex and Tars can open it, and it is deleted after 30 days. The raw
 * bytes go as the body (a cross-origin form post would be refused), the name, report code and note in the address.
 */
export async function sendFileThroughExplorers(token: string, code: string, file: { name: string; bytes: Blob | ArrayBuffer | Uint8Array }, note = "", get: Fetch = fetch): Promise<Answer<{ file: { id: string; name: string; size: number } }>> {
  const q = new URLSearchParams({ name: file.name.slice(0, 200), code, ...(note.trim() ? { note: note.trim().slice(0, 1000) } : {}) });
  try {
    const r = await get(`${EXPLORERS_ORIGIN}/api/v4/feedback/file?${q}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream" },
      body: file.bytes as BodyInit,
    });
    const json = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    if (r.status !== 200 || !json?.ok) {
      const no = refusal({ status: r.status, json });
      // Explorers before 0.84.0 has no such route.
      return r.status === 404 && typeof json?.message !== "string" ? { ...no, why: "Explorers is not taking files yet (its update has not reached the site)." } : no;
    }
    return { ok: true, file: json.file as { id: string; name: string; size: number } };
  } catch (e) {
    return { ok: false, why: `Explorers could not be reached (${(e as Error).message}).` };
  }
}

/** Everything this account sent through Explorers, from any device or the site, newest first. */
export async function readThroughExplorers(token: string, get: Fetch = fetch): Promise<Answer<{ reports: ExplorersReport[] }>> {
  const a = await call(token, "/api/v4/feedback", get);
  if ("why" in a) return { ok: false, why: a.why };
  if (a.status !== 200 || !Array.isArray(a.json?.reports)) return refusal(a);
  return { ok: true, reports: a.json.reports as ExplorersReport[] };
}

/** An answer under one of the person's reports: Tars carries it to the GitHub issue on his next run. */
export async function answerThroughExplorers(token: string, code: string, body: string, get: Fetch = fetch): Promise<Answer<object>> {
  const a = await call(token, `/api/v4/feedback/${encodeURIComponent(code)}/note`, get, { body });
  if ("why" in a) return { ok: false, why: a.why };
  if (a.status !== 200 || !a.json?.ok) return refusal(a);
  return { ok: true };
}

/**
 * Fold what Explorers says into the reports kept on this device: each one sent through Explorers takes its state, bin,
 * issue and conversation from there, with Tars's latest reply as the reason; a report this account sent from another
 * device or the site joins the list. Reports sent to GitHub directly are left as they are.
 */
export function mergeExplorers(kept: readonly KeptReport[], theirs: readonly ExplorersReport[]): KeptReport[] {
  const out = kept.map((r) => ({ ...r }));
  for (const e of theirs) {
    const lastTars = [...e.notes].reverse().find((n) => n.from === "tars");
    const fields: Partial<KeptReport> = {
      via: "explorers",
      state: asState(e.state),
      bin: e.bin,
      notes: e.notes,
      ...(e.files?.length ? { files: e.files.map((f) => f.name) } : {}),
      ...(e.number ? { number: e.number } : {}),
      ...(e.url ? { url: e.url } : {}),
      ...(lastTars ? { why: firstWords(lastTars.body) } : {}),
    };
    const k = out.find((r) => r.code === e.code);
    if (k) Object.assign(k, fields);
    else out.push({ code: e.code, title: e.title, sent: e.sent, seen: asState(e.state), heard: e.notes.filter((n) => n.from === "tars").length, ...fields });
  }
  return out.sort((a, b) => a.sent.localeCompare(b.sent));
}

/** The refresh My reports runs when this device is connected (refreshReports' `explorers`). */
export const explorersRefresher =
  (token: string, get: Fetch = fetch) =>
  async (kept: KeptReport[]): Promise<KeptReport[]> => {
    const got = await readThroughExplorers(token, get);
    return got.ok ? mergeExplorers(kept, got.reports) : kept;
  };
