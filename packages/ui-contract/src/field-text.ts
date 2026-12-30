// A sheet's field as text (track MK): what the box shows, and what is typed read back. Pure; the field sheet draws it.
import type { Json } from "./json.ts";
import { readFigure, roundTo, sayNumber } from "./figures.ts";
import type { FieldRow } from "./making.ts";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** A date typed as people write it ("14 Aug 2031", "Aug 14, 2031", "14/8/2031", "2031-8-14"), as year-month-day. Null when it is none. */
export function readYmd(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ");
  let y: number, m: number, d: number;
  const iso = /^(-?\d{1,6})-(\d{1,2})-(\d{1,2})$/.exec(t);
  const slash = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4,6})$/.exec(t);
  const day = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3,})\.? (\d{1,6})$/.exec(t);
  const month = /^([a-z]{3,})\.? (\d{1,2})(?:st|nd|rd|th)? (\d{1,6})$/.exec(t);
  const named = (w: string) => MONTHS.indexOf(w.slice(0, 3)) + 1;
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (slash) [d, m, y] = [Number(slash[1]), Number(slash[2]), Number(slash[3])];
  else if (day) [d, m, y] = [Number(day[1]), named(day[2]!), Number(day[3])];
  else if (month) [m, d, y] = [named(month[1]!), Number(month[2]), Number(month[3])];
  else return null;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  if (m < 1 || m > 12 || d < 1 || d > [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]!) return null;
  return `${y < 0 ? "-" : ""}${pad(Math.abs(y), 4)}-${pad(m)}-${pad(d)}`;
}

/** What a field's box shows for a value. */
export function fieldText(row: FieldRow, v: Json | undefined): string {
  if (v === undefined || v === null) return "";
  if (row.kind === "figure") return typeof v === "number" ? sayNumber(v, 12) : "";
  if (row.kind === "date") {
    const m = typeof v === "string" ? /^(-?\d+)-(\d\d)-(\d\d)$/.exec(v) : null;
    return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]!.replace(/^./, (c) => c.toUpperCase())} ${Number(m[1])}` : String(v);
  }
  return String(v);
}

/** What was typed in a field, as the value it keeps; empty is no value. */
export function readField(row: FieldRow, text: string): { value: Json | undefined } | { why: string } {
  if (row.kind === "words") return { value: text === "" && row.optional ? undefined : text };
  if (!text.trim()) return { value: undefined };
  if (row.kind === "date") {
    const d = readYmd(text);
    return d ? { value: d } : { why: "Try 14 Aug 2031" };
  }
  if (row.kind !== "figure") return { value: text };
  // A bare number is in the unit the field is kept in; anything else is read with its own.
  let n = Number(text.replace(/[,\s]/g, "").replace("−", "-"));
  if (Number.isNaN(n) && row.figure) {
    const [typed, zero, one] = [text, `0 ${row.unit ?? ""}`, `1 ${row.unit ?? ""}`].map((t) => readFigure(t, row.figure!));
    for (const r of [typed!, zero!, one!]) if (!r.ok) return { why: r.why };
    const si = [typed!, zero!, one!].map((r) => (r.ok ? r.si : NaN)) as [number, number, number];
    n = roundTo((si[0] - si[1]) / (si[2] - si[1]), 12);
  }
  if (!Number.isFinite(n)) return { why: "Type a number" };
  if (row.least !== undefined && n < row.least) return { why: `At least ${sayNumber(row.least, 12)}` };
  if (row.most !== undefined && n > row.most) return { why: `At most ${sayNumber(row.most, 12)}` };
  return { value: n };
}
