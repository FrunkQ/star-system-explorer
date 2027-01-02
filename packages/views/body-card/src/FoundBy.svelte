<!-- How far the players have got with a small body (R4, Alex 1 Jan 2027: "players will only see them if they see them and
     analyse"): not found, spotted, analysed. An unnamed one becomes real when it is spotted. The kernel's own "known to",
     said in these words; the eye on the card has the finer steps. -->
<script lang="ts">
  import { FOUND_STEPS, findSmallBody, knownAt, type KnownLandmark as Landmark, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";
  import { Segmented } from "../../../chart-grammar/src/index.ts";

  let { session, workspace, address, at, kept = true }: { session: ViewSession; workspace: Workspace; address: string; /** What the table knows of it now. */ at: Landmark; /** On record already. */ kept?: boolean } = $props();
  let busy = $state(false);
  let why = $state<string | null>(null);
  async function set(to: Landmark) {
    if (busy || to === at) return;
    busy = true;
    why = kept ? null : await findSmallBody(session, workspace, address);
    if (why === null) {
      const r = await session.send({ kind: "set_known", address, audience: "everyone", landmark: to, scope: "this", ...knownAt(workspace) });
      if (r.status !== "applied") why = r.status === "refused" ? r.reason : r.status === "error" ? r.message : "Sent to the GM to approve.";
      workspace.revision += 1;
      workspace.select(address);
    }
    busy = false;
  }
</script>

<div class="found" data-found-by={at}>
  <span class="k">Players have</span>
  <Segmented label="Players have" value={at} options={[...FOUND_STEPS]} onchange={(v: Landmark) => void set(v)} />
  <p>{FOUND_STEPS.find((s) => s.value === at)?.hint}.</p>
  {#if why}<p role="alert">{why}</p>{/if}
</div>

<style>
  .found { display: grid; gap: 4px; justify-items: start; padding: 8px 0; }
  .k, p { margin: 0; font-size: 13px; color: var(--sse-ink-muted); }
  [role="alert"] { color: var(--sse-accent-ink); }
</style>
