# Addresses: the one grammar

An address says where a thing is and never changes: `u:home/sys:sol/body:earth/body:moon`. Names, facts, notes, links,
postcards and saves all hang on it. The code is the authority: `crates/sse-core/src/address.rs` (grammar), `slug.rs`
(the table's keys), `kinds.rs` (every kind the universe makes, and what one is). The interface reads addresses only
through `packages/ui-contract/src/address.ts`. Both sides run the rows of `tests/contract/addresses.json`.

## Grammar

- Segments joined by `/`, each `kind:key`; the first is the universe, `u:<id>`.
- A kind is lower-case letters, digits and `_`. A key is `A-Z a-z 0-9 . _ : @ -`.
- **A key says who made the thing.**

| Key | Whose | Made from | Examples |
|---|---|---|---|
| plain | the universe's | what its own draw is made from, never a count of what else was found | `sys:f137879k7`, `feature:crater@3.0.41.7.0` |
| plain | a catalogue's | its row's id | `sys:sol`, `body:earth`, `belt:main-belt` |
| `@<slug>` | the table's: made by hand, pasted, grown from a typed seed, or imported | a number, a seed or the file's own id; never a name that could be secret | `body:@1`, `feature:@port-ashby`, `sys:@spinward-marches-1910` |

- A slug is `a-z`, `0-9` and inner `-`, at most 48. A longer text is cut and ends `-` plus a six-character hash of the
  whole text. A clash takes `-2`, `-3`.
- The universe never uses an `@` key, so nothing made at the table can land on a world nobody has looked at yet.
- A kind only the table makes (`actor:`, `design:`, a template's own `lab:`) needs no `@`.

## Rules for a builder

- A new kind the universe draws gets a row in `kinds.rs`; a test fails until it has one.
- Never key by a place in a list. If two passes could count differently, the key is wrong.
- Never cut an address by hand in the interface: use `kindOf`, `keyOf`, `lastOf`, `parentAddress`, `systemOf`,
  `rootOf`, `isWithin`, `isAuthored`.
- Order worlds by orbit, not by address: `body:earth` sorts before `body:mercury`.

## Known debts

- Grown planets are still numbered outwards (`body:3`, `sse-formation/src/accrete.rs`). Moves with R5.
- `shell:@ocean` (`sse_world::WorldStack::address_of`) is made by the universe under a table's key. Moves with R5.
- Star cells are `cell:x_y_z`, web cells `cell:x.y.z`.
