# Track FB: the feedback and bug loop

Owner thread: "Build the report sheet and first pass" (Opus, from 16 December 2026). Design, accepted by Alex on
16 December 2026 with all ten recommendations, plus a weekly digest to Discord and away mode:
`handover/design/SSE4-feedback-loop-design.md`. How a first-pass run works: `handover/feedback/first-pass.md`.

| Package | State |
| --- | --- |
| FB1 Report and forms | Built on branch `claude/project-thread-bd93rf`: issue forms (`.github/ISSUE_TEMPLATE/`), the Report sheet as Help's second page (`packages/shell/src/report/`), "Report this" beside error messages (the `report` screen command), Help reordered with its ways out (Ask Tars, Report, Questions and ideas, Discord last). The shared labels and the bins (milestones Now, 4.1, 4.2, Later) were written to all three repositories by `scripts/feedback/setup-repos.mjs` from `scripts/feedback/labels.json` on 16 Dec 2026 (Alex's go-ahead, "everything but Tars's replies"). Discussions must be ticked on by Alex in Settings: the cloud proxy refuses repository settings writes. SSE3 forms and links merged to beta as v3.2.3 (SSE3 PR 4; live on GitHub with the next production push); Explorers 0.80.2 (PR 30). |
| FB2 First pass | Rules written (`handover/feedback/first-pass.md`), inbox and limits (`scripts/feedback/inbox.mjs`, `inbox-lib.mjs`, tested in `tests/ui/feedback-inbox.test.ts`), trusted reporters (`handover/feedback/trusted.json`). The scheduled task waits for the Tars GitHub App (Alex, 16 Dec: no public replies from his account; he makes the app, `TARS_APP_ID` and `TARS_APP_PRIVATE_KEY` in the environment). |
| FB3 My reports | Built (next PR after 1208; Alex 16 Dec "Yep, that makes sense"): each report carries a random code (`Report code: r-xxxxxxx`) kept on the device when its form opens; the app finds the issue by the code with GitHub's no-key search (five codes a query), then follows it by number, at most every three hours, and puts a dot on Help when one moved, with the first lines of Tars's latest comment as the reason (`packages/shell/src/report/my-reports.ts`, tested in `tests/ui/my-reports.test.ts`). Known problems (open `confirmed` issues) show on the Report page. Help has a "Suggest an idea" page of its own beside "Report a problem" (Alex, 16 Dec), and the duplicate Report link left the top row. Orac's new-block issue (`atomIssueTarget`) now fills the Suggest an idea sheet instead of a bare issue link (blank issues are off; Alex 16 Dec: "Orac will just use this exact same interface"). "Ask Tars" sits beside every "Report this" and puts the error to Tars (`agents` command, `tars` argument; with no key he answers at once from the shelf's new `errors` passage); an error no message showed gets a small notice with both (Alex 16 Dec: Tars kicks in whenever errors are shown). Next design: Tars doing the safe recovery himself and his diagnosis riding in the report. |
| FB4 No GitHub account | Owner thread "Report problems without leaving SSE" (18 Dec 2026; Alex: "If the users never feel they leave SSE - that is even better - use the mechanisms we have"). Built: a device connected to Explorers (the Publish pairing, `pairDevice` in `packages/ui-contract/src/push.ts`, now one loop for both sheets) sends from the Report sheet with "Send the report" (`packages/shell/src/report/through-explorers.ts`); My reports reads those reports, Tars's replies and the person's answers from Explorers with the same key and lets them answer (tests `tests/ui/through-explorers.test.ts`). The GitHub form stays as "or open it on GitHub". Explorers 0.82.0 (D-116, migration 0054 for Alex to run) keeps the reports and has a Your reports page. Tars files and syncs with `scripts/feedback/explorers.mjs sync` (first-pass.md section 9; tests `tests/ui/feedback-explorers.test.ts`). Not yet: private saves (a file still goes on GitHub, public) and state-change emails. |

Waiting on Alex: the public board on his account (its address goes in `BOARD_URL`, `packages/shell/src/report/report.ts`),
the Tars GitHub App (comments then post under Tars's own name), the Discord invite link (`alpha.ts`) and the Discord
webhook (environment variable `DISCORD_DIGEST_WEBHOOK` for the scheduled task).

Future ideas (Alex, 16 Dec 2026), not started: a one-press "Copy a picture of the view" for pasting into GitHub's form;
a true screenshot upload from the app, which needs FB4's private store.

Things a later builder needs to know:
- The sheet sends nothing itself. It opens GitHub's issue form with each field filled from the query string by field
  `id` (`what`, `expected`, `context`); the form files and `REPORT_KINDS` must keep those ids (a test reads both).
- The link is kept under 7,500 characters, shortening the attached details first, then the person's words.
- The away notice is the title of the one open SSE4 issue labelled `away`, read from GitHub's public API when the
  sheet opens. Pinning is GraphQL only, so nothing relies on a pin.
- GitHub Discussions cannot be posted to over REST, so the weekly digest's public home is a comment on the open
  issue "This week in StarSystemX".
