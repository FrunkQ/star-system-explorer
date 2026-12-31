// A column of tools is one Tab stop (the toolbar pattern): Tab comes to the tool last used, the arrows, Home and End go
// along it, and the next Tab leaves it. So a tool added to the column puts no more presses in a keyboard user's way.

/** Keep only one of the buttons `of` names in the Tab order; what a tool opens inside the column is left as it is. */
export function oneStop(node: HTMLElement, of: string) {
  let stop: HTMLElement | null = null;
  const all = () => [...node.querySelectorAll<HTMLButtonElement>(of)].filter((b) => !b.disabled);
  const set = () => {
    const bs = all();
    if (!stop || !bs.includes(stop as HTMLButtonElement)) stop = bs[0] ?? null;
    for (const b of bs) if (b.tabIndex !== (b === stop ? 0 : -1)) b.tabIndex = b === stop ? 0 : -1;
  };
  const come = (e: FocusEvent) => {
    if (all().includes(e.target as HTMLButtonElement)) ((stop = e.target as HTMLElement), set());
  };
  const along = (e: KeyboardEvent) => {
    const bs = all();
    const i = bs.indexOf(e.target as HTMLButtonElement);
    if (i < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
    const to = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? bs.length - 1 : null;
    if (to === null) return;
    // The page's own arrows (step along the ruler, move the picture) are not meant here, at either end too.
    e.preventDefault();
    e.stopPropagation();
    bs[to]?.focus();
  };
  // Tools come and go with the level, the desk and what is chosen.
  const watch = new MutationObserver(set);
  watch.observe(node, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
  node.addEventListener("focusin", come);
  node.addEventListener("keydown", along);
  set();
  return {
    destroy() {
      watch.disconnect();
      node.removeEventListener("focusin", come);
      node.removeEventListener("keydown", along);
    },
  };
}
