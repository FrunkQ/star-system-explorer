// Gzip, for what travels (save size, 6 Dec 2026; Alex: "Yes to all", saves packed and packs never copied in, and the
// coordinator's note that packs and saves travel zipped). A downloaded campaign file and a big message through the
// relay room are gzipped; text packs zip about ten to one. The browser's own CompressionStream does the work (Node 18
// and every browser SSE4 runs in have it), so nothing is added to the bundle. Gzip, not zip: one stream, no archive.
// A gzipped file starts 1f 8b; a V3 .sse.zip starts PK, so the Open door tells them apart by their first bytes.

/** True when the bytes are a gzip stream (its two magic bytes). */
export const isGzip = (b: Uint8Array): boolean => b.length > 2 && b[0] === 0x1f && b[1] === 0x8b;

async function through(b: Uint8Array, s: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([b as Uint8Array<ArrayBuffer>]).stream().pipeThrough(s));
  return new Uint8Array(await out.arrayBuffer());
}

export const gzip = (b: Uint8Array): Promise<Uint8Array> => through(b, new CompressionStream("gzip"));

/** The bytes inside a gzip stream; throws when it is damaged or cut short. */
export const gunzip = (b: Uint8Array): Promise<Uint8Array> => through(b, new DecompressionStream("gzip"));

/** Text gzipped, and back. */
export const gzipText = (text: string): Promise<Uint8Array> => gzip(new TextEncoder().encode(text));
export const gunzipText = async (b: Uint8Array): Promise<string> => new TextDecoder().decode(await gunzip(b));

/** A file's bytes as text, unzipped first when they are gzipped. */
export async function fileText(b: Uint8Array): Promise<{ text: string; bytes: Uint8Array; zipped: boolean }> {
  if (!isGzip(b)) return { text: new TextDecoder().decode(b), bytes: b, zipped: false };
  const bytes = await gunzip(b);
  return { text: new TextDecoder().decode(bytes), bytes, zipped: true };
}
