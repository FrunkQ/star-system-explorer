// A universe's events, packed (save size, 6 Dec 2026). The kernel exports each event as JSON with its id in hex, its
// kind, and its body as canonical CBOR written in hex: two characters a byte, about four bytes a byte in the browser's
// two-bytes-a-letter storage, plus the id and kind again for every event. A save, a downloaded file and the opening
// handover to players all carried that. Packed, the events are one run of frames (the id's 32 bytes, the body's length
// as four bytes, the body) written once as base64 (four characters for three bytes), and the browser keeps the bytes
// themselves (campaign-store.ts). The kind is not kept: the body holds it, and the kernel does not read it on import.
// The session packs on export and unpacks on import (Session.exportChronicle, importChronicle), so everything that
// keeps or sends an export carries the packed form, and the kernel's own format is unchanged.
import type { Json } from "./json.ts";

export const PACKED_EVENTS = "sse.events.packed/1";

/** A list of events, packed: how many, and their frames as base64. */
export interface PackedEvents {
  format: typeof PACKED_EVENTS;
  count: number;
  base64: string;
}

const ID_BYTES = 32;

export const isPacked = (x: unknown): x is PackedEvents => !!x && typeof x === "object" && (x as PackedEvents).format === PACKED_EVENTS && typeof (x as PackedEvents).base64 === "string";

function fromHex(hex: string): Uint8Array {
  if (hex.length % 2 || /[^0-9a-f]/i.test(hex)) throw new Error("an event's hex is not hex");
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));
function toHex(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i++) s += HEX[b[i]!];
  return s;
}

export function toBase64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(t: string): Uint8Array {
  const s = atob(t);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** The kernel's events (`{id, cbor}` in hex) as one run of frames. */
export function eventBytes(events: readonly { id?: unknown; cbor?: unknown }[]): Uint8Array {
  const frames = events.map((e) => {
    const id = fromHex(String(e.id ?? ""));
    if (id.length !== ID_BYTES) throw new Error("an event's id is not 32 bytes");
    return { id, body: fromHex(String(e.cbor ?? "")) };
  });
  const out = new Uint8Array(frames.reduce((n, f) => n + ID_BYTES + 4 + f.body.length, 0));
  const view = new DataView(out.buffer);
  let at = 0;
  for (const f of frames) {
    out.set(f.id, at);
    view.setUint32(at + ID_BYTES, f.body.length);
    out.set(f.body, at + ID_BYTES + 4);
    at += ID_BYTES + 4 + f.body.length;
  }
  return out;
}

/** A run of frames back to the kernel's events. */
export function eventsOf(bytes: Uint8Array): { id: string; cbor: string }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: { id: string; cbor: string }[] = [];
  for (let at = 0; at < bytes.length; ) {
    if (at + ID_BYTES + 4 > bytes.length) throw new Error("the packed events end part way through a frame");
    const n = view.getUint32(at + ID_BYTES);
    if (at + ID_BYTES + 4 + n > bytes.length) throw new Error("the packed events end part way through a body");
    out.push({ id: toHex(bytes.subarray(at, at + ID_BYTES)), cbor: toHex(bytes.subarray(at + ID_BYTES + 4, at + ID_BYTES + 4 + n)) });
    at += ID_BYTES + 4 + n;
  }
  return out;
}

export function packEvents(events: readonly { id?: unknown; cbor?: unknown }[]): PackedEvents {
  return { format: PACKED_EVENTS, count: events.length, base64: toBase64(eventBytes(events)) };
}

export function unpackEvents(p: PackedEvents): { id: string; cbor: string }[] {
  const out = eventsOf(fromBase64(p.base64));
  if (out.length !== p.count) throw new Error(`the packed events hold ${out.length}, not the ${p.count} they say`);
  return out;
}

const LISTS = ["events", "record"] as const;

/** A kernel export with its event lists packed (anything already packed, or not an export, is left as it is). */
export function packExport(ex: Json): Json {
  if (!ex || typeof ex !== "object" || Array.isArray(ex)) return ex;
  const o = ex as Record<string, Json>;
  const out: Record<string, Json> = { ...o };
  for (const k of LISTS) if (Array.isArray(o[k])) out[k] = packEvents(o[k] as { id?: unknown; cbor?: unknown }[]) as unknown as Json;
  return out;
}

/** A packed export back to the kernel's form (an unpacked one is left as it is). Throws on damaged packing. */
export function unpackExport(ex: Json): Json {
  if (!ex || typeof ex !== "object" || Array.isArray(ex)) return ex;
  const o = ex as Record<string, Json>;
  const out: Record<string, Json> = { ...o };
  for (const k of LISTS) if (isPacked(o[k])) out[k] = unpackEvents(o[k] as unknown as PackedEvents) as unknown as Json;
  return out;
}

/**
 * A browser's kept save names its events by a stub instead (shell campaign-store.ts keeps the bytes in IndexedDB):
 * how many, and the SHA-256 of their bytes.
 */
export const KEPT_EVENTS = "sse.events.kept/1";
export interface KeptEvents {
  format: typeof KEPT_EVENTS;
  count: number;
  sha256: string;
  /** The bytes kept, so Your data can say how big the campaign is. */
  bytes: number;
}
export const isKeptEvents = (x: unknown): x is KeptEvents => !!x && typeof x === "object" && (x as KeptEvents).format === KEPT_EVENTS && typeof (x as KeptEvents).sha256 === "string";

/** How many events an export holds: in the kernel's form, packed, or kept by this browser. */
export function exportEvents(ex: unknown): number | null {
  const e = (ex as { events?: unknown } | null)?.events;
  return Array.isArray(e) ? e.length : isPacked(e) || isKeptEvents(e) ? e.count : null;
}
