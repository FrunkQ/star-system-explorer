// WebGPU's shading language keeps words for itself that WebGL2's does not, and refuses a shader that names an attribute by
// one: it draws in every online check and is missing on a real card (LP3: a rocket's cloud, by "where").
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

/** The language's keywords and the words it holds back (WGSL, 16.1 and 16.2). */
const KEPT = new Set(
  `alias break case const const_assert continue continuing default diagnostic discard else enable false fn for if let loop
  override requires return struct switch true var while NULL Self abstract active alignas alignof as asm asm_fragment async
  attribute auto await become cast catch class co_await co_return co_yield coherent column_major common compile
  compile_fragment concept const_cast consteval constexpr constinit crate debugger decltype delete demote demote_to_helper
  do dynamic_cast enum explicit export extends extern external fallthrough filter final finally friend from fxgroup get goto
  groupshared highp impl implements import inline instanceof interface layout lowp macro macro_rules match mediump meta mod
  module move mut mutable namespace new nil noexcept noinline nointerpolation non_coherent noncoherent noperspective null
  nullptr of operator package packoffset pass patch pixelfragment precise precision premerge priv protected pub public
  readonly ref regardless register reinterpret_cast require resource restrict self set shared sizeof smooth snorm static
  static_assert static_cast std subroutine super target template this thread_local throw trait try type typedef typeid
  typename typeof union unless unorm unsafe unsized use using varying virtual volatile wgsl where with writeonly yield`.split(/\s+/),
);
const src = new URL("../src", import.meta.url).pathname;

test("no attribute or varying is named by a word WebGPU's shaders keep for themselves", () => {
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"));
  let names = 0;
  const bad: string[] = [];
  for (const f of files)
    for (const m of readFileSync(join(src, f), "utf8").matchAll(/\b(?:attribute|setAttribute|setName|toVarying|toVar|label)\(\s*"(\w+)"/g)) {
      names++;
      if (KEPT.has(m[1]!)) bad.push(`${f}: ${m[1]}`);
    }
  assert.ok(names > 50, `it reads the names there are (${names})`);
  assert.deepEqual(bad, []);
});
