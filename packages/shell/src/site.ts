// Which site this build is (beta and production split, 7 Dec 2026). Main deploys to the beta site, a v4.x.y
// release tag to the production site, each with its own browser storage and its own player rooms. The rule
// that names the channel is scripts/build-stamp.mjs, baked in at build time as __SSE_BUILD__.
import { POSTCARD_SITE } from "../../ui-contract/src/index.ts";

export type Channel = "release" | "beta" | "preview" | "local";
export type BuildStamp = { channel: Channel; commit: string; tag: string | null };

declare const __SSE_BUILD__: BuildStamp;
export const BUILD: BuildStamp = typeof __SSE_BUILD__ === "object" && __SSE_BUILD__ ? __SSE_BUILD__ : { channel: "local", commit: "", tag: null };

/** The production site: the stable one, where real saves live. */
export const RELEASE_SITE = POSTCARD_SITE;
/** The beta site: every merge to main, ahead of the next release. */
export const BETA_SITE = "https://beta.v4.starsystemx.com/";

/** The site a link made by this build should open: the one that made it, so newer physics opens where it exists. */
export function ownSite(b: BuildStamp = BUILD): string {
  return b.channel === "beta" || b.channel === "preview" ? BETA_SITE : RELEASE_SITE;
}

/** The short line that says what this build is, or null on a local build. */
export function buildLine(b: BuildStamp = BUILD): string | null {
  const c = b.commit.slice(0, 7);
  if (b.channel === "release") return b.tag ? `Release ${b.tag}` : `Release build ${c}`;
  if (b.channel === "beta") return `Beta build ${c}, ahead of the stable site`;
  if (b.channel === "preview") return `Preview build ${c}`;
  return null;
}
