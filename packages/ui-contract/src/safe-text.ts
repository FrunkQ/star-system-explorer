// The one safe path for text that comes from outside the code: pack contents, a universe's names, names people type,
// room messages and file contents. Packs are shared and sold, so every word in one is untrusted, everywhere.
//
// Three tools, and nothing else may turn such text into markup or a link:
// - `Words`: words with a little emphasis, shown by chart-grammar's Words.svelte as text nodes only. Use it in place of a
//   string of HTML whenever a sentence needs a bold name or a muted aside.
// - `escapeHtml`: for the few places that write a whole HTML file (the Atlas's saved page).
// - `safeHref`: the only way a link from data reaches an href; it keeps http and https and drops everything else.
// tests/ui/no-raw-html.test.ts refuses {@html}, innerHTML and their kin anywhere else in the UI.

/** One piece of a sentence: plain words, bold words, or muted words. */
export type WordPart = string | { b: string } | { mut: string };
/** A sentence with a little emphasis, kept as parts so it is never parsed as markup. */
export type Words = readonly WordPart[];

/** The sentence's plain words, for a title, a label or a test. */
export function wordsText(s: Words): string {
  return s.map((p) => (typeof p === "string" ? p : "b" in p ? p.b : p.mut)).join("");
}

/** Text made safe to place inside HTML, in element content or a quoted attribute. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** A link from data, or null: only http and https addresses are ever made into links (no javascript:, data: or file:). */
export function safeHref(url: string | null | undefined): string | null {
  if (typeof url !== "string" || !url.trim()) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}
