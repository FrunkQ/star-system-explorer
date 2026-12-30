# FE3g: far clouds stay over their ground

Dark dots and blotches flickered over Ixora in the intro film while it was small (180 px of 2160), in new places in every picture, on the PC's graphics card only (the film thread, 29 Dec 2026).

- Likely cause, by the sums: the space views held the near plane at 0.001 units. From 16 units off, one step of the depth buffer is about 0.015 units, and the clouds stand 0.0011 above the ground. The deck's small pull toward the eye (`overGround`) then has to beat the card's own rounding.
- Now the near plane goes out with the camera, to a hundredth of the way to the nearest world's surface (`nearOut`, `packages/renderer/src/close-up.ts`). Beside a ship, looking around and flying keep the old one, and so does a system with megastructures, which can stand far out from their world.
- The software drawing in the cloud never showed the fault, with the old near plane or the new, so the pictures there only show nothing else moved.
- **On the PC** (RTX 4070, 3840 by 2160, 29 Dec 2026, by "Make the feature show-off film"). Small Ixora, 28.2 to 28.4 s of the
  zoom, pixels dark for one picture only: 3 to 57 a picture before, 0 or 1 after (11 pictures, cut-off of 20 grey levels).
  Undocking, 85 pictures: ships whole, nothing near is cut. One stretch of the zoom and one shot with ships were looked at.
