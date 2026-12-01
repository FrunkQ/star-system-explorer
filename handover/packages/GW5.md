# GW5 Take a postcard (guided walks, part 5)

Track GW (`status/guided-walks.md`). Alex, 30 Nov 2026 01:16 UTC (cmsg_01GfHXPYo5jriztTyorb19BHSdbiVzyv9T3xq9Ce5iLsBE): "Take a POSTCARD. Postcards are the only picture (and metadata) carrier. What do we need photos too. A postcard is just a sent photo."

## What changed
- On a world's globe, "Take photograph" then "Keep as postcard" is now one press, "Take a postcard" (`views/body/src/Body.svelte`): it draws the picture, keeps it on the device as before, and keeps it as a postcard (the place, the camera and the date fixed). Where there is no place and camera to fix it to, the note says so. The section is headed Postcard.
- The front page option is "Take a postcard" (it was "Send a postcard"); the walk keeps its id `send-a-postcard` so walked marks still count. Its two steps (photograph, keep) are one. Line l37 reads "Take a postcard.". The Body screen's hint and the empty Postcards wall say Take a postcard.
- Not changed here: the picture store (`keepPhoto`, the globe's list of recent pictures with Save) and the data attributes. Making the postcard the only store, and a postcard of any view under any lens, belongs to the lens work (thread "Unify the lens system").

## Checks
- `postcards`, `hold-grounds`, `walks`, `start` and `render` browser tests pass on the build; the first two no longer press a separate Keep.
