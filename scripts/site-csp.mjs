// The site's content security policy, in one place: build-site.sh writes it into dist/_headers for Cloudflare, and
// scripts/serve.mjs sends it with every page, so every browser test runs under the same policy as the live site.
//
// Why each part (security review 7 Dec 2026, item 3.9):
// - script-src: only this site's own module files; wasm needs 'wasm-unsafe-eval'. No inline script, no eval.
// - worker-src: the kernel and stirred-cloud workers are this site's own files.
// - style-src: Svelte sets inline style attributes and two views add a <style> element, so 'unsafe-inline' stays.
// - connect-src: wide on purpose. People bring their own AI provider (any https address, or LM Studio and Ollama on
//   this computer), packs come from the Explorers store, and the relay is a WebSocket on this site.
// - img-src, frame-src: a GM's picture or web page box may show any https address, or http on this computer.
// - object-src 'none', base-uri 'self', form-action 'self': nothing a pack or page could use to step outside.
// frame-ancestors is not set: a player screen may sit inside a tabletop the GM lists on its seat (embed.ts).
const LOCAL = "http://localhost:* http://127.0.0.1:*";

export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https: ${LOCAL}`,
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' data: blob: https: wss: ${LOCAL} ws://localhost:* ws://127.0.0.1:*`,
  `frame-src 'self' https: ${LOCAL}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

// Run directly: print the _headers block for every page (build-site.sh appends it).
if (import.meta.url === `file://${process.argv[1]}`) {
  process.stdout.write(`/*\n  Content-Security-Policy: ${CSP}\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n`);
}
