// DEBUG ONLY (branch claude/cave-debug-gpu, never merged): switches read from the page's ?cavedebug=a,b query.
export function caveDebug(name: string): boolean {
  const g = globalThis as { location?: { search?: string } };
  const q = g.location?.search ? new URLSearchParams(g.location.search).get("cavedebug") ?? "" : "";
  return q.split(",").includes(name);
}
