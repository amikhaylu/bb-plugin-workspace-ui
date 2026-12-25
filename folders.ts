import { tr } from "./lang";
import type { FileAsk } from "./reveal";

type Reveal = (ask: FileAsk) => Promise<{ ok: boolean }>;
type Spot = { after: Element; path: string; attachedTo: string | null; kind: "bar" | "link" | "media" };

const ICONS = {
  folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h3.6a2 2 0 0 1 1.5.7l1 1.1a2 2 0 0 0 1.5.7h5.4A2.5 2.5 0 0 1 21 10v6.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z"/>',
  ok: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  no: '<path d="m6.5 6.5 11 11m0-11-11 11"/>',
};
const svg = (name: keyof typeof ICONS) =>
  `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
const TITLE = "Показать в папке";
const LOOK = "display:inline-flex;align-items:center;justify-content:center;flex:none;padding:0;border:0;border-radius:6px;background:transparent;color:inherit;cursor:pointer;";

function spots(doc: Document): Spot[] {
  const found: Spot[] = [];
  // An open file: its header names the path in a left-truncated button.
  doc.querySelectorAll('button:has(> span[dir="rtl"])').forEach((name) => {
    const path = (name.textContent ?? "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
    const buttons = Array.from(name.parentElement?.children ?? []).filter((e) => e.tagName === "BUTTON" && !e.hasAttribute("data-ws-folder"));
    if (path && buttons.length > 1) found.push({ after: buttons.at(-1)!, path, attachedTo: null, kind: "bar" });
  });
  // A link to a file in a message.
  doc.querySelectorAll<HTMLAnchorElement>('main a[href^="file:"]').forEach((link) => {
    if (link.closest("[contenteditable=true]")) return;
    try {
      found.push({ after: link, path: decodeURIComponent(new URL(link.href).pathname), attachedTo: null, kind: "link" });
    } catch {
      // A malformed link gets no button.
    }
  });
  // An attached picture or video.
  doc.querySelectorAll('main button :is(img, video)[src*="/attachments/content?"]').forEach((media) => {
    const url = new URL(media.getAttribute("src")!, doc.baseURI);
    const project = /\/projects\/([^/]+)\/attachments\//.exec(url.pathname)?.[1];
    const path = url.searchParams.get("path");
    const button = media.closest("button");
    if (project && path && button) found.push({ after: button, path, attachedTo: project, kind: "media" });
  });
  return found;
}

/** Puts a "show in folder" button next to every file the app shows: in an open
 * file's header, after file links, and under attached pictures and videos.
 * The media player has one of its own. */
export function showFolders(doc: Document, reveal: Reveal) {
  const owned = new Map<Element, HTMLButtonElement>();
  const make = (spot: Spot) => {
    const button = doc.createElement("button");
    button.type = "button";
    button.setAttribute("data-ws-folder", spot.kind);
    button.setAttribute("translate", "no");
    if (spot.kind === "bar") button.className = spot.after.className;
    else button.style.cssText = LOOK + (spot.kind === "link" ? "width:20px;height:20px;margin-left:2px;vertical-align:-0.3em;" : "width:24px;height:24px;align-self:flex-end;");
    const say = (icon: keyof typeof ICONS, words: string) => {
      button.innerHTML = svg(icon);
      button.title = words;
      button.setAttribute("aria-label", words);
    };
    say("folder", tr(TITLE));
    button.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const threadId = /\/threads\/([^/]+)/.exec(doc.location.pathname)?.[1] ?? null;
      void reveal({ path: button.dataset.path!, threadId, attachedTo: button.dataset.attachedTo ?? null })
        .then(({ ok }) => ok, () => false)
        .then((ok) => {
          say(ok ? "ok" : "no", ok ? tr("Папка открыта") : tr("Файл не найден на этом компьютере"));
          setTimeout(() => say("folder", tr(TITLE)), 2000);
        });
    });
    return button;
  };
  const place = () => {
    const live = new Set<Element>();
    for (const spot of spots(doc)) {
      live.add(spot.after);
      let button = owned.get(spot.after);
      if (!button) owned.set(spot.after, (button = make(spot)));
      if (button.dataset.path !== spot.path) button.dataset.path = spot.path;
      if (spot.attachedTo && button.dataset.attachedTo !== spot.attachedTo) button.dataset.attachedTo = spot.attachedTo;
      if (button.parentElement !== spot.after.parentElement) spot.after.after(button);
    }
    for (const [anchor, button] of owned)
      if (!live.has(anchor)) {
        button.remove();
        owned.delete(anchor);
      }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A streaming answer changes the page many times a second: once per pause is enough.
  const observer = new MutationObserver(() => {
    timer ??= setTimeout(() => {
      timer = undefined;
      place();
    }, 150);
  });
  place();
  observer.observe(doc.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["href", "src"] });
  return () => {
    observer.disconnect();
    clearTimeout(timer);
    for (const button of owned.values()) button.remove();
    owned.clear();
  };
}
