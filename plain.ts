/** Markdown as one plain line, for a glimpse of an answer. */
export const plain = (text: string) =>
  text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/^\s*\|.*$/gm, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/[*`]|__/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Any text as the inside of a CSS string. */
export const cssText = (text: string) => text.replace(/["\\<\n\r\f]/g, (c) => `\\${c.codePointAt(0)!.toString(16)} `);
