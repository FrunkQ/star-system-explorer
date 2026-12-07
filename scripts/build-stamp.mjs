// What this build is: its channel, commit and release tag (beta and production split, 7 Dec 2026).
// One place for the rule, read by the shell's Vite config (__SSE_BUILD__) and by scripts/build-site.sh,
// which writes it to dist/build.json for anything else (saves and rooms carry it beside the kernel's
// build hash and generator epoch).
//
//   channel  "release" a build of the `release` branch: the production site (starsystemx.com after the cutover)
//            "beta"    a build of `main`: v4.starsystemx.com now, beta.starsystemx.com after the cutover
//            "preview" a Cloudflare preview build of any other branch
//            "local"   anything built outside Cloudflare Workers Builds
//   commit   the full commit hash, or "" when git cannot say
//   tag      the v4.x.y tag on that commit (release builds), or null
//
// Workers Builds sets WORKERS_CI_BRANCH and WORKERS_CI_COMMIT_SHA. A release build's clone may hold no tags,
// so the tag is also looked up on the public remote; that lookup is best effort and never fails the build.
import { execFileSync } from "node:child_process";

const TAG = /^v4\.\d+\.\d+(-[0-9A-Za-z.]+)?$/;

function git(args, cwd) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 20000 }).trim();
  } catch {
    return "";
  }
}

/** The channel a branch name builds, given whether Workers Builds is running. */
export function channelOf(branch, inCloudflare) {
  if (!inCloudflare) return "local";
  if (branch === "release") return "release";
  if (branch === "main") return "beta";
  return "preview";
}

/** The release tag naming `commit`, from `git ls-remote --tags` lines (annotated tags name their commit on a ^{} line). */
export function tagFromRemote(lines, commit) {
  for (const line of lines.split("\n")) {
    const [sha, ref] = line.trim().split(/\s+/);
    if (sha !== commit || !ref) continue;
    const name = ref.replace(/^refs\/tags\//, "").replace(/\^\{\}$/, "");
    if (TAG.test(name)) return name;
  }
  return null;
}

export function buildStamp(cwd = process.cwd(), env = process.env) {
  const inCloudflare = env.WORKERS_CI === "1";
  const channel = channelOf(env.WORKERS_CI_BRANCH ?? "", inCloudflare);
  const commit = env.WORKERS_CI_COMMIT_SHA || git(["rev-parse", "HEAD"], cwd);
  let tag = null;
  if (channel === "release" && commit) {
    tag = git(["tag", "--points-at", commit], cwd).split("\n").find((t) => TAG.test(t)) ?? null;
    if (!tag) tag = tagFromRemote(git(["ls-remote", "--tags", "origin", "refs/tags/v4.*"], cwd), commit);
  }
  return { channel, commit, tag };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.stdout.write(JSON.stringify(buildStamp(), null, 2) + "\n");
}
