// Run one command in this job's turn on the PC: node with-lock.mjs "<what>" <command> [args...] (cwd as given). It waits in
// line (turns.mjs). Before <what>, if wanted: --who NAME, --minutes N, --merge (it holds up a merge).
import { spawnSync } from "node:child_process";
import { lock } from "./turns.mjs";
const argv = process.argv.slice(2);
const opts = {};
while (argv[0]?.startsWith("--")) {
  const k = argv.shift();
  if (k === "--merge") opts.merge = true;
  else if (k === "--who") opts.who = argv.shift();
  else if (k === "--minutes") opts.minutes = argv.shift();
  else throw new Error(`with-lock: ${k}?`);
}
const [what, cmd, ...args] = argv;
const b = lock(what, opts);
if (b) {
  console.log("busy", JSON.stringify(b));
  process.exit(2);
}
const r = spawnSync(cmd, args, { stdio: "inherit", windowsHide: true, shell: false });
process.exit(r.status ?? 1);
