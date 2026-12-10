import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { LOOK_COLORS, LOOK_MAX, LOOK_MIN, rgba, type Ink, type ReadAlongLook } from "../lib/progress";
import { colors, fonts, houseEasing, radius, shadow } from "../lib/theme";
import { Slider } from "./Slider";

// Read along colours, one thin row so the page stays visible: what lights up and a dot
// for each colour. Tapping a dot swaps the row for that colour's choices and intensity.
type Props = { look: ReadAlongLook; night: boolean; onChange: (look: ReadAlongLook) => void; onClose: () => void };
export function ReadAlongBar({ look, night, onChange, onClose }: Props) {
  const [editing, setEditing] = useState<"word" | "line" | null>(null);
  const narrow = useWindowDimensions().width < 360;
  const ink = night ? colors.nightInk : colors.ink;
  const btnInk = night ? colors.nightInk : colors.primaryDeep;
  const key = editing === "line" ? "lineInk" : "wordInk";
  const value = look[key];
  const setInk = (next: Ink) => onChange({ ...look, [key]: next });

  return (
    <Animated.View entering={FadeInDown.duration(240).easing(houseEasing)} style={[s.bar, night && s.barNight]}>
      {editing ? (
        <Animated.View key="edit" entering={FadeIn.duration(160)} style={s.row}>
          <Pressable
            onPress={() => setEditing(null)}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={`Back from ${editing} colour`}
            style={({ pressed }) => [s.round, { marginRight: 6 }, night && s.roundNight, pressed && s.pressed]}
          >
            <Ionicons name="chevron-back" size={18} color={btnInk} style={{ marginLeft: -2 }} />
          </Pressable>
          <View style={s.dots} accessibilityRole="radiogroup">
            {LOOK_COLORS.map((c) => {
              const on = c.rgb === value.rgb;
              return (
                <Pressable
                  key={c.rgb}
                  onPress={() => setInk({ ...value, rgb: c.rgb })}
                  hitSlop={{ top: 8, bottom: 8 }}
                  accessibilityRole="radio"
                  accessibilityLabel={c.name}
                  accessibilityState={{ checked: on }}
                  style={[s.pick, narrow && s.pickNarrow, on && { borderColor: btnInk }]}
                >
                  <View style={[s.pickDot, { backgroundColor: `rgb(${c.rgb})` }]} />
                </Pressable>
              );
            })}
          </View>
          {/* Filled with the real shade, because nothing is lit on the page until the audio has started. */}
          <View style={s.slider}>
            <Slider
              label="Intensity"
              value={value.alpha}
              min={LOOK_MIN}
              max={LOOK_MAX}
              step={0.02}
              color={`rgb(${value.rgb})`}
              fill={rgba(value)}
              night={night}
              onChange={(alpha) => setInk({ ...value, alpha })}
            />
          </View>
        </Animated.View>
      ) : (
        <Animated.View key="main" entering={FadeIn.duration(160)} style={s.row}>
          <View style={[s.modes, night && s.modesNight]} accessibilityRole="radiogroup">
            {[false, true].map((line) => {
              const on = look.line === line;
              return (
                <Pressable
                  key={String(line)}
                  onPress={() => onChange({ ...look, line })}
                  hitSlop={{ top: 6, bottom: 6 }}
                  accessibilityRole="radio"
                  accessibilityLabel={line ? "Line and word" : "Word only"}
                  accessibilityState={{ checked: on }}
                  style={[s.mode, line && { flex: 1.5 }, on && s.modeOn]}
                >
                  <Text style={[s.modeText, { color: on ? colors.white : ink }]} numberOfLines={1}>
                    {line ? "Line + word" : "Word"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <InkDot label="Word" value={look.wordInk} ink={ink} onPress={() => setEditing("word")} />
          {look.line && <InkDot label="Line" value={look.lineInk} ink={ink} onPress={() => setEditing("line")} />}
          <Pressable
            onPress={onClose}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Close Read along colours"
            style={({ pressed }) => [s.round, night && s.roundNight, pressed && s.pressed]}
          >
            <Ionicons name="close" size={18} color={btnInk} />
          </Pressable>
        </Animated.View>
      )}
    </Animated.View>
  );
}

function InkDot({ label, value, ink, onPress }: { label: string; value: Ink; ink: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityLabel={`${label} colour`} style={({ pressed }) => [s.small, pressed && s.pressed]}>
      <View style={[s.inkDot, { backgroundColor: `rgb(${value.rgb})` }]} />
      <Text style={[s.caption, { color: ink }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  bar: {
    width: "100%", maxWidth: 440, height: 54, paddingHorizontal: 8, justifyContent: "center", borderRadius: radius.pill,
    backgroundColor: colors.white, borderWidth: 1.5, borderColor: "#c9caf9", ...shadow,
  },
  barNight: { backgroundColor: colors.nightCard, borderColor: "#3a3a7a" },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  round: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, borderWidth: 2, borderColor: "#c9caf9", backgroundColor: colors.white },
  roundNight: { borderColor: "#3a3a7a", backgroundColor: "#24244a" },
  small: { width: 36, height: 42, alignItems: "center", justifyContent: "center", gap: 2 },
  pressed: { transform: [{ scale: 0.9 }] },
  caption: { fontFamily: fonts.bodyBold, fontSize: 10 },
  modes: { flex: 1, flexDirection: "row", padding: 3, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  modesNight: { backgroundColor: "#2c2c55" },
  mode: { flex: 1, height: 32, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  modeOn: { backgroundColor: colors.primary },
  modeText: { fontFamily: fonts.bodyBold, fontSize: 12 },
  inkDot: { width: 20, height: 20, borderRadius: radius.pill },
  dots: { flexDirection: "row" },
  pick: { width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, borderWidth: 2, borderColor: "transparent" },
  pickNarrow: { width: 25, height: 25 },
  pickDot: { width: 18, height: 18, borderRadius: radius.pill },
  slider: { flex: 1, height: 42, marginRight: 6, flexDirection: "row" },
});
