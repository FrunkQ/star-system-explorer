| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| F-BS1-push-in-one-frame | `crates/sse-nav/src/company.rs` | How far apart two craft are is worked out in the frame they shared when one was let go. A push that is not along the flight keeps the direction it has on the star map | They stay within 10,000 km and pass each other far slower than light, and every burn between the stars so far is along the flight | The push turned into that frame (aberration), and the two places compared at one moment of a chosen frame | stand-in |
