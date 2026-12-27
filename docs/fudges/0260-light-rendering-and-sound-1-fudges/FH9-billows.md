| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| `renderer/src/from-here.ts` `billow`, `drawInside` (FH9) | The billows and gaps inside a deck are drawn detail: a noise pattern whose mean cover is the kernel's cover for the cell and whose size is the deck's own thickness; inside a deck the cover thins by up to `THINS` between its billows. | The kernel carries decks, not every cloud (FH design 15, "billows inside a deck are drawn detail"). | Finer weather cells with cloud cover by place; volumes, shafts and towers on the GPU tier. | open |
