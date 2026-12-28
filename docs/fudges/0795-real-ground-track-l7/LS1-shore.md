| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| LS1-shore | `scripts/build-real-detail.py` `shored`; Florida's and Texas's patches in `ground.json` | Heights are packed to whole metres, which would put low land under the sea. In a patch packed with `shore`, land that rounds to 0 or less is kept 1 m up and sea floor that rounds to 0 or more 1 m down, so a place may read up to a metre off | Launch pads stand within a few metres of sea level; the coastline is what is seen | A finer step for a level that holds a coast | 27 Dec 2026 |
