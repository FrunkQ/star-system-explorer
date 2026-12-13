// Text kept inside a PNG file (PC9, Alex 11 Dec 2026 "yes i like that"): a saved postcard picture carries its own
// postcard record, so dropping the picture back on SSE4 reopens the view. PNG's own place for words is a text chunk;
// this writes one uncompressed international text chunk (iTXt, UTF-8) just before the end of the file and reads it back
// (iTXt uncompressed, or plain tEXt). Pure bytes in, bytes out: no canvas, no browser. Image viewers ignore the chunk;
// social and chat apps usually strip it, which is why the postcard link stays.

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

/** Is this a PNG file (its eight signature bytes)? */
export function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && SIGNATURE.every((b, i) => bytes[i] === b);
}

let table: Uint32Array | null = null;
function crc32(bytes: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const b of bytes) c = table[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

interface Chunk {
  type: string;
  /** Where the chunk starts (its length field) and ends (after its CRC). */
  from: number;
  to: number;
  data: Uint8Array;
}

/** The file's chunks in order; null when it is not a whole, well-formed PNG. */
function chunks(bytes: Uint8Array): Chunk[] | null {
  if (!isPng(bytes)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: Chunk[] = [];
  let at = 8;
  while (at + 12 <= bytes.length) {
    const len = view.getUint32(at);
    const end = at + 12 + len;
    if (end > bytes.length) return null;
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    out.push({ type, from: at, to: end, data: bytes.subarray(at + 8, at + 8 + len) });
    at = end;
    if (type === "IEND") return out;
  }
  return null;
}

/** A keyword PNG allows: 1 to 79 printable Latin-1 letters, no space at either end. */
function goodKeyword(k: string): boolean {
  return k.length >= 1 && k.length <= 79 && /^[\x21-\x7e\xa1-\xff](?:[\x20-\x7e\xa1-\xff]*[\x21-\x7e\xa1-\xff])?$/.test(k);
}

/** The keyword and text a text chunk holds; null for one this reader does not take (a compressed iTXt). */
function textOf(c: Chunk): { keyword: string; text: string } | null {
  const zero = c.data.indexOf(0);
  if (zero < 1) return null;
  const keyword = String.fromCharCode(...c.data.subarray(0, zero));
  if (c.type === "tEXt") return { keyword, text: String.fromCharCode(...c.data.subarray(zero + 1)) };
  if (c.type !== "iTXt" || c.data[zero + 1] !== 0) return null;
  // Compression flag 0, method, then language tag and translated keyword, each ended by a zero.
  const lang = c.data.indexOf(0, zero + 3);
  const translated = lang < 0 ? -1 : c.data.indexOf(0, lang + 1);
  if (translated < 0) return null;
  try {
    return { keyword, text: new TextDecoder("utf-8", { fatal: true }).decode(c.data.subarray(translated + 1)) };
  } catch {
    return null;
  }
}

/** The text kept under `keyword`, or null when the file is not a PNG or holds none. */
export function pngText(bytes: Uint8Array, keyword: string): string | null {
  for (const c of chunks(bytes) ?? []) {
    if (c.type !== "iTXt" && c.type !== "tEXt") continue;
    const t = textOf(c);
    if (t?.keyword === keyword) return t.text;
  }
  return null;
}

/** The same PNG with `text` kept under `keyword` (any text already kept under it is replaced). Throws on a file that
 * is not a whole PNG or a keyword PNG does not allow. */
export function pngWithText(bytes: Uint8Array, keyword: string, text: string): Uint8Array {
  if (!goodKeyword(keyword)) throw new Error(`"${keyword}" is not a keyword a PNG allows`);
  const list = chunks(bytes);
  if (!list) throw new Error("not a whole PNG file");
  const kept = list.filter((c) => !((c.type === "iTXt" || c.type === "tEXt") && textOf(c)?.keyword === keyword));
  const words = new TextEncoder().encode(text);
  const data = new Uint8Array(keyword.length + 5 + words.length);
  for (let i = 0; i < keyword.length; i++) data[i] = keyword.charCodeAt(i);
  // keyword, 0, compression flag 0, method 0, empty language tag 0, empty translated keyword 0, then the words.
  data.set(words, keyword.length + 5);
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set([0x69, 0x54, 0x58, 0x74], 4); // "iTXt"
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  const parts = [bytes.subarray(0, 8), ...kept.slice(0, -1).map((c) => bytes.subarray(c.from, c.to)), chunk, bytes.subarray(kept.at(-1)!.from, kept.at(-1)!.to)];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
