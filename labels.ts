/** bb writes a project's label under the composer in pieces: a hidden
 * "Project: " and the visible name. Translation plugins (Ruteza Russian) join
 * the pieces into one sentence and put it all in the hidden one, so the name
 * vanishes. A name needs no translation: this says so in standard HTML. */
export function keepProjectNames(doc: Document) {
  const mark = () => {
    doc.querySelectorAll("[data-promptbox-full-label]:not([translate]), [data-promptbox-compact-label]:not([translate])").forEach((label) => {
      if (/^(Project|Проект): /.test(label.parentElement?.querySelector(":scope > .sr-only")?.textContent ?? ""))
        label.setAttribute("translate", "no");
    });
  };
  mark();
  const observer = new MutationObserver(mark);
  observer.observe(doc.body, { subtree: true, childList: true });
  return () => observer.disconnect();
}

/** bb's own card with the open chat's agents, by its label in bb's language. */
export const CHILDREN_CARD = 'section:is([aria-label="Child threads"], [aria-label="Дочерние чаты"])';
