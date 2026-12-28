// A page left open while the site is updated (28 Dec 2026). A page fetches much of its code only when a view needs it,
// under names that belong to its own build. The site keeps earlier builds' files (worker/index.js), so an open page
// normally works on; this is what the page says when a file still can't be had. It never reloads by itself.
import { BUILD } from "./site.ts";

/** What the browsers say when code a page asks for later does not arrive (Chrome, Firefox, Safari, and Vite for a style sheet). */
export const partMissing = (message: string) => /dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(message);

/** What the site is running now, beside the page (scripts/build-stamp.mjs). */
const STAMP = "build.json";
export type MissingWhy = "updated" | "unreachable" | "unknown";

/** Why a file did not arrive: the site has moved to another build, it can't be reached, or neither can be told. */
export async function whyMissing(base: string = document.baseURI, own: string = BUILD.commit, get: typeof fetch = fetch): Promise<MissingWhy> {
  let r: Response;
  try {
    r = await get(new URL(STAMP, base), { cache: "no-store" });
  } catch {
    return "unreachable";
  }
  try {
    const now = r.ok ? ((await r.json()) as { commit?: unknown }).commit : null;
    return typeof now === "string" && now && own && now !== own ? "updated" : "unknown";
  } catch {
    return "unknown";
  }
}

export const missingWords: Record<MissingWhy, string> = {
  updated: "The site has been updated since you opened this page, and part of this view belongs to the older version.",
  unreachable: "Part of this view could not be downloaded, because the site can't be reached. Check your connection first.",
  unknown: "Part of this view could not be downloaded.",
};

/** Calls back each time code asked for later does not arrive, also where the view caught the failure and drew a plainer picture. */
export function onPartMissing(cb: () => void): () => void {
  const preload = () => cb();
  const reject = (e: PromiseRejectionEvent) => partMissing(String((e.reason as { message?: unknown })?.message ?? e.reason ?? "")) && cb();
  addEventListener("vite:preloadError", preload);
  addEventListener("unhandledrejection", reject);
  return () => {
    removeEventListener("vite:preloadError", preload);
    removeEventListener("unhandledrejection", reject);
  };
}
