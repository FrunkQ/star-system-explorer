// The one reader of an address in the interface: `u:home/sys:sol/body:earth/body:moon`, each segment `kind:key`.
// The grammar and who may use which keys: crates/sse-core/src/address.rs, slug.rs and kinds.rs. Both sides run the rows
// of tests/contract/addresses.json, so they read alike. An address stays a string; these answer about it.

export interface Segment {
  kind: string;
  key: string;
}

const KIND = /^[a-z][a-z0-9_]*$/;
const KEY = /^[A-Za-z0-9._:@-]+$/;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
const SLUG_MAX = 48;

const segment = (part: string): Segment => {
  const i = part.indexOf(":");
  return { kind: part.slice(0, Math.max(i, 0)), key: part.slice(i + 1) };
};

/** An address's segments, or null when it is not one. */
export function readAddress(address: string): Segment[] | null {
  const parts = address.split("/").map(segment);
  const good = parts.every((s, i) => KIND.test(s.kind) && KEY.test(s.key) && (!s.key.startsWith("@") || SLUG.test(s.key.slice(1))) && (s.kind === "u") === (i === 0));
  return good ? parts : null;
}

/** The last segment as written: `body:earth`. */
export const lastOf = (address: string): string => address.slice(address.lastIndexOf("/") + 1);

/** What the thing is: `body` of `.../body:earth`. */
export const kindOf = (address: string): string => segment(lastOf(address)).kind;

/** Its key among its parent's: `earth` of `.../body:earth`. */
export const keyOf = (address: string): string => segment(lastOf(address)).key;

/** What it sits under; "" for a universe. */
export const parentAddress = (address: string): string => address.slice(0, Math.max(0, address.lastIndexOf("/")));

/** The universe it is in: `u:home`. */
export const rootOf = (address: string): string => address.split("/")[0]!;

/** The system it is in (or is); null outside any. */
export function systemOf(address: string): string | null {
  return /^(.*\/sys:[^/]+)/.exec(address)?.[1] ?? null;
}

/** Is `inner` the thing at `outer`, or anything under it? */
export const isWithin = (inner: string, outer: string): boolean => inner === outer || inner.startsWith(`${outer}/`);

/** Did people at the table make it (or import it)? The universe never uses an `@` key. */
export const isAuthored = (address: string): boolean => keyOf(address).startsWith("@");

/** FNV-1a 32 of a text, in hex: the kernel's `lane32::fnv1a32`. */
function fnv1a32(text: string): string {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(text)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}

/** A text (a seed, an id; never a secret name) as the key of a thing the table makes, without its `@`. */
export function addressSlug(text: string): string {
  const s =
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "x";
  return s.length <= SLUG_MAX ? s : `${s.slice(0, SLUG_MAX - 7).replace(/-+$/, "")}-${fnv1a32(text).slice(0, 6)}`;
}
