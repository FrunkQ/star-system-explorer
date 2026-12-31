| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| FL1-liquid-drag. `nav.float` in `packs/base-nav`: `face_drag`, `skin_drag`, `damping`, `rocks_with_it` | How fast a bobbing hull comes to rest and how much liquid rocks with it are one set of numbers for every hull and liquid | They come from the waves a hull makes and the eddies it sheds, which need its shape followed in the liquid | Damping worked out from the waves it sends out (strip theory), and skin drag from the liquid's own stickiness | stand-in, editable |
