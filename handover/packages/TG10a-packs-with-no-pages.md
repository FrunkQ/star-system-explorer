# TG10a An added pack that wrote no pages is not a blank

Thread "Let users add and manage tags", 30 Dec 2026. A user on the Discord added the label packs, went to look at them and saw nothing. Alex, 30 Dec 21:59 UTC: "he has a good point on tags and how the user is meant to add an manage them".

## What was wrong
- "About this pack" passed over every pack without pages. The four label packs (`sse.world-hooks`, `sse.base-hooks`, `sse.intrigue`, `sse.base-resources`) have none, so with only those added it said "No pack has pages yet".
- `#damaged` did not find `status.damaged`: the picker split tags on `:` and `/`, and never on a dot.

## What changed
- `plainPage` (`packages/ui-contract/src/pack-pages.ts`): the app's own page for an added pack that wrote none: its summary, then its labels, each with its group and what it says. A tag in no group is left out: it names a kind of thing for the pack's own rules.
- `matchesQuery` (`packages/ui-contract/src/picker.ts`) matches after a dot too.

## Not here
Nothing: TG10 (`TG10-tags-on-screen.md`) put labels on the card, in Find and on the map, and the plain page now says where to see them.

## Checks
- `pack-pages.test.ts` and `picker.test.ts`; `tests/ui/pack-pages.e2e.mjs` adds World hooks and reads its page (seen to fail on the old screen).
