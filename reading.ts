/** One column for the whole conversation: text, pictures, tables, code and the
 * message field share the left and the right edge. bb lets pictures and tables
 * run past the text on both sides, and then the eye cannot tell what belongs
 * to what. */

/** Room for about 95 letters in a line at the size below. */
const TEXT = "768px";
const HOME = '[data-testid="root-compose-compact-home"]';
/** bb's own column: the text plus its paddings, 24 on each side. */
const OUTER = "816px";
// `data-scroll-attached` would do too, but bb drops it while the user scrolls.
const COLUMN = 'main :is([style*="--md-content-w"], .chat-prompt-box).max-w-\\[760px\\]:not(' + HOME + ")";
// Not the one-line glimpse of a folded message.
const ANSWER = ":is([data-timeline-row-id], .ws-read) [data-markdown-preview]:not(.truncate > *)";
const WIDE = "[data-wide-block]";
const BOX = `${WIDE} > div.w-max.overflow-x-auto`;
const LINE = "color-mix(in oklab, var(--foreground) 11%, transparent)";

export const READING = `
${COLUMN} { max-width: ${OUTER}; --md-content-w: ${TEXT} !important; }
${ANSWER}, main :is(.chat-prompt-box, ${HOME}) [contenteditable="true"] { font-size: calc(var(--text-sm, 13px) * 1.15); }
${WIDE} { width: 100% !important; margin: 20px 0 !important; }

/* A page inside an answer brings no edge of its own: the frame says where it
 * begins and ends. bb sets the height of what is inside. */
${WIDE} > .group\\/inline-vis { box-sizing: content-box; padding: 16px; border-radius: 14px; box-shadow: inset 0 0 0 1px ${LINE}; }
${ANSWER} :is(img, video):not(a *, button *, .prompt-mention-pill *, [data-icon]) { border-radius: 12px; }

/* A table reads as rows, takes the whole column and scrolls inside its frame. */
${BOX} { width: 100% !important; min-width: 0 !important; max-width: 100%; margin: 0 !important; border-radius: 12px; background: color-mix(in oklab, var(--foreground) 3%, transparent); box-shadow: inset 0 0 0 1px ${LINE}; scrollbar-width: thin; }
${BOX} > table { width: 100%; border: 0; border-collapse: collapse; line-height: 1.5; }
${BOX} thead { background: color-mix(in oklab, var(--foreground) 5%, transparent); }
${BOX} :is(th, td) { border: 0; padding: 10px 14px; vertical-align: top; }
${BOX} th { padding-block: 8px; font-size: 13px; font-weight: 600; white-space: nowrap; color: color-mix(in oklab, var(--foreground) 80%, transparent); }
${BOX} tbody tr { border-top: 1px solid color-mix(in oklab, var(--foreground) 9%, transparent); }
${BOX} tbody tr:hover { background: color-mix(in oklab, var(--foreground) 4%, transparent); }
/* Digits of one width leave gaps inside a sentence: only number columns get them. */
${BOX} td:is([align="right"], [style*="right"]) { font-variant-numeric: tabular-nums; }
${BOX} td:first-child { font-weight: 500; }`;
