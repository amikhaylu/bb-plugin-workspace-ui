import { useEffect } from "react";

/** Digits are left out: Onest's "1" stands crooked, so they come from Inter,
 * the next font in the list and bb's own. */
const RANGE = {
  cyrillic: "U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116",
  latin:
    "U+0000-002F, U+003A-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
};
export type GetFont = () => Promise<Record<keyof typeof RANGE, string>>;
let loading: Promise<void> | null = null;

function load(get: GetFont) {
  if (loading || typeof FontFace === "undefined") return;
  loading = get().then(async (data) => {
    for (const set of ["cyrillic", "latin"] as const) {
      const bytes = Uint8Array.from(atob(data[set]), (c) => c.charCodeAt(0));
      const face = new FontFace("Workspaces Onest", bytes, { weight: "100 900", unicodeRange: RANGE[set] });
      (document.fonts as unknown as Set<FontFace>).add(await face.load());
    }
  });
  // A failed read may be tried again; until then bb's own font shows.
  loading.catch(() => (loading = null));
}

/** Onest for the whole app. bb takes its interface font from one variable; the
 * file travels with the plugin, so nothing is fetched from the internet. */
export function useOnest(get: GetFont, on: boolean) {
  useEffect(() => {
    if (!on) return;
    load(get);
    const root = document.documentElement.style;
    root.setProperty("--font-sans", '"Workspaces Onest", "Inter Variable", Inter, sans-serif');
    return () => {
      root.removeProperty("--font-sans");
    };
  }, [get, on]);
}
