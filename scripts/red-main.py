#!/usr/bin/env python3
"""Who mends a red main: the jobs that failed in this run and the pull requests merged since main was last green.

    python3 scripts/red-main.py OWNER/REPO RUN_ID SHA      (needs gh, signed in, and the full history)

Each pull request's line carries its thread's link, taken from the top of its description, so the thread can be told.
"""
import json
import re
import subprocess
import sys


def sh(*args):
    return subprocess.run(args, capture_output=True, text=True, check=True).stdout


def api(path):
    return json.loads(sh("gh", "api", path))


def main():
    repo, run, sha = sys.argv[1:4]
    jobs = api(f"repos/{repo}/actions/runs/{run}/jobs?per_page=100")["jobs"]
    print(f"## main is red at {sha[:9]}\n\nFailed:\n")
    for j in jobs:
        if j["conclusion"] == "failure":
            steps = ", ".join(s["name"] for s in j["steps"] if s["conclusion"] == "failure")
            print(f"- {j['name']}: {steps or 'the machine was lost'} ({j['html_url']})")
    green = None
    for r in api(f"repos/{repo}/actions/workflows/ci.yml/runs?branch=main&status=success&per_page=50")["workflow_runs"]:
        behind = subprocess.run(["git", "merge-base", "--is-ancestor", r["head_sha"], sha], capture_output=True)
        if r["event"] != "pull_request" and behind.returncode == 0:
            green = r["head_sha"]
            break
    if not green:
        print("\nNo green run of main among the last 50.")
        return
    log = sh("git", "log", "--first-parent", "--format=%s", f"{green}..{sha}").strip().split("\n")
    print(f"\nMerged since it was last green, at {green[:9]}, newest first:\n")
    for line in filter(None, log):
        n = re.search(r"Merge pull request #(\d+)|\(#(\d+)\)$", line)
        if not n:
            print(f"- {line}")
            continue
        pr = api(f"repos/{repo}/pulls/{n[1] or n[2]}")
        thread = re.search(r"\[project thread\]\((\S+?)\)", pr["body"] or "")
        print(f"- #{pr['number']} {pr['title']} ({thread[1] if thread else 'by ' + pr['user']['login']})")


if __name__ == "__main__":
    main()
