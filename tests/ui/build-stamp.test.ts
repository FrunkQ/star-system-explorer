// Beta and production split (7 Dec 2026): which channel a build is, its release tag, and where its links point.
import { test } from "node:test";
import assert from "node:assert/strict";
import { channelOf, tagFromRemote } from "../../scripts/build-stamp.mjs";
import { BETA_SITE, RELEASE_SITE, buildLine, ownSite } from "../../packages/shell/src/site.ts";

test("only the release branch builds production; main builds beta; Cloudflare's other branches are previews", () => {
  assert.equal(channelOf("release", true), "release");
  assert.equal(channelOf("main", true), "beta");
  assert.equal(channelOf("claude/x", true), "preview");
  assert.equal(channelOf("release", false), "local");
});

test("the release tag is read off the remote, an annotated tag by its ^{} line, never a non-release tag", () => {
  const c = "a".repeat(40);
  const lines = [`${"b".repeat(40)}\trefs/tags/v4.0.0-alpha.1`, `${c}\trefs/tags/v4.0.0-alpha.2^{}`, `${"d".repeat(40)}\trefs/tags/v4.0.0-alpha.2`].join("\n");
  assert.equal(tagFromRemote(lines, c), "v4.0.0-alpha.2");
  assert.equal(tagFromRemote(`${c}\trefs/tags/nightly`, c), null);
  assert.equal(tagFromRemote("", c), null);
});

test("links open on the site that made them: beta and previews on beta, release and local on production", () => {
  assert.equal(RELEASE_SITE, "https://v4.starsystemx.com/");
  assert.equal(ownSite({ channel: "beta", commit: "", tag: null }), BETA_SITE);
  assert.equal(ownSite({ channel: "preview", commit: "", tag: null }), BETA_SITE);
  assert.equal(ownSite({ channel: "release", commit: "", tag: "v4.0.0" }), RELEASE_SITE);
  assert.equal(ownSite({ channel: "local", commit: "", tag: null }), RELEASE_SITE);
});

test("the build line names a release by its tag and a beta by its commit; a local build shows none", () => {
  assert.equal(buildLine({ channel: "release", commit: "0123456789", tag: "v4.0.0-alpha.1" }), "Release v4.0.0-alpha.1");
  assert.equal(buildLine({ channel: "beta", commit: "0123456789", tag: null }), "Beta build 0123456, ahead of the stable site");
  assert.equal(buildLine({ channel: "local", commit: "0123456789", tag: null }), null);
});
