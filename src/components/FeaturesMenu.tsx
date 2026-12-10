import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeInUp } from "react-native-reanimated";
import { ORIENTATIONS } from "../lib/screen";
import { colors, fonts, houseEasing, radius, shadow } from "../lib/theme";

export type Feature = {
  icon: React.ComponentProps<typeof Ionicons>["name"]; // never "apps", that's the menu button
  label: string;
  on?: boolean; // leave out for a choice that is never "off" (Swipe / Scroll)
  disabled?: boolean;
  // A second button joined under the icon in one capsule. It opens something on the
  // page, so the tap also closes the menu.
  sub?: { icon: Feature["icon"]; label: string; onPress: () => void };
  closes?: boolean; // the tap also closes the menu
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

  const press = (f: Feature) => {
    if (f.closes) setAt(null);
    f.onPress();
  };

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
          <Animated.View entering={FadeInUp.duration(240).easing(houseEasing)} style={[s.menu, night && s.menuNight, at, { maxHeight: win.height - at.top - 20 }]}>
            {/* Scrolls on a sideways phone, where the list is taller than the screen. */}
            <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.list} showsVerticalScrollIndicator={false}>
              {features.map((f) => (
                <View key={f.label} style={[s.item, f.disabled && { opacity: 0.45 }]}>
                  <View style={f.sub && [s.capsule, night && s.capsuleNight]}>
                    <Pressable
                      onPress={() => press(f)}
                      disabled={f.disabled}
                      accessibilityRole={f.on === undefined ? "button" : "switch"}
                      accessibilityLabel={f.disabled ? `${f.label}, not available` : f.label}
                      accessibilityState={{ checked: f.on, disabled: !!f.disabled }}
                      style={({ pressed }) => [s.round, s.icon, night && s.roundNight, f.on && s.on, f.sub && s.inCapsule, pressed && s.pressed]}
                    >
                      <Ionicons name={f.icon} size={22} color={f.on ? colors.white : ink} />
                    </Pressable>
                    {f.sub && (
                      <Pressable
                        onPress={() => {
                          setAt(null);
                          f.sub?.onPress();
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={f.sub.label}
                        style={({ pressed }) => [s.inCapsule, s.sub, pressed && s.pressed]}
                      >
                        <Ionicons name={f.sub.icon} size={21} color={ink} />
                      </Pressable>
                    )}
                  </View>
                  {/* Tappable like the icon; a screen reader already has the icon. */}
                  <Text
                    onPress={f.disabled ? undefined : () => press(f)}
                    accessible={false}
                    importantForAccessibility="no"
                    style={[s.label, { color: night ? colors.nightInk : colors.ink }]}
                  >
                    {f.label}
                  </Text>
                  {f.disabled && <Text style={[s.note, night && { color: colors.nightInk }]}>Not available</Text>}
                </View>
              ))}
            </ScrollView>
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
  pressed: { transform: [{ scale: 0.94 }] },
  capsule: { borderRadius: radius.pill, borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.primarySoft },
  capsuleNight: { backgroundColor: "#24244a" },
  inCapsule: { width: 44, height: 44, borderWidth: 0 }, // the capsule's border makes it 48, like the other icons
  sub: { alignItems: "center", justifyContent: "center" },
  on: { backgroundColor: colors.primary, borderColor: colors.primary },
  scrim: { backgroundColor: "rgba(22,22,58,0.12)" },
  menu: {
    position: "absolute", width: 96, borderRadius: radius.lg,
    backgroundColor: colors.white, borderWidth: 1.5, borderColor: "#c9caf9", ...shadow,
  },
  list: { paddingVertical: 14, paddingHorizontal: 6, gap: 14 },
  menuNight: { backgroundColor: colors.nightCard, borderColor: "#3a3a7a" },
  item: { alignItems: "center", gap: 5 },
  label: { fontFamily: fonts.bodyBold, fontSize: 11, textAlign: "center" },
  note: { fontFamily: fonts.body, fontSize: 10, color: colors.inkSoft, textAlign: "center" },
});
