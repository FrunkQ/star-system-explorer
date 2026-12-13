| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| L7-poles | `scripts/build-real-ground.py`, Earth's source mosaic | Beyond 85.05 degrees of latitude (Web Mercator's edge in the Terrain Tiles) Earth's map repeats the nearest measured row, so the Arctic Ocean floor and the Antarctic plateau's heart are flat at their edge value | The public-domain tiles stop there | Fill the caps from a polar data set (IBCAO for the Arctic, BedMachine or REMA for Antarctica; check each licence) | Open |
