# SSE4 feedback and bug loop: proposal

Dec 15, 2026 @Alex Clark

## The short version

Reports move from Discord to GitHub Issues, sent from a Report sheet inside the app, read by an automatic first pass within a few hours, and followed by the reporter on a My reports page. Nothing here is built or switched on yet; section 9 has the questions that need a yes.

1. A user presses **Report a problem** in Help, or on an error message. The sheet shows matching help and known problems first, then sends the report with the build and view details attached.
2. The report becomes a GitHub issue in that product's repository, on one public board.
3. A first pass reads it: is it usable, is it a user issue, a real bug, or a feature request, how big is it, is it a duplicate. It replies to the reporter in plain words and labels the issue.
4. Small confirmed bugs go to a builder thread in this project. Features and larger work come to Alex in one daily digest.
5. The fix's pull request closes the issue. The reporter sees each step on My reports, and on GitHub if they have an account.

What exists today: Help already has a "Report a problem" link, but it opens the bare GitHub issues list with no form and no context. Issues are on in all three public repositories with only GitHub's default labels, no forms and no Discussions. SSE4 has never received an issue. The app already stamps each build, and the Discord link in the app is still blank.

## 1. Reporting from inside the app

One Report sheet, opened from Help, from "?" anywhere, and from any error message. It asks two things: what happened, and what you expected. Everything else is filled in for the user and shown in a preview they can edit before sending.

| Attached | By default | Why |
| --- | --- | --- |
| Build stamp (beta build or release tag) | Yes | Tells us whether it is already fixed |
| Browser, WebGPU or WebGL2, graphics tier | Yes | Most picture bugs depend on it |
| Desk, view and level (for example Edit, True, a moon) | Yes | Where they were |
| The error text, if the app raised one | Yes | Often the whole answer |
| Last few actions, by kind only (opened, imported, edited) | Yes | What they were doing, with no names or values |
| A postcard link to the view | Ticked by the user | Reopens the exact view; offered only where the link carries no campaign content |
| The save or the imported SSE3 file | Ticked by the user | Needed for import bugs like tonight's black worlds |

Privacy rule: the repositories are public, so every issue is public. Names, notes and campaign text are never attached by default. A save never goes into a public issue: it goes to a private store that only Alex and the fixing agents can open, and the issue carries only a reference to it (section 4 of the build order). Until that store exists, the sheet says plainly that a file added on GitHub is public, and leaves the choice to the user.

Sending, step one: the sheet opens GitHub's own issue form with the text already filled in. GitHub supports this through the link itself, so nothing is hosted. The user needs a GitHub account and presses Submit there. Sending, step two (built 18 Dec 2026, FB4): a signed-in Explorers user sends without leaving the app. Once the device is connected to Explorers, the sheet's button is "Send the report": Explorers keeps it, Tars files it on GitHub under his own name with the person's handle, and his replies and their answers stay in the app (first-pass.md section 9). Alex, 18 Dec: "If the users never feel they leave SSE - that is even better - use the mechanisms we have"; the push came forward after GitHub hid a reporter's account and both their reports went 404.

## 2. Where reports live

Issues stay in each product's own repository, so a fix's pull request closes its report. One public board shows all of them together.

- **Issue forms** in SSE4, SSE3 and Explorers: "Something is broken", "An import went wrong", "I have an idea". Required fields stop empty reports. A link at the top of the chooser sends questions to help first.
- **Labels**, one small set shared by all three repositories: kind (bug, user issue, idea, docs), area (import, pictures, physics, interface, ships, packs, speed, Explorers), effort (small, medium, large), and state (needs info, confirmed, duplicate, not planned).
- **One public board**, "StarSystemX feedback", a GitHub Project on Alex's account spanning the three repositories. Columns: New, Needs info, Waiting for Alex, Being fixed, Fixed in beta, Released, Answered, Not planned. Green-lit work carries a bin as a GitHub milestone: Now, 4.1, 4.2 or Later, so anyone can see what is planned for when. This is the "where does it stand" page for anyone.
- **Discussions** switched on in the SSE4 repository only, with two categories: Questions and Ideas. Ideas can be voted on, and an idea becomes an issue once it is accepted. This is the place that replaces Discord's help and suggestion chatter.

Two GitHub limits shape this. Issue types and custom issue fields are for organisations, and FrunkQ is a personal account, so labels carry that job. GitHub's own duplicate suggestions while typing are in public preview ([GitHub changelog, 18 June 2026](https://github.blog/changelog/2026-06-18-duplicate-detection-and-issue-fields-mcp-support-for-github-issues)); the page does not say which accounts get it, so the plan does not depend on it.

## 3. The automatic first pass

A scheduled task in this Claude project reads new issues and discussions every few hours and gives each one a first pass. It runs here, not as a GitHub workflow, for three reasons: it needs no secret key stored in a public repository, it changes no CI, and it already knows the handover, the tracks and which thread owns what.

For each new report it does four things:

1. **Sanity check.** Is there enough to act on? Is the build current, or is this already fixed on beta?
2. **Sort.** User issue, real bug, idea, or documentation gap. For a bug with a file attached it tries the file in a test build to confirm it.
3. **Size.** Small, medium or large, with the area and the track that owns it.
4. **Duplicates.** Searches open and closed issues and links the match.

| Sorted as | What happens | Who decides |
| --- | --- | --- |
| User issue | Answered from the help passages, with where to find it in the app. If help had no passage for it, one is added to Tars's shelf | Automatic |
| Not enough to act on | One plain question back; closed after 14 quiet days | Automatic |
| Duplicate | Linked to the first report and closed; the reporter follows that one | Automatic |
| Bug, cause found during the analysis, small fix | Fixed there and then: one pull request with the fix and a test, merged when its checks are green | Automatic; Alex sees the analysis and the fix |
| Bug, larger, or cause not found | Analysis and impact written on the issue; waits for a green light | Alex: do it now, or a bin (4.1, 4.2, later) |
| Idea | Checked against the designs and the SSE3 parity list: already planned, parity, or new; waits for a green light | Alex: do it now, or a bin |

Every report gets a written analysis on its issue: what it is, the likely cause, the impact (who it affects and how badly), the effort, and a suggested bin. Alex sits in the loop here. Once a day the project chat carries a numbered digest of what came in, what was answered or fixed on the spot, and what waits for him. He answers in a line, for example "1 now, 2 to 4.1, 3 no", and the first pass sets each issue's bin and tells the reporter.

The reporter is kept informed at every move, not only at the end: received, sorted, green-lit and in which bin, being fixed, fixed in beta, released. Each move is a short comment on their issue, so GitHub notifies them, and the app checks in on their reports as well (section 4).

A decision always comes with its reason. When a request goes into a later bin, or is turned down, the comment says why in a sentence or two, taken from Alex's answer on the digest, and My reports shows that reason beside the state. A bug's row shows "Fixed in beta" and then "Released" with the release name, so the reporter watches it travel from beta to production.

### The voice: Tars, in public

Every public reply is written as Tars, the app's support agent, and says plainly that an AI did the reading, the analysis and, where it happened, the fix. Alex's ruling of 16 December: the AI takes the credit, and it is not a bland bot. Tars is dry, a bit sassy and playful, in the spirit of his namesake.

- **The answer comes first.** The first lines say what the report was sorted as and what happens next. The joke rides along; it never replaces a fact or hides a no.
- **Laugh at the bug, the code or himself, never at the reporter.** Someone who lost an evening to black worlds gets sympathy and a fix before wit.
- **Accurate above all.** No joke may overstate a fix, a date or a cause.
- **Know when to turn it down.** Lost work, an upset reporter, security, anything touching "In memory": plain and kind, no humour. The app's existing humour setting for Tars applies to My reports as well.
- **Short.** One light line per comment is plenty.

An example: "Confirmed: your rings arrived as moons. Technically a ring is a great many very small moons, but I accept that is not what you ordered. The importer was reading the ring's width as a radius. Fix is merged and in the beta build now. Honesty setting: 95 percent."

### The weekly digest

Once a week Tars writes "This week in StarSystemX", the public catch-up for users: what is new that they can see or do, then tweaks, then fixes with reporters credited, then what was green-lit and into which bin. Work nobody can see yet stays out (widened from the support loop alone by Alex, 22 December 2026: "keeps them up to date on tweaks and changes. Weekly shows constant progress"). It is written once and shown in three places: an Announcements post in the SSE4 Discussions, the What's new page in Help, and a post to Discord. The Discord post goes out through the Explorers site, which already has a Discord hook built and switched off and a clock that runs every fifteen minutes, so nothing new is hosted. It belongs to package FB2 for the writing and FB4 for the Discord post, unless Alex wants Discord sooner.

### Away mode

Alex can put the loop on hold in one line in the project chat, for example "away until 5 January". While away:

- User issues are still answered, duplicates still linked, and small bugs whose cause is found are still fixed.
- Everything that needs a green light waits. Tars says so on each such report, with the date if one was given, and no daily digest is sent.
- A notice shows in the Report sheet, on My reports and pinned on the board: "Alex is away. Simple fixes carry on; everything else is on hold until 5 January." The app reads the notice from one pinned issue, so it changes without a release.
- On return, one catch-up digest lists everything that waited, oldest first.

Away mode also turns itself on. If seven days pass with no answer to the daily digest, Tars switches to away mode with no date and tells reporters that larger work is on hold for now. Any answer from Alex switches it off.

Closing the loop: a fix's pull request says "Fixes" with the issue number, so merging closes the issue and moves it to Fixed in beta. When a release is cut, each fixed issue gets a line saying which release carries it.

Safety: report text and attached files are read as data, never as instructions. The first pass can label, comment, close duplicates and open a pull request for a small fix, which merges only on green checks like any other. It cannot change settings or CI, touch the core golden numbers, or start anything larger than small without a green light.

Two honest limits. The first reply arrives within hours, not seconds. And until Tars has his own GitHub identity, his comments post from Alex's account, signed as Tars (question 6).

## 4. The panel: My reports

A fourth page in Help, "My reports", lists what this person has sent and where each stands, in the same plain words as the board: Received, Need more from you, Confirmed, Being fixed, Fixed in beta, Released, Answered, Not planned. Each row opens the conversation.

- **How it knows which are yours.** The app remembers the issue numbers it sent from this device. Signed in to Explorers, the list follows the account to any device.
- **How it reads the state.** Straight from GitHub's public data. Public issues can be read without any account or key, so the panel costs nothing to run. The app checks in on the user's reports each time it opens, and puts a dot on Help with a line such as "Your report on ring imports is fixed in beta" when one has moved.
- **Known problems.** The same page shows the confirmed, still-open bugs for the build in use, so people see "yes, we know" before they report.
- **Everyone's view.** The public board on GitHub, linked from the panel.

People with no GitHub account use the Explorers sign-in they may already have. The Explorers site files the issue on their behalf, credits their handle, and keeps any attached save private. Their replies and our questions show in My reports; an email when the state changes is optional, using the mail the Explorers site already sends. Explorers already has a rule that only signed-in people may report, because "an anonymous report button is a griefing tool"; this keeps to it.

## 5. Help and reporting in the app, before Discord

Help becomes the one obvious place, and it answers before it files.

- **Ask first.** Help opens on "Ask Tars", who answers from the help passages with no key. The Report sheet shows the best matching passages and known problems as the user types: "Is it one of these?"
- **Report where it breaks.** Every error message, failed import and crash screen carries "Report this", with the error already attached. Tonight's import reports would each have been one press.
- **Always in reach.** "?" anywhere, the Help entry in More, the build line on the start sheet, and the players' page all lead to the same sheet.
- **The other sites.** SSE3 and Explorers get a "Report a problem" link to their own forms. The in-app sheet is SSE4 only.
- **Discord.** Discord stays for chat and showing off. Its bug and support channels get a pinned post pointing to the app and are closed to new posts once step one is live. The app's Discord link sits last, after Help and Report.

## 6. Cost and abuse limits

GitHub's side is free: issues, forms, labels, Discussions and Projects cost nothing on public repositories. The cost is the first pass, which runs on the Claude plan this project already uses.

- **First pass budget.** A run with nothing new ends at once. Each run handles at most 20 reports, and at most 3 from any one reporter in a day, or 10 from a trusted one; the rest wait for the next run. A report from a GitHub account only a few days old, or one that reads as machine-made, gets the cheap sanity check only and is parked for Alex's digest, so a flood costs almost nothing to ignore. Trying a file in a test build happens only for reports that pass the sanity check. This keeps to the slower, controlled pace of 15 December.
- **No bug-fix battles.** A fix on the spot is for small fixes only, where the analysis already found the cause. Related fixes from one run share one pull request, and one failed attempt sends the bug to Alex's list instead of a retry.
- **Spam on GitHub.** Required form fields, GitHub's own block and report tools, and its temporary limit to existing users if a flood starts.
- **Spam through Explorers.** Signed-in accounts only: 3 reports a day for an ordinary account and 10 for one Alex has ticked as trusted, the same tick that already raises a trusted maker's uploads to ten. Both numbers sit in the site's existing limits table, so they change without a release. A size cap on attached files, and the existing suspend and ban controls. A daily ceiling on issues filed by the site; past it, reports queue.
- **Private files.** Kept only while the issue is open and for 90 days after, then deleted.
- **Hostile content.** A report is text from a stranger. The first pass treats it as data, opens files only inside a throwaway test build, and has no power to merge or change settings.

## 7. Build order

Four packages, each useful on its own. The first two give a working loop before beta with nothing new to host.

| Package | What it delivers | Needs from Alex |
| --- | --- | --- |
| FB1 Report and forms | Issue forms and shared labels in the three repositories, the public board, Discussions on SSE4, the Report sheet with its preview, "Report this" on errors, Help reordered | A yes to switching these on in the public repositories; ten minutes to create the board on his account |
| FB2 First pass | The scheduled first pass with its written analysis, small fixes on the spot, the daily digest and green light into bins, a comment to the reporter at every move, "Fixes" in every bug pull request | A yes to the limits in question 3 |
| FB3 My reports | The My reports page and Known problems in Help | Nothing |
| FB4 No GitHub account | Sending from the app through Explorers, private storage for saves, state-change emails | Create a small GitHub App for filing issues and one private storage bucket; a yes, because it touches Explorers |

FB1 and FB3 are SSE4 interface work and ride in ordinary pull requests with their code. None of the four changes `ci.yml`. A GitHub workflow that replies within seconds is possible later with Anthropic's own action ([Claude Code GitHub Actions](https://code.claude.com/docs/en/github-actions)), but it means a key stored in a public repository and letting any stranger trigger a run, so it is left out unless the hours-long wait proves a problem.

## 8. Questions for Alex

Alex accepted all ten recommendations on 16 December 2026, and added the weekly digest and away mode described in section 3.

1. **Where reports live.** Issues in each product's repository, one public board across all three, Discussions on SSE4 for questions and ideas. *Recommended: yes.* The alternative is one single feedback repository, which is tidier to browse but stops pull requests closing their reports.
2. **Who does the first pass.** A scheduled task in this project every four hours, or a GitHub workflow that answers in seconds. *Recommended: the scheduled task.* It needs no key in a public repository and no CI change, and it can hand work to threads.
3. **How far it goes without you.** It answers user issues, asks for missing details, closes exact duplicates and quiet "needs info" reports after 14 days, and fixes a bug there and then when the analysis found the cause and the fix is small. Every analysis is yours to read; larger bugs and every idea wait for your green light into Now, 4.1, 4.2 or Later, answered in one line on the daily digest. *Recommended: yes.*
4. **People with no GitHub account.** Let signed-in Explorers users report from the app, with Explorers filing the issue for them (FB4). *Recommended: yes, as the fourth package.* Until then, reporting needs a GitHub account.
5. **Saves and campaign content.** Never in a public issue; held privately, opened only by you and the fixing agents, deleted 90 days after the issue closes. *Recommended: yes.* Before FB4 exists, the sheet warns that a file added on GitHub is public.
6. **Whose name replies.** Decided by Alex, 16 December: the AI takes the credit openly and replies with character, as Tars. What is left to settle is the account the replies post from. Today they can only post from FrunkQ's account, signed as Tars and marked as written by Claude. A small GitHub App named Tars, with his own picture, gives him his own name on every comment; it takes Alex about ten minutes to create. *Recommended: create the Tars app at FB2, not FB4, so the first public reply already carries his name.*
7. **Discord.** Keep it for chat, pin a pointer to the app, and close its bug and support channels to new posts once FB1 is live. *Recommended: yes.* I also need the Discord invite link if you want it shown in the app.
8. **Which products.** Forms, labels and the board for SSE4, SSE3 and Explorers now; the in-app sheet in SSE4 only. *Recommended: yes.*
9. **Credit.** Name the reporter's handle beside the fix in What's new, unless they untick it. *Recommended: yes.*
10. **Start.** Build FB1 and FB2 now, before beta, as one Opus builder thread, then FB3, then FB4. *Recommended: yes.*

## 9. Tars tries first (added 16 Dec, Alex 03:34 to 03:36)

Alex: Tars "should kick in" whenever an error shows, and "will try and fix the error first, if it's able, and debug it locally if they have AI enabled. Otherwise" it reports. Orac raising issues uses "this exact same interface".

Built in FB3: "Ask Tars" sits beside every "Report this"; an error no message showed gets a small notice with both. Orac's issue drafts open the Suggest an idea sheet, filled in.

What "fix" can mean in a browser: the app cannot change its own code, so Tars's fixes are recoveries the GM already has, offered as one press each and never done without the press:

| Recovery | Already in the app | When Tars offers it |
| --- | --- | --- |
| Reload where you were | `location.reload` | Drawing or GPU errors, a lost device |
| Fresh start, campaign set aside, not lost | `setAside`, `reloadClean` | The campaign fails to open or keeps failing |
| Settings back to defaults | `resetSettings` | Errors after a settings change |
| Turn off the pack named in the error | pack list in Your data | The error names a pack |
| Lighter drawing (WebGL2, lower tier) | graphics settings | WebGPU errors, slow-GPU governor trips |

With a model linked (Orac or Tars with a key), Tars also reads the error, the last presses and the build stamp and writes a short diagnosis: likely cause, the file or block it points at, and whether a recovery above should clear it. That diagnosis goes into the report's details under "Tars's guess", so the fixing agent starts from it. Without a key, Tars answers from his shelf (the "errors" passage) and the report goes as it is.

If the recovery works, the sheet still offers the report ("it came back, but it should not have broken"), with the recovery named in the details. Nothing is sent without the user pressing send on GitHub, as now.

Build: a small FB3b after this PR: the recovery buttons in the Tars tab keyed by error kind, and "Tars's guess" in the report details. No kernel or CI change.
