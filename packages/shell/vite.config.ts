import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { lookFingerprint } from "../../scripts/class-pictures-look.mjs";
import { buildStamp } from "../../scripts/build-stamp.mjs";
import { sharedWorkers } from "./shared-workers.ts";

// The app version players must match (V4): package version and commit.
function appVersion(): string {
  const v = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version as string;
  let commit = process.env.WORKERS_CI_COMMIT_SHA ?? process.env.GITHUB_SHA ?? "";
  if (!commit) {
    try {
      commit = execSync("git rev-parse HEAD", { cwd: import.meta.dirname }).toString().trim();
    } catch {
      commit = "local";
    }
  }
  return `${v}+${commit.slice(0, 10)}`;
}

export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  plugins: [sharedWorkers(), svelte()],
  // __SSE_BUILD__: this build's channel, commit and release tag (scripts/build-stamp.mjs; read through src/site.ts).
  // __SSE_LOOK__: the look the class gallery's pre-drawn globes must have been drawn with to be shown (V14i part 2).
  define: { __SSE_APP__: JSON.stringify(appVersion()), __SSE_BUILD__: JSON.stringify(buildStamp(`${import.meta.dirname}/../..`)), __SSE_LOOK__: JSON.stringify(lookFingerprint(`${import.meta.dirname}/../..`)) },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    // three.js (about 800 kB) is one lazily loaded chunk, fetched only when a 3D view starts its GPU path.
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: { main: `${import.meta.dirname}/index.html`, players: `${import.meta.dirname}/players.html`, acknowledgements: `${import.meta.dirname}/acknowledgements.html`, "use-it": `${import.meta.dirname}/use-it.html` } },
  },
  server: { fs: { allow: ["../.."] } },
});
