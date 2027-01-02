// Taking the kept app away (OF1), apart from app-copy.svelte.ts so that Clear all data can do it on its own.
export const APP_PREFIX = "sse4-app-";

/** Remove the kept copy of the app and the worker that answers from it. Campaigns and packs are not touched. */
export async function forgetAppFiles(): Promise<void> {
  try {
    await (await navigator.serviceWorker?.getRegistration(new URL("./", document.baseURI).href))?.unregister();
    for (const name of await caches.keys()) if (name.startsWith(APP_PREFIX)) await caches.delete(name);
  } catch {
    /* storage turned off, or no such thing here: nothing was kept */
  }
}
