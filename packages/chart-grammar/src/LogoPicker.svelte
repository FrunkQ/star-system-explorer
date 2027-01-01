<!--
  Choosing a logo (AT17; Alex, 1 Jan 2027): the built-in ones, the GM's own, and a button to add one. The same list
  stands over the Atlas (whose paper the GM's copy is on) and on a role's card (whose brand its screens wear). Only
  raster pictures: an SVG can carry script (brand.ts).
-->
<script lang="ts" module>
  export interface PickedLogo {
    name: string;
    logo: string;
    /** A light mark drawn in ink (the built-in ones). */
    mono?: boolean;
    /** What names it in the campaign: `asset:<id>` for the GM's own, `builtin:<id>` for one that ships (TG16). */
    ref: string;
  }
</script>

<script lang="ts">
  import { BUILTIN_LOGOS, BRAND_NAME_MAX } from "../../ui-contract/src/index.ts";
  import { keepLogo, ownLogos, removeLogo, renameLogo, type OwnLogo } from "./own-logos.ts";

  let { label, none, value, onpick, naming = true }: {
    label: string;
    /** What the list says when no logo is chosen. */
    none: string;
    /** The chosen logo's data URI, or "" for none. */
    value: string;
    onpick: (l: PickedLogo | null) => void;
    /** Offer the name an own logo goes by. Off where the brand's name is typed beside the picker. */
    naming?: boolean;
  } = $props();

  let own = $state<OwnLogo[]>([]);
  let problem = $state("");
  let file = $state<HTMLInputElement | null>(null);
  $effect(() => {
    void ownLogos().then((l) => (own = l));
  });
  const builtin = $derived(BUILTIN_LOGOS.find((l) => l.logo === value));
  const mine = $derived(own.find((l) => l.logo === value));
  const id = $derived(!value ? "" : (builtin?.id ?? mine?.id ?? "kept"));

  function choose(to: string) {
    problem = "";
    const b = BUILTIN_LOGOS.find((l) => l.id === to);
    const o = own.find((l) => l.id === to);
    if (b) onpick({ ref: `builtin:${b.id}`, name: b.name, logo: b.logo, ...(b.mono ? { mono: true } : {}) });
    else if (o) onpick({ ref: `asset:${o.id}`, name: o.name, logo: o.logo });
    else if (!to) onpick(null);
  }
  async function add(e: Event) {
    const box = e.currentTarget as HTMLInputElement;
    const f = box.files?.[0];
    box.value = "";
    if (!f) return;
    problem = "";
    try {
      const l = await keepLogo(f);
      own = [...own, l];
      onpick({ ref: `asset:${l.id}`, name: l.name, logo: l.logo });
      if (!l.lasts) problem = "This browser would not keep the logo: it lasts until the page is reloaded.";
    } catch (x) {
      problem = `That picture could not be used as a logo: ${(x as Error).message}.`;
    }
  }
  async function rename(name: string) {
    const l = mine;
    if (!l || !name.trim()) return;
    own = own.map((o) => (o.id === l.id ? { ...o, name: name.trim() } : o));
    onpick({ ref: `asset:${l.id}`, name: name.trim(), logo: l.logo });
    await renameLogo(l.id, name.trim());
  }
  async function remove() {
    const l = mine;
    if (!l) return;
    own = own.filter((o) => o.id !== l.id);
    onpick(null);
    await removeLogo(l.id);
  }
</script>

<span class="logos" data-logo-picker>
  <label>{label}
    <select value={id} onchange={(e) => choose(e.currentTarget.value)}>
      <option value="">{none}</option>
      {#if id === "kept"}<option value="kept">Its own logo</option>{/if}
      {#if own.length}<optgroup label="Yours">{#each own as l (l.id)}<option value={l.id}>{l.name}</option>{/each}</optgroup>{/if}
      <optgroup label="Built in">{#each BUILTIN_LOGOS as l (l.id)}<option value={l.id} title={l.credit}>{l.name}</option>{/each}</optgroup>
    </select>
  </label>
  <button type="button" onclick={() => file?.click()} title="A PNG, JPEG or WebP picture. It is kept with this universe and saved in its file.">Upload your own</button>
  <input bind:this={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onchange={add} data-logo-file />
  {#if mine}
    {#if naming}<label>Name <input type="text" value={mine.name} maxlength={BRAND_NAME_MAX} onchange={(e) => void rename(e.currentTarget.value)} data-logo-name /></label>{/if}
    <button type="button" onclick={() => void remove()} aria-label="Remove {mine.name} from your logos">Remove</button>
  {/if}
  {#if problem}<span class="problem" role="alert">{problem}</span>{/if}
</span>

<style>
  .logos {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 6px 10px;
    align-items: center;
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  label {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  select,
  input[type="text"],
  button {
    font: inherit;
    color: var(--sse-ink);
    background: var(--sse-ground);
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: var(--sse-radius);
    padding: 4px 6px;
    max-width: 100%;
  }
  input[type="text"] {
    width: 14em;
  }
  button {
    cursor: pointer;
    border-color: var(--sse-ink);
  }
  .problem {
    flex-basis: 100%;
    color: var(--sse-alert);
  }
</style>
