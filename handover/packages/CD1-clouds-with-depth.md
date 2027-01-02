# CD1: clouds with depth, near by

Thread "Make clouds look cloudier up close". Alex, 1 Jan 2027: "Clouds do need to be "cloudier"... On the jungle drop you
notice the clouds being uniform at the top. Only is the GPU can cope. Simplify down as needed for mobile". Shown before and
after pictures of the jungle and of Jupiter the same evening: "i love the lit cloud".

## What was built

- **One march for every deck** (`packages/renderer/src/gpu-cloud-volume.ts` `marchDeck`): heads that stand to their own
  heights, billows on them, light toward the star through both. Where cloud is, how much, how deep and between which heights
  stays the kernel's; the shapes are the picture's own (fudge rows CD1-heads, CD1-billows).
- **Landings**: drawn once a frame, smaller than the picture and before it; every surface reads it through
  `weather.through`, so a hill, a ship or the ground takes its share of the cloud before it. What falls (WX7) hangs under it.
- **Inside giants** (`gpu-inside-clouds.ts`, a step of the one layer `inside-layer.ts`): the same column as `drawInside`, with
  the air between decks walked in even layers. What floats, falls and hangs is laid over by hand as before. Decks that
  share a height are marched as one.
- **Steps down**: `clouds` in the land recipe: 3 (Ultra), 2 (High), 1 (fewer looks, the first thing a slow card gives up),
  0 the flat deck (Light, phones; WebGL2 always). A giant's picture starts by the same rule, times itself, and goes to fewer looks and
  then to the picture by hand. Shaders are built in the background; the flat deck stands in meanwhile.

## Traps

- **WebGL2 gets the flat deck.** On Windows, where Chrome draws WebGL2 through Direct3D, the march comes out wrong on both an
  NVIDIA and an AMD card (flat white patches; the eye in cloud that is not there), while WebGPU and software WebGL2 are right.
  Giving each loop's counter its own name (`hops`) did not mend it. In a landing it is the loop toward the star
  (`sunward: 0` matches WebGPU); inside a giant it is something else. The cloud lab still draws it (`webgl: true`).
- No haze of its own in front of the deck from the ground: the air shell has it (PQ19d).
- A look nearly level crosses a deck for hundreds of kilometres: steps lengthen with distance, and past 110 thicknesses a
  giant's deck is its mean.
- A straight line between near heads and the sky is looks that ran out: the flat deck stands in for the rest. Steps grow
  with distance so that they reach the far heads; a film's pictures (the picture time held) get 256 looks at full size.
- Long steps far off drew ledges like contour lines on the slopes (seen from 14 km on the PC): looks side by side stopped at
  the same shells. Where a look first meets cloud is now halved down to a fine step. In software the far view takes 18% longer
  and a near one 2%; not in a giant, whose air is added up along the way.
- Steps too long near by show as dots on thin edges; steps too short far off leave a straight horizon between heads.
- A landing that stays slow however few looks the clouds take is held by the page, not the card. On 2 Jan 2027 the page took
  about 38 ms a picture, most of it finding river water: every river was laid again for each point the view asked. They are
  laid once now (`riverWaterAt`). Read the page's script time before taking looks away.
- The cloud toward the star is the dearest part: asked again only once the last answer has stood for 5% of the light.

## To look at it without the kernel

`node tests/ui/cloud-lab/run.mjs VIEWS.json OUT_DIR [names]`: `looks.json`, `giant.json` (or any column by file), and the
`time` files for milliseconds on a card.

## Not done

Clouds do not grow or turn over as they are watched; they drift with the wind. Clouds seen from orbit are another thread's.

## Joined with UR7c (2 Jan 2027)

UR7c (PR 1634) drew a giant's air on the card too, flat, in the one picture every level shares. There is one way now:
`inside-layer.ts`, which the shared picture draws. Where the card is up to it the decks have depth (WebGPU, full then
fewer looks); else, and until those shaders are built, UR7c's flat decks; with no card the processor. The view no longer
opens a renderer of its own; a postcard of a held craft does (`inside-picture.ts`), through the same layer.

- A picture at rest is the mean of 8 looks, now kept on the card in linear light. After them nothing is marched: what
  falls or flashes over the air is drawn each frame on the picture kept.
- The looks are the stage's own rest (`sharpens`, `rest`), so the picture is not called settled on one rough look, and a
  fine screen gets its own dots. Only moving pictures are timed: one at rest can be four times the size.
- `tests/ui/inside-air/check.mjs` holds it: flat first, 8 looks, the same picture again at no cost, and WebGL2 always flat.
- The cloud lab takes `looks: 8` for a picture as it rests.
- Seen on the PC the same day: deep clouds on both cards on Full, but on Auto both fell to flat decks about 18 s into the
  way down and stayed. The judge counted the page's own work as the card's. It now starts its clock when the page is free
  (`inside-layer.ts` `time`). The page's work was mostly the sky's table, 150 ms a level, which the card never reads: it
  is worked out only when something reads it (`from-here.ts` `skyTableWhenRead`).
