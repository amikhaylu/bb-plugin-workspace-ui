/** bb writes a project's label under the composer in pieces: a hidden
 * "Project: " and the visible name. Translation plugins (Ruteza Russian) join
 * the pieces into one sentence and put it all in the hidden one, so the name
 * vanishes. A name needs no translation: this says so in standard HTML. */
const LABEL = "[data-promptbox-full-label]:not([translate]), [data-promptbox-compact-label]:not([translate])";
export function keepProjectNames(doc: Document) {
  const mark = (root: ParentNode) => {
    root.querySelectorAll(LABEL).forEach((label) => {
      if (/^(Project|Проект): /.test(label.parentElement?.querySelector(":scope > .sr-only")?.textContent ?? ""))
        label.setAttribute("translate", "no");
    });
  };
  mark(doc);
  // An answer being written changes the page many times a second: only what has
  // come is looked at.
  const observer = new MutationObserver((changes) => {
    for (const { target, addedNodes } of changes) {
      const box = target instanceof Element && target.closest("form,[data-promptbox]");
      if (box) mark(box);
      else for (const node of Array.from(addedNodes)) if (node instanceof Element) mark(node.matches(LABEL) ? node.parentElement! : node);
    }
  });
  observer.observe(doc.body, { subtree: true, childList: true });
  return () => observer.disconnect();
}

/** bb's own card with the open chat's agents. Known by the button in it: its
 * label is another one in every language. */
export const CHILDREN_CARD = "section:has(#thread-prompt-banner-child-threads-toggle)";
