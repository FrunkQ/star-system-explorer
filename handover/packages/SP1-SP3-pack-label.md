# SP1 and SP3 (app side): kind as a label read from the contents, and one `about` block

Track SP (store packs, `handover/design/SSE4-store-packs-design.md`, accepted by Alex 27 Nov 2026; his ruling on
question 1, 12:05 UTC: "label the pack kind - physics may travel with other stuff... user just has to know what it
will impact - so sneaking physics in is fine - it will ALSO be categorised as physics"). Built 29 Nov 2026 by the
thread "Build store packs in the app", after the systems audit (`status/systems-audit-2026-11-29.md` section 2) found
SP unbuilt in the app and assumed by every content pack plan.

## What was wrong

- **F1:** nothing read a pack's `kind`. The shipped ship list says `base-physics`; the Traveller pack says
  `game-system` while carrying gas mixes that make worlds; the card showed only what the author typed.
- **F3:** titles and credits were written three ways (`provides.other.about` as an object with `label` and `text`, a
  plain sentence, or top-level; `other.credit`, `other.credits`, `other.notice`), so the Packs screen showed only ids.

## What it does

- **One table** `crates/sse-pack/pack-contents.json`: each contents key (a key of `provides` or `provides.other`)
  says what it makes a pack (`physics`, `constructs`, `parts`, `setting`, `game-system`, `looks`), which kind that is,
  and which shelf; a short `neutral` list (about, credits, notice, sources, contents) gives nothing. The words on the
  card for each kind and the shelf names are in the same file.
- **Kernel** (`crates/sse-pack/src/label.rs`): `label_of(pack)` gives every kind (written and worked out), the kinds
  added by the contents, what it carries, the card's lines, the shelves (main first: `about.shelf` when the contents
  support it) and the keys that made it physics. Nothing is refused. The shipped base is not called "also physics".
- **`about` block** (SP3): `PackManifest.about` (top level, objects only, left out when empty) and `suggests` (left
  out when empty). `about_of(pack)` reads the new block and every older spelling, the new block winning field by
  field. An older plain-sentence top-level `about` (base-names) is not read into the manifest, so no hash moves.
- **App** (`packages/ui-contract/src/pack-label.ts`): the same reading from the same table. `packSummary` now carries
  the worked-out kinds, the lines, the added kinds and what made it physics, the shelves, title and summary.
- **Packs screen card:** title (id on hover) instead of the id, the summary, one line per kind ("Changes physics.
  Everything it touches is marked." in the alert colour), and "Its contents also make it physics (it carries
  gas_mixes)" when the author left a kind out.

## Checks

- `crates/sse-pack/pack-kind-cases.json`: nine shared cases (a universe pack with a flow is also physics on both
  shelves; a block edit makes any pack physics; the base is not also physics; an unsupported `about.shelf` is not the
  main shelf; an unknown key adds nothing). Run by `label_tests.rs` and `packages/ui-contract/test/pack-label.test.ts`.
- Every key every shipped pack carries (`packs/`, `store-packs/`) is named in the table, kernel and app both; a new
  kind of content cannot arrive unlabelled.
- Sol today reads its title "Sol today" untyped; Traveller reads its summary, linked credits and Mongoose notice; the
  Traveller pack shows as also physics because of `gas_mixes`; Sol today does not.
- An empty `about` and empty `suggests` hash as a pack without them (absolute: equal hashes).
- No golden file changed.

## Not done here (next packages)

- The Explorers store still has its own copy of the categories (`src/lib/itemBadges.ts`) and reads only
  `other.about.title`, so Sol today's title still falls back there. Next: the store reads this table and the same
  cases (copy kept in step by a test), and `label` and `text` (fixes F3 on the store).
- Shelves on the Packs screen (SP6), the "this needs" sheet that `suggests` feeds (SP4), and writing `about` when the
  app saves a pack (SP7) come later.
- Not looked at in a browser: the card's new lines are plain text in the existing card. Thirty-second eyeball for
  Alex: Workshop, Packs, the Traveller card shows "Its contents also make it physics (it carries gas_mixes)".
