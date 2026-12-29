| Where | Instead of the physics | Why (as the code or log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| AG1-frost-by-the-mean. `crates/sse-air/src/warmth.rs` `aloft` | What freezes out of an air goes by the ground's mean temperature: no cold pole, no night side | The march knows one temperature | The climate model's coldest place, asked at each step | stand-in; a locked world's night side holds more frost than this says |
