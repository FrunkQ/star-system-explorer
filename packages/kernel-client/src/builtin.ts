// BP1: the browser kernel compiles in no pack text. Its built-in files (base packs, motion tables, shipped
// fixtures) sit beside the kernel glue in builtin/, under content-hashed names listed in builtin/index.json
// (scripts/build-builtin.mjs). They are handed to the kernel before anything else runs.

/** The kernel glue's two built-in functions (crates/sse-wasm). */
export interface BuiltinGlue {
  builtin_missing(): string;
  provide_builtin(path: string, text: string): string;
}

interface BuiltinIndex {
  files: Record<string, { url: string; sha256: string; bytes: number }>;
}

async function readText(url: URL, fresh: boolean): Promise<string> {
  if (url.protocol === "file:") {
    const fs = await import("node:fs/promises");
    return fs.readFile(url, "utf8");
  }
  // The index is checked with the host each time (no-cache); hashed files never change, so any cached copy is right.
  const r = await fetch(url, fresh ? { cache: "no-cache" } : {});
  if (!r.ok) throw new Error(`${url.pathname}: ${r.status}`);
  return r.text();
}

/**
 * Start reading every built-in file listed beside the glue at `jsUrl`. Call it as early as possible: the files
 * download while the kernel compiles.
 */
export function readBuiltin(jsUrl: string): Promise<Map<string, string>> {
  const indexUrl = new URL("builtin/index.json", jsUrl);
  return readText(indexUrl, true).then(async (text) => {
    const index = JSON.parse(text) as BuiltinIndex;
    const entries = await Promise.all(
      Object.entries(index.files).map(async ([path, f]) => [path, await readText(new URL(f.url, indexUrl), false)] as const),
    );
    return new Map(entries);
  });
}

/** Hand the kernel every built-in file it lacks; throws, in words, if any is still missing. */
export function provideBuiltin(glue: BuiltinGlue, files: Map<string, string>): void {
  const missing = JSON.parse(glue.builtin_missing()) as string[];
  for (const path of missing) {
    const text = files.get(path);
    if (text === undefined) continue;
    const err = glue.provide_builtin(path, text);
    if (err) throw new Error(err);
  }
  const still = JSON.parse(glue.builtin_missing()) as string[];
  if (still.length) {
    throw new Error(`the kernel's built-in packs did not all load (${still.length} missing, first ${still[0]}); reload the page`);
  }
}
