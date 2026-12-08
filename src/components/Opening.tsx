import { useEffect, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions } from "react-native";
import Animated, { FadeOut, ReduceMotion } from "react-native-reanimated";
import { useSession } from "../lib/session";
import { colors } from "../lib/theme";
import { AnimatedLogo, LOGO_MS } from "./Logo";

let over = false;
/** True once the opening has gone. The login page opened under it reads false. */
export const openingIsOver = () => over;

// Covers the app on a fresh start while fonts and the saved login load. Leaves when
// both the logo has played and the app is ready. A tap skips the rest of the logo.
export function Opening({ loaded }: { loaded: boolean }) {
  const { ready } = useSession();
  const { width } = useWindowDimensions();
  const [played, setPlayed] = useState(false);
  // A plain timer, not the animation's own "finished" call, so the app can never stay covered.
  useEffect(() => {
    const id = setTimeout(() => setPlayed(true), LOGO_MS + 150);
    return () => clearTimeout(id);
  }, []);
  const gone = played && loaded && ready;
  useEffect(() => {
    if (gone) over = true;
  }, [gone]);

  if (gone) return null;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.white }]} exiting={FadeOut.duration(250).reduceMotion(ReduceMotion.Never)}>
      <Pressable style={s.fill} onPress={() => setPlayed(true)} accessibilityLabel="LoreHub is opening. Tap to skip.">
        <AnimatedLogo width={Math.min(width * 0.6, 300)} />
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({ fill: { flex: 1, alignItems: "center", justifyContent: "center" } });
