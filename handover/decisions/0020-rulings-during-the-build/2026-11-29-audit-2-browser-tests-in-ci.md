| Date | Ruling | Where it applies |
|---|---|---|
| 29 Nov 2026 | Every browser test in `tests/ui/*.e2e.mjs` runs in CI. The 38 that did not are added to the ui job in groups; a test known red on main runs as an expected failure with a named owner (its step may fail without failing the job, and says so), never skipped. A CI change on Alex's own yes. Alex 12:49 UTC on the systems audit, "Agree to all your recs. But let's fold in other missing stuff before continuing" (cmsg_01GfHXPYo5jriztTyorb19BHNAXNcvVZuepsWqTVzS3G4T), question 2. | `.github/workflows/ci.yml`, `tests/ui/` |
