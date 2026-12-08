import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeInUp } from "react-native-reanimated";
import { ORIENTATIONS } from "../lib/screen";
import { colors, fonts, houseEasing, radius, shadow } from "../lib/theme";

export type Feature = {
  icon: React.ComponentProps<typeof Ionicons>["name"]; // never "apps", that's the menu button
  label: string;
  on?: boolean; // leave out for a choice that is never "off" (Swipe / Scroll)
  disabled?: boolean;
  onPress: () => void;
};

// Reader's top-right button: opens a small column of feature icons under it.
// To add a feature, add one item to the list the reader passes in.
export function FeaturesMenu({ features, night }: { features: Feature[]; night: boolean }) {
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const btn = useRef<React.ComponentRef<typeof View>>(null);
  const win = useWindowDimensions();
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the phone turned, so the measured place is wrong
  useEffect(() => setAt(null), [win.width]);
  const ink = night ? colors.nightInk : colors.primaryDeep;

  // A Modal placed by measuring, like the speed menu: Android can't tap a child
  // drawn outside its parent's box.
  const open = () => btn.current?.measureInWindow((x, y, w, h) => setAt({ top: y + h + 8, right: win.width - (x + w) }));

  return (
    <>
      <Pressable
        ref={btn}
        onPress={open}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel="Features"
        accessibilityState={{ expanded: !!at }}
        style={({ pressed }) => [s.round, s.btn, night && s.roundNight, (pressed || at) && { borderColor: colors.primary }]}
      >
        <Ionicons name="apps" size={19} color={ink} />
      </Pressable>

      <Modal visible={!!at} transparent animationType="none" onRequestClose={() => setAt(null)} statusBarTranslucent supportedOrientations={ORIENTATIONS}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setAt(null)} accessibilityLabel="Close features">
          <Animated.View entering={FadeIn.duration(180)} style={[StyleSheet.absoluteFill, s.scrim]} />
        </Pressable>
        {at && (
          <Animated.View entering={FadeInUp.duration(240).easing(houseEasing)} style={[s.menu, night && s.menuNight, at]}>
            {features.map((f) => (
              <Pressable
                key={f.label}
                onPress={f.onPress}
                disabled={f.disabled}
                accessibilityRole={f.on === undefined ? "button" : "switch"}
                accessibilityLabel={f.disabled ? `${f.label}, not available` : f.label}
                accessibilityState={{ checked: f.on, disabled: !!f.disabled }}
                style={({ pressed }) => [s.item, f.disabled && { opacity: 0.45 }, pressed && { transform: [{ scale: 0.94 }] }]}
              >
                <View style={[s.round, s.icon, night && s.roundNight, f.on && s.on]}>
                  <Ionicons name={f.icon} size={22} color={f.on ? colors.white : ink} />
                </View>
                <Text style={[s.label, { color: night ? colors.nightInk : colors.ink }]}>{f.label}</Text>
                {f.disabled && <Text style={[s.note, night && { color: colors.nightInk }]}>Not available</Text>}
              </Pressable>
            ))}
          </Animated.View>
        )}
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  round: { alignItems: "center", justifyContent: "center", borderRadius: radius.pill, borderWidth: 2, borderColor: "#c9caf9", backgroundColor: colors.white },
  roundNight: { borderColor: "#3a3a7a", backgroundColor: "#24244a" },
  btn: { width: 42, height: 42, shadowColor: colors.primary, shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  icon: { width: 48, height: 48 },
  on: { backgroundColor: colors.primary, borderColor: colors.primary },
  scrim: { backgroundColor: "rgba(22,22,58,0.12)" },
  menu: {
    position: "absolute", width: 96, paddingVertical: 14, paddingHorizontal: 6, gap: 14, borderRadius: radius.lg,
    backgroundColor: colors.white, borderWidth: 1.5, borderColor: "#c9caf9", ...shadow,
  },
  menuNight: { backgroundColor: colors.nightCard, borderColor: "#3a3a7a" },
  item: { alignItems: "center", gap: 5 },
  label: { fontFamily: fonts.bodyBold, fontSize: 11, textAlign: "center" },
  note: { fontFamily: fonts.body, fontSize: 10, color: colors.inkSoft, textAlign: "center" },
});
