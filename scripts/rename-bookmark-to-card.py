#!/usr/bin/env python3
"""Rename the in-campaign postcard's code names from Bookmark to Card (Alex, 11 Dec 2026: "no such thing as a bookmark
of a location... Everything is just a postcard"). Re-runnable: run it on any branch, before or after merging main, and
it renames what is left; a second run changes nothing.

What it renames: the type and the functions of `packages/ui-contract/src/bookmark.ts` (Bookmark -> Card, makeBookmark
-> makeCard, ...), wherever they are used. `Postcard` stays the sent or saved envelope (`sse.postcard/1`).

What it leaves, on purpose: every data key and saved word, so no save file, sent link or store copy changes (the
`bookmark` key inside a postcard, `workspace.bookmarks`, the schema `sse.bookmark/2`, a Playbook step's
`show.bookmark`, `data-bookmark*` attributes), lower-case names (they are mostly those keys), file names, and the
Bookmarks panel's component name. Words players and GMs read already say "postcard".

Usage: python3 scripts/rename-bookmark-to-card.py [--check]   (--check lists what would change and exits 1 if any)
"""
import re
import subprocess
import sys

NAMES = {
    "Bookmark": "Card",
    "BOOKMARK_SCHEMA": "CARD_SCHEMA",
    "makeBookmark": "makeCard",
    "addBookmark": "addCard",
    "bookmarksFrom": "cardsFrom",
    "bookmarkReachable": "cardReachable",
    "nextBookmarkId": "nextCardId",
    "updateBookmark": "updateCard",
    "renameBookmark": "renameCard",
    "bookmarkRefusal": "cardRefusal",
    "removeBookmark": "removeCard",
    "moveBookmark": "moveCard",
    "bookmarkName": "cardName",
}
# A file that already binds the name `Card` (the postcard wall imports its card component as Card): the component is
# bound as CardFace there first, so the type can take the name.
CARD_COMPONENT = re.compile(r'import Card from "\./Card\.svelte";')

WORD = re.compile(r"\b(" + "|".join(sorted(NAMES, key=len, reverse=True)) + r")\b")


def files() -> list[str]:
    out = subprocess.run(["git", "ls-files", "packages", "tests", "scripts"], capture_output=True, text=True, check=True).stdout.split()
    return [f for f in out if f.endswith((".ts", ".svelte", ".mjs", ".js")) and "/dist/" not in f and not f.endswith("rename-bookmark-to-card.py")]


def rename(text: str) -> str:
    if CARD_COMPONENT.search(text) and WORD.search(text):
        text = CARD_COMPONENT.sub('import CardFace from "./Card.svelte";', text)
        text = re.sub(r"<Card(\s|>)", r"<CardFace\1", text)
        text = text.replace("</Card>", "</CardFace>")
    # `cardName` was a parameter name in travelogue.ts before this rename; there it names another card, as the
    # function now does, but the parameter would shadow the import: rename the parameter first.
    if "bookmarkName" in text or "cardName?:" in text:
        text = text.replace("cardName?: (id: string)", "nameOfCard?: (id: string)").replace("cardName?.(", "nameOfCard?.(").replace("arriveWords(a, cardName)", "arriveWords(a, nameOfCard)").replace("`cardName` names", "`nameOfCard` names")
    return WORD.sub(lambda m: NAMES[m.group(1)], text)


def main() -> int:
    check = "--check" in sys.argv
    changed = []
    for f in files():
        try:
            text = open(f, encoding="utf-8", newline="").read()
        except (FileNotFoundError, UnicodeDecodeError):
            continue
        new = rename(text)
        if new != text:
            changed.append(f)
            if not check:
                with open(f, "w", encoding="utf-8", newline="") as h:
                    h.write(new)
    print(("would change" if check else "changed"), len(changed), "files")
    for f in changed:
        print(" ", f)
    return 1 if check and changed else 0


if __name__ == "__main__":
    sys.exit(main())
