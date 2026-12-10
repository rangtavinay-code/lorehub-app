// Same tokens as the website (see design.md at the repo root).
import { Easing } from "react-native-reanimated";

export const colors = {
  primary: "#5352ed",
  primaryDeep: "#3b3ad1",
  primarySoft: "#e9eaff",
  primarySofter: "#f4f5ff",
  ink: "#16163a",
  inkSoft: "#555577",
  line: "#dcdeff",
  cream: "#fffaf3",
  sun: "#ffd452",
  coral: "#ff6b6b",
  mint: "#6fd3a4",
  done: "#1f9d63", // finished chapters; mint is too light on white
  white: "#ffffff",
  night: "#111127",
  nightCard: "#1c1c3a",
  nightInk: "#e6e6f5",
};

// Display font: the website uses Helvetica Now Display (paid licence). Until an app
// licence is bought, undefined = the phone's system font (San Francisco / Roboto),
// which looks very close. Swap to "HelveticaNow" here once the TTF is licensed.
export const fonts = {
  display: undefined as string | undefined,
  body: "OpenSauce",
  bodyBold: "OpenSauceBlack",
};

export const radius = { pill: 999, sm: 8, md: 14, lg: 20, xl: 28 };

// Website shadow: purple-tinted lift, never neutral black.
export const shadow = {
  shadowColor: colors.primary,
  shadowOpacity: 0.25,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 10 },
  elevation: 6,
};

// House easing curve from the website: cubic-bezier(0.22, 1, 0.36, 1).
export const houseEasing = Easing.bezier(0.22, 1, 0.36, 1);
