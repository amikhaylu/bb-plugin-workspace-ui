import { useEffect } from "react";
import type { Material } from "./material";

/** How the conversation itself looks. Only colours, sizes and spacing of what
 * bb draws; if bb renames these hooks the rules match nothing. */
const icon = (path: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'>${path}</svg>`)}")`;
const TERMINAL = icon("<path d='m5 8 4 4-4 4M12 17h7'/>");
const FILE = icon("<path d='M14 3H6v18h12V7zM14 3v4h4'/>");

// No :has() here: it is checked again on every word an agent streams.
const PANE = "main [data-split-pane-id]";
const DOCK = "main [data-scroll-footer] > .shrink-0.bg-background";
const ANSWER = '[data-message-column="assistant"] [data-markdown-preview]';
const MINE = '[data-message-column=""] .rounded-xl.bg-surface-recessed';
const FOOT = "main :is([data-follow-up-composer-footer], [data-new-thread-footer])";
const FOOT_LEFT = "main [data-follow-up-composer-footer] > div:first-child > div";
const STEP = "[data-timeline-items] > [data-timeline-row-id] > div > .group\\/timeline-row > button";

/* One backdrop for the pane, the composer's dock and the fades: a clean sheet
 * with the project's light rising from behind the composer, and a trace of it in
 * the far corner. It is fixed to the window, so the pieces meet without a seam
 * and the dock can stay solid. No pattern: anything drawn under text distracts. */
const SHEET = `
  background-color: var(--ws-paper) !important;
  background-image:
    radial-gradient(46vw 34vh at 60vw 106vh, color-mix(in oklab, var(--ws-light) var(--ws-glow), transparent), transparent),
    radial-gradient(70vw 58vh at 88vw 112vh, color-mix(in oklab, var(--ws-warm) var(--ws-glow), transparent), transparent 88%),
    radial-gradient(64vw 52vh at 26vw 114vh, color-mix(in oklab, var(--ws-cool) var(--ws-glow), transparent), transparent 88%),
    radial-gradient(40vw 36vh at 100vw 0, color-mix(in oklab, var(--ws-light) calc(14% * var(--ws-back-k, 1)), transparent), transparent) !important;
  background-size: auto !important;
  background-attachment: fixed !important;`;

const CHAT = `
main {
  --ws-light: oklch(from var(--ws-back, var(--ws-tint)) clamp(.4, l, .66) c h);
  --ws-paper: color-mix(in oklab, var(--ws-light) calc(2% * var(--ws-back-k, 1)), var(--background));
  --ws-warm: oklch(from var(--ws-light) l c calc(h + 45 * var(--ws-back-turn, 1)));
  --ws-cool: oklch(from var(--ws-light) l c calc(h - 45 * var(--ws-back-turn, 1)));
  --ws-glow: calc(30% * var(--ws-back-k, 1));
  --ws-ink: color-mix(in oklab, var(--ws-tint) 82%, black);
  --ws-quiet: color-mix(in oklab, var(--foreground) 80%, var(--background));
  --ws-chip: color-mix(in oklab, var(--foreground) 5%, var(--background));
  --ws-edge: color-mix(in oklab, var(--foreground) 13%, transparent);
  --ws-mine: var(--ws-tint);
  --ws-label: color-mix(in oklab, var(--foreground) 88%, var(--background));
  --ws-pill: color-mix(in oklab, var(--background) 74%, transparent);
  --ws-pill-on: var(--background);
  --ws-rim: color-mix(in oklab, var(--foreground) 12%, transparent);
  --ws-warn: #a63c06;
}
.dark main { --ws-ink: color-mix(in oklab, var(--ws-tint) 45%, white); --ws-mine: color-mix(in oklab, var(--ws-tint) 84%, black); --ws-glow: calc(34% * var(--ws-back-k, 1)); --ws-pill: color-mix(in oklab, color-mix(in oklab, white 11%, var(--background)) 80%, transparent); --ws-pill-on: color-mix(in oklab, white 18%, var(--background)); --ws-warn: #ffa26b; }
${PANE} { ${SHEET} border-radius: 12px; box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--foreground) 8%, transparent); }
${DOCK} { ${SHEET} border-radius: 0 0 12px 12px !important; }
${PANE} [data-overflow-fade="above"] { ${SHEET} }
${DOCK} [data-overflow-fade="above"] { mask-image: linear-gradient(transparent, black); }
${PANE} [data-testid="title-bar-scroll-fade"] > [data-overflow-fade="above"] { mask-image: linear-gradient(black, transparent); }

/* The user's own words: the project's colour. */
${MINE} { background: var(--ws-mine); border-color: transparent; border-radius: 18px 18px 6px 18px; }
${MINE}, ${MINE} :is([data-markdown-preview], p, li, a, strong, em, h1, h2, h3, h4, blockquote, code, span, td, th, svg, button):not([data-ws-folder] *) { color: #fff; }
${MINE} li::marker { color: #fff; }
${MINE} :is(code, .prompt-mention-pill, .overflow-hidden.border) { background: rgb(0 0 0 / .2); border-color: rgb(255 255 255 / .25); }

/* Answers: headings that can be found, room between thoughts. */
${ANSWER} { line-height: 1.68; }
${ANSWER} > :is(p, ul, ol) { margin-bottom: .8em; }
${ANSWER} > :last-child { margin-bottom: 0; }
${ANSWER} li { margin-bottom: .35em; }
${ANSWER} ul > li::marker { color: var(--ws-ink); }
${ANSWER} :is(h1, h2) { font-size: 1.28em; line-height: 1.3; font-weight: 650; margin: 1.25em 0 .5em; }
${ANSWER} :is(h3, h4) { font-size: 1.1em; line-height: 1.35; font-weight: 650; margin: 1.15em 0 .4em; }
${ANSWER} > :first-child { margin-top: 0; }
${ANSWER} div.my-2.overflow-hidden.bg-surface-recessed { border-radius: 12px; margin-block: 14px; background: var(--ws-chip); border-color: var(--ws-edge); }
${ANSWER} div.my-2.overflow-hidden.bg-surface-recessed > :first-child { padding: 8px 10px 0 14px; }
${ANSWER} div.my-2.overflow-hidden.bg-surface-recessed pre { padding-inline: 14px; }
${ANSWER} a[href^="file:"] { padding: 2px 8px 2px 6px; border-radius: 7px; background: var(--ws-chip); box-shadow: inset 0 0 0 1px var(--ws-edge); font-weight: 550; text-decoration: none; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
${ANSWER} a[href^="file:"]:hover { box-shadow: inset 0 0 0 1px var(--ws-ink); }
${ANSWER} a[href^="file:"]::before { content: ""; display: inline-block; width: 1em; height: 1em; margin-right: 4px; vertical-align: -.14em; background: var(--ws-ink); mask: ${FILE} center / contain no-repeat; }
${ANSWER} a[href^="file:"] [data-icon="ExternalLink"] { display: none; }

/* The line above what is not read yet. */
[data-timeline-row-list] .text-timeline-accent { color: var(--ws-ink); }

/* What the agent did along the way: small chips, an error stands out. */
${STEP} { width: fit-content; max-width: calc(100% - 16px); margin-inline: 8px; height: 28px; padding: 0 9px 0 10px; border-radius: 99px; background: var(--ws-chip); box-shadow: inset 0 0 0 1px var(--ws-edge); }
${STEP}:hover { background: color-mix(in oklab, var(--foreground) 10%, var(--background)); }
/* bb sets the label on a text baseline and keeps an unseen arrow after it:
 * both leave the chip lopsided. */
${STEP} > span { display: flex; align-items: center; }
[data-timeline-items] > [data-timeline-row-id] > div > .group\\/timeline-row { padding-block: 1px 5px; }
${STEP} > svg:last-child { opacity: 1; color: var(--ws-quiet); }
${STEP} > span > .opacity-40 { opacity: 1; }
/* Steps inside an opened chip start under its words. */
[data-timeline-row-id] ${STEP} { margin-left: 30px; max-width: calc(100% - 38px); }
/* What an agent said hangs under its chip: the line from the chip's icon, the
 * words from the chip's words. */
[data-timeline-items] [role="button"] > .relative.my-1.pl-3 { margin-left: 10px; }
${STEP} :is(span, a) { font-size: 12.5px; }
${STEP} :is(.text-subtle-foreground, .text-muted-foreground) { color: var(--ws-quiet); }
${STEP}.text-subtle-foreground > span > span::before { content: ""; width: 14px; height: 14px; flex: none; background: var(--ws-quiet); mask: ${TERMINAL} center / contain no-repeat; }
${STEP} .font-mono.opacity-75.ml-px { font-family: inherit; font-weight: 600; opacity: 1; color: #b3261e; }
.dark ${STEP} .font-mono.opacity-75.ml-px { color: #ff9c93; }

/* The row under the composer: every control on its own piece of glass. */
${FOOT} { padding-inline: 2px; margin-top: 8px; }
${FOOT}.max-h-6 { max-height: 28px; min-height: 28px; }
${FOOT} > div, ${FOOT_LEFT} { gap: 6px; padding-right: 0; }
:is(${FOOT_LEFT}, ${FOOT} > div:last-child, [data-new-thread-footer] > div:first-child) > :is(button, div) {
  flex: 0 1 auto; height: 28px; min-width: 28px; margin: 0; padding: 0 10px; border-radius: 99px;
  color: var(--ws-label); background: var(--ws-pill); backdrop-filter: blur(14px) saturate(1.4);
  box-shadow: inset 0 0 0 1px var(--ws-rim), 0 3px 10px -6px rgb(0 0 0 / .3);
}
:is(${FOOT_LEFT}, ${FOOT} > div:last-child, [data-new-thread-footer] > div:first-child) > button:hover { background: var(--ws-pill-on); }
${FOOT} [data-option-display] { color: inherit; }
${FOOT} > div:last-child > button.text-warning-text { color: var(--ws-warn); }
${FOOT} button svg { color: inherit; }
:is(${FOOT_LEFT} > button.shrink-0, ${FOOT} > div:last-child > button.size-8) { flex: none; width: 28px; padding: 0; justify-content: center; }
/* Its own buttons, a step quieter. */
main [data-promptbox-action-row] [data-promptbox-standard-actions] :is(button[aria-haspopup], span > button) { border-radius: 99px; background: color-mix(in oklab, var(--foreground) 6%, transparent); color: var(--ws-label); }
main [data-promptbox-action-row] [data-promptbox-standard-actions] > button.whitespace-nowrap:not(.rounded-md.text-sm) { padding-inline: 10px 8px; }
main [data-promptbox-action-row] [data-promptbox-standard-actions] :is(button[aria-haspopup], span > button):hover { background: color-mix(in oklab, var(--foreground) 12%, transparent); }

/* The composer wears the project's colour too, a little. */
main [data-promptbox] { border-radius: 16px; border-color: color-mix(in oklab, var(--ws-tint) 48%, transparent) !important; }
main [data-promptbox]:focus-within { border-color: color-mix(in oklab, var(--ws-tint) 85%, transparent) !important; }
main [data-promptbox-send-menu], main [data-promptbox] [data-promptbox-submit-action]:last-child { border-radius: 99px; }
main [data-promptbox-send-menu] > :first-child { border-radius: 99px 0 0 99px; }
main [data-promptbox-send-menu] > :last-child { border-radius: 0 99px 99px 0; }
main [data-promptbox-send-menu] { overflow: hidden; }
main [data-promptbox] [data-promptbox-submit-action]:not(:disabled) { background: var(--ws-tint); color: #fff; }
@media (prefers-reduced-transparency: reduce) {
  main { --ws-pill: var(--background); }
  :is(${FOOT_LEFT}, ${FOOT} > div:last-child, [data-new-thread-footer] > div:first-child) > :is(button, div) { backdrop-filter: none; }
}`;

/** In the quiet window the page is clean, the user's words lie on a pale piece
 * of the project's colour, and the row under the composer has no shadows. */
const QUIET = `
main {
  --ws-paper: color-mix(in oklab, var(--ws-light) calc(2.4% * (var(--ws-back-own, 1) - 1) * var(--ws-back-k, 1)), var(--background));
  --ws-mine: color-mix(in oklab, var(--ws-tint) 13%, var(--background));
  --ws-pill: color-mix(in oklab, var(--foreground) 5%, transparent);
  --ws-pill-on: color-mix(in oklab, var(--foreground) 10%, transparent);
}
.dark main { --ws-mine: color-mix(in oklab, var(--ws-tint) 30%, var(--background)); --ws-pill: color-mix(in oklab, var(--foreground) 9%, transparent); --ws-pill-on: color-mix(in oklab, var(--foreground) 15%, transparent); }
${PANE}, ${DOCK}, ${PANE} [data-overflow-fade="above"] { background-image: none !important; }
${PANE} { box-shadow: none; }
${MINE}, ${MINE} :is([data-markdown-preview], p, li, a, strong, em, h1, h2, h3, h4, blockquote, code, span, td, th, svg, button):not([data-ws-folder] *) { color: var(--foreground); }
${MINE} li::marker { color: var(--ws-ink); }
${MINE} :is(code, .prompt-mention-pill, .overflow-hidden.border) { background: color-mix(in oklab, var(--foreground) 8%, transparent); border-color: color-mix(in oklab, var(--foreground) 14%, transparent); }
${STEP} { box-shadow: none; }
main [data-promptbox] { border-color: color-mix(in oklab, var(--foreground) 13%, transparent) !important; }
main [data-promptbox]:focus-within { border-color: color-mix(in oklab, var(--foreground) 32%, transparent) !important; }
:is(${FOOT_LEFT}, ${FOOT} > div:last-child, [data-new-thread-footer] > div:first-child) > :is(button, div) { box-shadow: none; backdrop-filter: none; border-radius: 9px; }`;

export function useChatLook(on: boolean, material: Material) {
  useEffect(() => {
    if (!on) return;
    const style = document.createElement("style");
    style.dataset.workspacesChat = "";
    style.textContent = material === "glass" ? CHAT : CHAT + QUIET;
    document.head.append(style);
    return () => style.remove();
  }, [on, material]);
}
