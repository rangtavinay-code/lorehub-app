import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Every Modal needs this: on iPhone a Modal is portrait-only by default and would
// turn the whole app upright when it opens.
export const ORIENTATIONS: ("portrait" | "landscape")[] = ["portrait", "landscape"];

export function useScreen() {
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return { win, insets, landscape: win.width > win.height, width: win.width - insets.left - insets.right }; // width: clear of the notch
}
