// Background workers built with the page, so what both use is one file (UR4c). Vite's own way builds each worker apart,
// with its own copy of everything it imports: six workers held 4.3 MB, mostly code the page already had. Here a worker is
// one more way in to the same build, and shares its files. Only the built site: `vite dev` keeps Vite's own way.
import { dirname, resolve } from "node:path";
import type { Plugin } from "vite";

const WORKER = /new URL\((["'])(\.\/[\w-]+-worker\.ts)\1, import\.meta\.url\)/g;

export function sharedWorkers(): Plugin {
  return {
    name: "sse-shared-workers",
    enforce: "pre",
    apply: "build",
    transform(code, id) {
      const from = id.split("?")[0]!;
      if (!code.includes("new Worker(") || from.includes("node_modules")) return null;
      let found = false;
      const out = code.replace(WORKER, (_all, _quote, path: string) => {
        found = true;
        const ref = this.emitFile({ type: "chunk", id: resolve(dirname(from), path), name: path.slice(2, -3) });
        return `import.meta.ROLLUP_FILE_URL_${ref}`;
      });
      return found ? { code: out, map: null } : null;
    },
  };
}
