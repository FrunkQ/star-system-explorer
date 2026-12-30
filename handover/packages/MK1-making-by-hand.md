# MK1: one way to make and edit things by hand

The shared tool under the page editor (PP2) and the mission plan editor (MS5), with MK2's saving. Alex, 28 Dec 2026: "we do need edit. kinda the point. most users will not connect ai". 29 Dec: people will mostly use it to take the AI speak out of a draft, so changing words is the quickest thing in it. Design: project file `sse4/designs/SSE4-making-and-editing-design.md`, sections 3, 4 and 9.

No kind of thing ships in this package. Nothing changes on screen until PP2 adds the first.

## What is where

- `packages/ui-contract/src/making.ts`: the kinds table's row (`MakeKind`), the six field types, a draft, and every change to one. Pure.
- `packages/ui-contract/src/making-desk.ts`: the drafts of a campaign and what can be done to one, over the session and workspace.
- `packages/ui-contract/src/field-text.ts`: a field as text, and typed text read back (units, dates).
- `packages/chart-grammar/src/`: `PartsList.svelte` (the list; knows nothing), `FieldSheet.svelte` (fields from data), `Maker.svelte` (title row, fields and list, wired to the commands).
- `packages/shell/src/making/kinds.ts`: the table, empty.
- Commands: `make_new`, `start_from`, `draft_open`, `draft_part`, `draft_set`, `draft_add`, `draft_move`, `draft_remove`, `draft_undo`, `draft_save`, `draft_drop`, `yours_remove`, `yours_move`. Edit desk only. `make` was taken by making a system.

## To add a kind

Add a row to `MAKE_KINDS`, then draw `<Maker>` beside the live screen with `ctx.making.desk` and `ctx.making.run`. What a sheet cannot say (a table's cells) goes in the `own` snippet and is set through `draft_set` with a dotted field, `rows.2.1`.

## Decisions

- Saved things go in the added pack `campaign.yours`, under their usual key, so every reader finds them. The design said `local.c-<campaign>`, but that pack is the campaign's physics and is held apart from the packs readers look through.
- A thing started from someone else's pack credits it in `about.built_on`, so publishing keeps to that pack's licence.
- Part ids are the draft's, beside the document. Page blocks refuse unknown keys, and two of them use `id` for something else.
- A new part goes after the open one, and opens.
- Drafts are kept in the campaign file (`workspace.drafts`). `push-goes.json` does not name them, so they never leave the device.

## Traps

- The unit id for tonnes is `tonne`. `t` is the tesla, and a bare number read with it comes back unscaled.
- A thing brought back by Undo can have the id a newer draft was given. Save gives the draft another.
- A kept draft of a kind this app does not have is carried forward in `workspace.unread.drafts`, untouched.

## Checks

- `packages/ui-contract/test/making.test.ts`, with one save and Undo through the real kernel.
- `tests/ui/making.e2e.mjs`: a made-up kind (`tests/ui/making/`) on the real parts, desk and command door, in a browser.
