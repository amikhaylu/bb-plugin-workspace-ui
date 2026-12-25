/** "claude-opus-5-6" → "Opus 5.6", "gpt-6.3-astra" → "GPT-6.3 Astra". */
export function modelName(id: string): string {
  const last = id.slice(id.lastIndexOf("/") + 1).replace(/\[.*\]$/, "").replace(/-\d{8}$/, "");
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const claude = /^claude-([a-z]+)-(\d+(?:-\d+)*)$/.exec(last);
  if (claude) return `${cap(claude[1]!)} ${claude[2]!.replaceAll("-", ".")}`;
  const gpt = /^gpt-([^-]+)(?:-(.+))?$/.exec(last);
  if (gpt) return `GPT-${gpt[1]}${gpt[2] ? ` ${gpt[2].split("-").map(cap).join(" ")}` : ""}`;
  // Others carry a tail of build details; the full id is in the tooltip.
  return cap(last.split("-").slice(0, 2).join(" "));
}
