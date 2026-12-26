/** What the window is made of. "air" is quiet: one column on a pale sheet, no
 * plates around lines. "glass" puts everything on plates over the project's
 * colour. "plain" leaves bb's own surfaces alone. */
import { useStored } from "./store";

export type Material = "air" | "glass" | "plain";
export const MATERIALS: readonly Material[] = ["air", "glass", "plain"];

export function useMaterial(): [Material, (next: Material) => void] {
  // Before 1.1 there was only glass, on or off: whoever turned it off keeps bb's look.
  const [glass] = useStored("glass", true);
  const [kept, set] = useStored<Material | null>("material", null);
  return [kept && MATERIALS.includes(kept) ? kept : glass ? "air" : "plain", set];
}
