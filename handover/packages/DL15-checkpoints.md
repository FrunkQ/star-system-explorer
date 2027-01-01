# DL15 (experiment): checkpoints, and only what was missed

Outside contribution, 1 Jan 2027. Asked for: a screen that joins, or falls out of step, gets the campaign's true state straight from the GM; try it on very long campaigns and very slow clients; see whether slow clients should be sent a checkpoint and fast ones on slow connections should work the state out themselves.

## The answer
- **Nobody should work it out from the start.** On 10,000 changes, replaying them takes a fast computer 183 s and is more to send (805 KB) than the state they end in (653 KB, 0.34 s). The longer the campaign, the worse: every replayed change also hashes the whole state.
- **A screen that missed a little should be sent that little.** That is what helps a slow connection. 200 missed changes are 5 KB, where a player's screen was sent its whole copy and every pack again (206 KB and 834 KB).
- **So there is no rule by kind of client.** Each choice is the best one for slow and fast alike, and nothing has to guess how fast a phone is.

Ordinary players have had something like a checkpoint since SV8: their audience's copy. They are never sent the changes, and still aren't.

## What changed
- **Full control joins on a checkpoint.** It was sent the save the GM reopened and every change since, and replayed them. Now it is sent the campaign as it stands (`export_chronicle`), made between two changes (`Session[CHECKPOINT]`), and follows from there as before.
- **That mends a fault.** The save went without its record (`publicExport`), from when players were sent it too. So a second GM screen in a reopened campaign had none of the earlier notes, flights or kept values, and the state hash, which leaves the record out, could not tell. The checkpoint has the record. It goes only to a screen that joined with a full-control seat's key, which is sent every later record change anyway.
- **A screen that missed something says what it holds** (`have` on `snapshot`) and is sent only the rest (`rest`), without the packs, on the kernel it has open. A player's screen gets a change to its copy. One with full control gets the changes to replay if it missed 20 or fewer (`REPLAY_MOST`), else a checkpoint. A copy that is wrong, not just old, is still sent whole.
- **More old copies are remembered.** The kernel kept the last 6 copies of each audience, so a phone that slept was sent everything. It now keeps how each differed from the next, up to 100,000 part names (about 3 MB) an audience.
- An event that replays differently on a full-control screen makes it ask for a checkpoint. During a join it used to say "reload".

## Timings
Campaigns grown by a fixed script: values set again and again in a few busy places, batches, notes, flights, fuel, renames, things shown and hidden. 240 worlds, and 6,000 in the last. Sizes are gzipped as the relay sends them, without the packs (834 KB with every join). Times are to open what was sent, after the kernel and packs are up.

Slow: the two slow cores of an M1 Pro, awake half the time, 470 to 510 MHz by a count of adds. Those cores do more per tick than a cheap phone's, so a real one is slower. Node, so no graphics at all.

| Campaign | What is sent | Size | Fast | 500 MHz |
|---|---|---|---|---|
| 1,000 changes | replay all | 100 KB | 3.0 s | 97 s |
| | checkpoint | 79 KB | 0.05 s | 0.9 s |
| | player's whole copy | 33 KB | 0.05 s | 0.7 s |
| 10,000 | replay all | 805 KB | 183 s | not run |
| | reopened save, 200 changes replayed (main, no record) | 447 KB | 3.5 s | 49 s |
| | checkpoint | 653 KB | 0.34 s | 3.6, 4.3 s |
| | player's whole copy | 206 KB | 0.23 s | 3.0, 3.0 s |
| | player's change, 200 missed | 5 KB | 0.14 s | 1.4, 1.4 s |
| 30,000 | replay all | 2,374 KB | not run | not run |
| | reopened save, 200 changes replayed (main, no record) | 1,308 KB | 14 s | not run |
| | checkpoint | 1,925 KB | 2.8 s | 10.5 s |
| | player's whole copy | 496 KB | 1.5 s | 6.3 s |
| | player's change, 200 missed | 20 KB | 1.1 s | 3.4 s |
| 1,500, with 6,000 worlds | replay all | 465 KB | 120 s | not run |
| | checkpoint | 282 KB | 0.34 s | 2.9 s |
| | player's whole copy | 288 KB | 0.50 s | 6.4 s |

Fast is one run each, the 30,000 row with four at once. Before any of this the slow client takes about 11 s to start the kernel and load the packs (fast: 1.3 s), the same however it joins.

`REPLAY_MOST`: at 10,000 changes one replayed change takes 16 ms fast and 0.22 s slow, so 20 take about as long as a checkpoint on either.

The GM's side: a checkpoint of 10,000 changes takes its kernel 0.28 s and one of 30,000 0.83 s. A copy or a change to one is as before, 0.13 and 0.35 s, and 0.8 s with 6,000 worlds.

## Left alone, and why
- **A copy without the past.** A player's copy keeps what each fact was before. Leaving that out would save at most about 2.5 s of the slow client's 14 at 10,000 changes, and its screen could not look back until the rest came. Add when campaigns of 30,000 changes are common.
- **The packs.** 834 KB with every join, four times a long campaign's copy. They are mostly the site's own files, so a screen could fetch them and keep them. The best next step for a slow connection.
- **`state_at` folding everything on every change** (slow-work audit 10) is why replay is slow. It slows the GM's own edits too: 46 ms each at 30,000.
- A look-ahead left open is in no export, so a screen that joins meanwhile does not hold it. When the GM keeps it, that screen's replay fails and it takes a new checkpoint, as any change that replays differently does (tested with one that differs, not with a look-ahead).

## Found on the way, not changed
- The GM writes the same words twice on one day, once privately and once for everyone: the players' copy has the public note twice. `same_note` in copy.rs goes by date, words and writer. On main too.
