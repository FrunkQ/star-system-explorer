// A walk step's control on the page (GW1): by role and words, as a person would find it, or by a CSS selector. Only
// controls that are drawn count, so a step never points at something hidden.
import { nameMatches, type GuideTarget } from "../../../ui-contract/src/index.ts";

const ROLE_CSS: Record<string, string> = {
  button: 'button, [role="button"], summary',
  tab: '[role="tab"]',
  link: "a[href]",
  radio: '[role="radio"], input[type="radio"]',
  option: '[role="option"], option',
  menuitem: '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]',
  select: "select",
  input: "input, textarea",
  region: "section, [role='region'], [role='group'], dialog",
  any: "*",
};

/** The words a control goes by: its aria-label, what aria-labelledby names, else its text (or a select's chosen option). */
export function accessibleName(el: Element): string {
  const label = el.getAttribute("aria-label");
  if (label) return label;
  const by = el.getAttribute("aria-labelledby");
  if (by) {
    const words = by
      .split(/\s+/)
      .map((id) => el.ownerDocument.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim();
    if (words) return words;
  }
  if (el instanceof HTMLInputElement && el.labels?.length) return el.labels[0]!.textContent ?? "";
  return (el.textContent ?? "").trim() || el.getAttribute("title") || "";
}

/** Drawn: it has a box, and is not in a closed dialog or under `hidden`/`inert`. */
export function drawn(el: Element): boolean {
  if (!el.getClientRects().length) return false;
  if (el.closest("[hidden], [inert]")) return false;
  const dlg = el.closest("dialog");
  return !dlg || dlg.open;
}

/** The first drawn control that matches the step's target, or null. */
export function findTarget(t: GuideTarget, root: ParentNode = document): HTMLElement | null {
  const scope = t.within ? root.querySelector(t.within) : root;
  if (!scope) return null;
  let all: HTMLElement[];
  try {
    all = [...scope.querySelectorAll<HTMLElement>(t.css ?? ROLE_CSS[t.role ?? "button"] ?? ROLE_CSS.button!)].filter(drawn);
  } catch {
    return null;
  }
  if (!t.name) return all[0] ?? null;
  return all.find((e) => nameMatches(t.name!, accessibleName(e))) ?? null;
}

/** Is an element matching `css` drawn on the page. */
export function shows(css: string, root: ParentNode = document): boolean {
  try {
    return [...root.querySelectorAll(css)].some(drawn);
  } catch {
    return false;
  }
}

/** The panel an element scrolls in (the body card on a wide screen), or null where only the page itself scrolls. */
export function panelOf(el: Element): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  return null;
}
