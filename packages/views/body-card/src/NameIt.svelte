<!-- Names a body of a belt or cloud (R4), which makes it real. One Undo puts it back. -->
<script lang="ts">
  import { nameSmallBody, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

  let { session, workspace, address, open = false }: { session: ViewSession; workspace: Workspace; address: string; open?: boolean } = $props();
  // svelte-ignore state_referenced_locally
  let typing = $state(open);
  let text = $state("");
  let why = $state<string | null>(null);
  let busy = $state(false);
  const focus = (n: HTMLInputElement) => void (open || n.focus());
  async function name() {
    if (busy || !text.trim()) return;
    busy = true;
    why = await nameSmallBody(session, workspace, address, text);
    busy = false;
    if (why === null) workspace.select(address);
  }
</script>

{#if typing}
  <form onsubmit={(e) => (e.preventDefault(), void name())} data-name-it={address}>
    <input aria-label="Its name" placeholder="Name it" bind:value={text} use:focus onkeydown={(e) => e.key === "Escape" && !open && (e.stopPropagation(), (typing = false))} />
    <button type="submit" disabled={busy || !text.trim()}>Make it real</button>
    {#if why}<p role="alert">{why}</p>{/if}
  </form>
{:else}<button type="button" class="link" onclick={() => (typing = true)} data-name-it={address}>Name it</button>{/if}

<style>
  form { display: flex; flex-wrap: wrap; gap: 6px; }
  input { width: 130px; height: 32px; padding: 0 8px; border: var(--sse-line) solid var(--sse-rule); background: transparent; color: inherit; font: inherit; font-size: 13px; }
  button { min-height: 32px; padding: 0 10px; border: var(--sse-line) solid var(--sse-accent-ink); background: none; color: var(--sse-accent-ink); font: inherit; font-size: 13px; cursor: pointer; }
  button:disabled { opacity: 0.5; cursor: default; }
  .link { padding: 0; border: none; text-decoration: underline; }
  p { flex-basis: 100%; margin: 0; font-size: 13px; color: var(--sse-accent-ink); }
</style>
