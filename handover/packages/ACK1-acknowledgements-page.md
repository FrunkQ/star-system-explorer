# ACK1: the acknowledgements page

Thread "Build an acknowledgements page", 24 Dec 2026. Alex: "Yes build an acknowledgements page." Generated at each
build from the blocks, the parameter sheets and `NOTICE`, linked both ways with "why?", unchecked papers marked as such.

## What it is

- `acknowledgements.html`, a page of its own beside the app (`packages/shell/src/acknowledgements/`). It loads no kernel.
- `scripts/build-shell.sh` runs `scripts/build-acknowledgements.mjs`, which writes `packages/shell/public/acknowledgements.json`
  (not in git). Nothing on the page is typed by hand except the section headings and the words for each check state.
- Ways in: Help, the start sheet's credit line, and "Which of these have been checked?" under the references of any
  "why?" and of any block in the flow editor (`acknowledgements.html?block=<id>`).
- Way back: `index.html?block=<id>` opens the flow that holds the block, at that block. 22 blocks are in a shipped flow
  today; the page shows the others' formula and offers no link, since the app has nowhere to open them.

## Where each part comes from

| Section | Source |
|---|---|
| Papers and sources | `references` on blocks, sheets, tables and packs, joined to `handover/citations/papers/` for the check state |
| Data and settings | the packs' own credit and licence lines |
| Code and pictures | `NOTICE` |
| Libraries and fonts | the shell's npm packages, and `third-party.json` for the kernel's crates |

`third-party.json` is made by `node scripts/build-acknowledgements.mjs --crates` (needs cargo). Run it again when the
kernel gains or drops a crate; nothing checks that yet.

## Rules in the join

- The check list is read, never written. Its owner is the reference checking thread.
- A reference takes an entry's state by DOI or arXiv number only when author and year agree too; otherwise by
  author and year when just one entry has them. A row holding several DOIs lends its state only to the one the check found.
- Anything not joined is "Not checked yet". The page never guesses in the paper's favour.
- When two works carry one DOI, only the fuller citation keeps the link.
- Tests, fixtures, design notes, store packs and SSE4's own derivations are left out.

On 24 Dec: 1,800 sources behind 471 blocks. 251 checked, 1,476 not yet, 61 could not be checked, 6 where the citation
is at fault, 6 where the paper says otherwise.

## Found on the way

- `NOTICE` named `crates/sse-formation/src/hurley/`; the code is in `crates/sse-atoms/src/hurley/`. Corrected.
- For the reference check (not changed here): `sse.outflow.jet` cites Hartigan 1995 with DOI `10.1086/176343`, which is
  Narayan and Yi 1995. Some rows of the list carry a neighbouring paper's DOI (wolff2009, tout2000, gascheau1843,
  shakura1973, oganov2004, charlot2000). `mcdonough1995` is "not found" while the entry for its DOI is confirmed.

## Checks

`tests/ui/acknowledgements.test.ts` (the join and the build), `tests/ui/acknowledgements.e2e.mjs` (page on desk and
phone in both themes, why? to page and back, both doors). Pictures: project files
`sse4/handover-screens/ACK1-screens/`.
