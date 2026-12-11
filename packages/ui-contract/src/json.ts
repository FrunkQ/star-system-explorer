/** Plain JSON data (no NaN, no undefined). */
export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

/**
 * Encode a kernel request. The kernel's integer times are i64; JavaScript
 * carries them as bigint, which JSON.stringify refuses, so they are written
 * here as exact decimal digits.
 */
export function encodeRequest(request: unknown): string {
  const marks: string[] = [];
  const text = JSON.stringify(request, (_k, v) => {
    if (typeof v === "bigint") {
      marks.push(v.toString());
      return `\u0000big${marks.length - 1}\u0000`;
    }
    if (typeof v === "number" && !Number.isFinite(v)) throw new Error("non-finite number in a kernel request");
    return v;
  });
  return text.replace(/"\\u0000big(\d+)\\u0000"/g, (_m, i: string) => marks[Number(i)]!);
}

/** An integer literal outside any string, too long to be sure a double holds it (16 digits or more). */
const LONG_INTEGER = /"(?:[^"\\]|\\.)*"|(?<![\d.eE+-])(-?\d{16,})(?![\d.eE])/g;
const EXACT_MARK = "\u0001exact:";

/**
 * Decode a kernel reply with every integer a double cannot hold kept exact, as a bigint (the kernel's i64 dates past
 * 2^53 s, TP2). Strings are passed over whole by the scan, so text that looks like a number inside one is untouched.
 * A reply with no long integer is plain JSON.parse.
 */
export function decodeExact(text: string): unknown {
  if (!/\d{16}/.test(text)) return JSON.parse(text);
  let marked = false;
  const safe = text.replace(LONG_INTEGER, (m, digits: string | undefined) => {
    if (digits === undefined || Number.isSafeInteger(Number(digits))) return m;
    marked = true;
    return `"\\u0001exact:${digits}"`;
  });
  if (!marked) return JSON.parse(text);
  return JSON.parse(safe, (_k, v) => (typeof v === "string" && v.startsWith(EXACT_MARK) ? BigInt(v.slice(EXACT_MARK.length)) : v));
}
