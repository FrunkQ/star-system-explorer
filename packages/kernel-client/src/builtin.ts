// BP1: the browser kernel compiles in no pack text. Its built-in files (base packs, motion tables, shipped
// fixtures) sit beside the kernel glue in builtin/, under content-hashed names listed in builtin/index.json
// (scripts/build-builtin.mjs). They are handed to the kernel before anything else runs.

/** The kernel glue's two built-in functions (crates/sse-wasm). */
export interface BuiltinGlue {
  builtin_missing(): string;
  provide_builtin(path: string, text: string): string;
}

/** L7: the glue's on-demand pair (measured heights, fetched only when a request needs them). */
export interface OnDemandGlue {
  on_demand_wanted(): string;
  provide_on_demand(path: string, bytes: Uint8Array): string;
}

/** A site's kernel, named by its hash (scripts/hash-kernel.mjs); paths are from the kernel folder. */
export interface KernelFiles {
  glue: string;
  wasm: string;
  sha256: string;
  bytes: number;
}

export interface BuiltinIndex {
  /** Left out where the kernel is not hashed (tests, the local check page): then it is the pair at `jsUrl`. */
  kernel?: KernelFiles;
  /** A start-up file names its bundle (KS1: a JSON object of path to text); an on-demand file its own url. */
  files: Record<string, { bundle?: string; url?: string; sha256: string; bytes: number; on_demand?: boolean }>;
}

/** The built-in files read at start, and where to find the on-demand ones. */
export interface Builtin {
  texts: Map<string, string>;
  /** On-demand path to its URL. */
  onDemand: Map<string, URL>;
}

/** The index beside the glue at `jsUrl`: which kernel this site runs, and where its built-in files are. */
export function readIndex(jsUrl: string): Promise<BuiltinIndex> {
  return readText(new URL("builtin/index.json", jsUrl), true).then((text) => JSON.parse(text) as BuiltinIndex);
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
export function readBuiltin(jsUrl: string, listed: Promise<BuiltinIndex> = readIndex(jsUrl)): Promise<Builtin> {
  const indexUrl = new URL("builtin/index.json", jsUrl);
  return listed.then(async (index) => {
    const all = Object.entries(index.files);
    // KS1: start-up files come in a few bundles; each is fetched once, however many files it holds.
    const bundles = [...new Set(all.filter(([, f]) => !f.on_demand).map(([, f]) => f.bundle ?? ""))];
    const read = new Map(
      await Promise.all(
        bundles.map(async (b) => {
          if (!b) throw new Error("builtin/index.json lists a start-up file with no bundle; rebuild the site");
          return [b, JSON.parse(await readText(new URL(b, indexUrl), false)) as Record<string, string>] as const;
        }),
      ),
    );
    const entries = all
      .filter(([, f]) => !f.on_demand)
      .map(([path, f]) => {
        const text = read.get(f.bundle!)?.[path];
        if (text === undefined) throw new Error(`${path} is missing from its bundle ${f.bundle}; rebuild the site`);
        return [path, text] as const;
      });
    const onDemand = new Map(all.filter(([, f]) => f.on_demand).map(([path, f]) => [path, new URL(f.url!, indexUrl)] as const));
    return { texts: new Map(entries), onDemand };
  });
}

async function readBytes(url: URL): Promise<Uint8Array> {
  if (url.protocol === "file:") {
    const fs = await import("node:fs/promises");
    return new Uint8Array(await fs.readFile(url));
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url.pathname}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

/**
 * L7: hand the kernel every on-demand file its last request asked for. Returns how many were handed over (0: the
 * request needed none, so its answer stands). Throws, in words, for a file the index does not list.
 */
export async function provideWanted(glue: OnDemandGlue, onDemand: Map<string, URL>): Promise<number> {
  const wanted = JSON.parse(glue.on_demand_wanted()) as string[];
  await Promise.all(
    wanted.map(async (path) => {
      const url = onDemand.get(path);
      if (!url) throw new Error(`the kernel asked for ${path}, which this build does not ship`);
      const err = glue.provide_on_demand(path, await readBytes(url));
      if (err) throw new Error(err);
    }),
  );
  return wanted.length;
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
