// Which build this is (beta and production split, 7 Dec 2026). Main deploys to the beta site and a v4.x.y release
// tag to the production site, each with its own browser storage and its own player rooms. Hostnames move once, at
// the cutover (V3 to legacy.starsystemx.com; SSE4 to starsystemx.com and beta.starsystemx.com; v4.starsystemx.com
// forwards), so nothing here names a hostname: links point at the site the page is on. The channel rule is
// scripts/build-stamp.mjs, baked in at build time as __SSE_BUILD__.
import { POSTCARD_SITE } from "../../ui-contract/src/index.ts";

export type Channel = "release" | "beta" | "preview" | "local";
export type BuildStamp = { channel: Channel; commit: string; tag: string | null };

declare const __SSE_BUILD__: BuildStamp;
export const BUILD: BuildStamp = typeof __SSE_BUILD__ === "object" && __SSE_BUILD__ ? __SSE_BUILD__ : { channel: "local", commit: "", tag: null };

/** The site a link made here should open: this one, so newer physics opens where it exists and a link survives the
 * cutover (the old host forwards with path and fragment). Off the web (a file, a test page) the production site. */
export function ownSite(origin: string | null = typeof location === "undefined" ? null : location.origin): string {
  return origin && /^https?:\/\//.test(origin) ? `${origin}/` : POSTCARD_SITE;
}

/** The short line that says what this build is, or null on a local build. */
export function buildLine(b: BuildStamp = BUILD): string | null {
  const c = b.commit.slice(0, 7);
  if (b.channel === "release") return b.tag ? `Release ${b.tag}` : `Release build ${c}`;
  if (b.channel === "beta") return `Beta build ${c}`;
  if (b.channel === "preview") return `Preview build ${c}`;
  return null;
}
