# Status: Material and texture library

Owner thread: "Build one material and texture library". Covers: YD9 of the Shipyard design. Design note
`handover/design/SSE4-material-library.md`.

Only the owner thread edits this file. One row per package. Logs are in `handover/packages/`.

| Package | State | Log |
|---|---|---|
| YD9 one material and texture library: `sse.texture/1` recipes, `sse.material/1` (every GPU surface property, coating the only physics), one `Library` in the renderer, GPU build on WebGPU and WebGL2, texture coordinates in metres everywhere, base set of 16 textures and 24 materials in base-ships, ship and station views and the builder read it, builder Paint tab finishes and texturizer | done (this thread) | packages/YD9.md |

## Next

Decals (design 10.4), skins (YD12), form mesher (YD10), shape studio (YD11) read this library; see the design note's
"Left for other packages".
