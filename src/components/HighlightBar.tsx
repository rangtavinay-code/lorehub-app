import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { FadeIn, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { LIMITS, gripsOf, limit, toScreen, type Frame, type Ink, type Mark, type MarkStyle, type Point } from "../lib/highlightRules";
import { MARK_COLORS, NOTE_MAX, inkOf, type MarkTool } from "../lib/highlights";
import { ORIENTATIONS } from "../lib/screen";
import { colors, fonts, houseEasing, radius, shadow } from "../lib/theme";
import { Stroke, type Live } from "./Highlights";
import { Slider } from "./Slider";

const TOOLS: { style: MarkStyle; label: string }[] = [
  { style: "marker", label: "Marker" },
  { style: "underline", label: "Underline" },
  { style: "box", label: "Box" },
];
const STRIP = 54; // width
const GAP = 6; // strip to the screen's edge, cards to the strip and to the edges
const BESIDE = STRIP + GAP * 2; // what the strip takes from the page's width
const CLEAR = 24; // strip to a handle, so a thumb can take it
const AWAY = { transform: [{ translateX: -9999 }, { translateY: 0 }] }; // out of sight and out of reach

export type Card = "pens" | "ink" | null;

// Highlight tools. The strip on the side is for the next drawing. Beside the selected
// highlight a small menu changes only that one. One card is open at most.
type Props = {
  card: Card;
  onCard: (card: Card) => void;
  tool: MarkTool;
  selected: Mark | null;
  anchor: Mark | null; // the selected one as saved, so the card stands still while its size slides
  frame: SharedValue<Frame | null>; // of the selected one's page
  shape: SharedValue<Live | null>; // being drawn or moved: the menu hides
  aim: SharedValue<Point | null>; // finger down: the strip fades
  pageWidth: number; // for the real size in the sample
  width: number; // reading area
  height: number;
  foot: number; // kept free at the bottom for the page count and the round icon
  short: boolean; // phone held sideways
  hint: boolean;
  night: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onInk: (patch: { color?: string; size?: number }, done: boolean) => void; // done: false while the slider moves
  onTool: (patch: Partial<MarkTool>) => void;
  onNote: (note: string | null) => void;
  onDelete: () => void;
  onUnselect: () => void;
  onClose: () => void;
};
export function HighlightBar(p: Props) {
  const { card, tool, selected, anchor, frame, shape, aim, night, width, height, foot } = p;
  const { left } = tool;
  const [note, setNote] = useState<string | null>(null); // null = note editor closed
  const ink = night ? colors.nightInk : colors.ink;
  const btnInk = night ? colors.nightInk : colors.primaryDeep;
  const name = TOOLS.find((t) => t.style === tool.style)!.label;
  const btn = [s.icon, p.short && s.iconShort];

  // ---- The strip: can be dragged up, down, and to the other side ----
  const home = left ? GAP : width - STRIP - GAP;
  const x = useSharedValue(home);
  const top = useSharedValue(0.3); // of the height
  const from = useSharedValue({ x: 0, y: 0 });
  const stripH = useSharedValue(0);
  useEffect(() => {
    x.set(withTiming(home, { duration: 220, easing: houseEasing }));
  }, [home, x]);
  // Room for Redo is always kept, so the other buttons stay in place when it comes and goes.
  const redoRoom = p.canRedo ? 0 : p.short ? 38 : 44;
  const restTop = () => {
    "worklet";
    return Math.max(GAP, Math.min(height - foot - stripH.value - redoRoom, top.value * height));
  };
  // It moves up or down when it would cover a handle of the selected highlight.
  const dodge = useSharedValue(0);
  useAnimatedReaction(
    () => {
      if (aim.value || shape.value?.held) return null; // not while a finger is busy
      if (!anchor || !frame.value) return 0;
      const y = restTop();
      const h = stripH.value + redoRoom;
      const g = gripsOf(anchor, frame.value, width);
      const under = [g.start, g.end].filter((q) => q.x > home - CLEAR && q.x < home + STRIP + CLEAR && q.y > y - CLEAR && q.y < y + h + CLEAR).map((q) => q.y);
      if (!under.length) return 0;
      const up = Math.min(...under) - CLEAR - h;
      const down = Math.max(...under) + CLEAR;
      const canUp = up >= GAP;
      const canDown = down + h <= height - foot;
      if (canUp && (!canDown || y - up < down - y)) return up - y;
      return canDown ? down - y : 0; // ponytail: no room on a phone held sideways; the student can drag the strip
    },
    (to, was) => {
      if (to !== null && to !== was) dodge.set(withTiming(to, { duration: 220, easing: houseEasing }));
    }
  );
  const stripTop = () => {
    "worklet";
    return restTop() + dodge.value;
  };
  const drag = usePanGesture({
    maxPointers: 1,
    minDistance: 8,
    onActivate: () => {
      "worklet";
      from.set({ x: x.value, y: stripTop() });
      top.set(stripTop() / height);
      dodge.set(0);
      scheduleOnRN(p.onUnselect); // else it would keep moving away from the handles
      scheduleOnRN(p.onCard, null);
    },
    onUpdate: (e) => {
      "worklet";
      x.set(limit(from.value.x + e.translationX, GAP, width - STRIP - GAP));
      top.set((from.value.y + e.translationY) / height);
    },
    onDeactivate: () => {
      "worklet";
      top.set(restTop() / height); // not past the end
      const toLeft = x.value + STRIP / 2 < width / 2;
      x.set(withTiming(toLeft ? GAP : width - STRIP - GAP, { duration: 220, easing: houseEasing }));
      if (toLeft !== left) scheduleOnRN(p.onTool, { left: toLeft });
    },
  });
  const stripStyle = useAnimatedStyle(() => ({ opacity: aim.value ? 0.15 : 1, transform: [{ translateX: x.value }, { translateY: stripTop() }] }));

  // ---- Where the cards go ----
  const size = useSharedValue({ w: 0, h: 0 }); // of the open card or menu
  const onSize = (e: LayoutChangeEvent) => size.set({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  const cardWidth = Math.min(300, width - BESIDE - GAP);
  const besideStrip = useAnimatedStyle(() => {
    const { w, h } = size.value;
    if (!h) return AWAY;
    const y = limit(stripTop() + stripH.value / 2 - h / 2, GAP, Math.max(GAP, height - h - GAP));
    return { transform: [{ translateX: left ? BESIDE : width - BESIDE - w }, { translateY: y }] };
  });
  // Above the highlight; below it when there is no room.
  const besideMark = useAnimatedStyle(() => {
    const f = frame.value;
    const { w, h } = size.value;
    if (!anchor || !f || !h || shape.value?.held) return AWAY;
    const b = toScreen(anchor, f);
    if (b.y + b.h < 0 || b.y > height) return AWAY; // scrolled away
    const out = 32 + (anchor.path ? (anchor.size * f.w) / 2 : 0); // past the handles
    const above = b.y - out - h;
    const below = b.y + b.h + out;
    const y = above >= GAP ? above : below + h <= height - GAP ? below : GAP;
    return { transform: [{ translateX: limit(b.x + b.w / 2 - w / 2, left ? BESIDE : GAP, width - w - (left ? GAP : BESIDE)) }, { translateY: y }] };
  });

  const inkCard = (look: Ink, free: boolean) => (
    <>
      <View style={s.dots} accessibilityRole="radiogroup" accessibilityLabel="Colour">
        {MARK_COLORS.map((c) => {
          const on = c.hex === look.color;
          return (
            <Pressable
              key={c.hex}
              onPress={() => !on && p.onInk({ color: c.hex }, true)}
              accessibilityRole="radio"
              accessibilityLabel={c.name}
              accessibilityState={{ checked: on }}
              style={s.dotCell}
            >
              <View style={[s.pick, on && { borderColor: btnInk }]}>
                <View style={[s.pickDot, { backgroundColor: c.hex }]} />
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={s.row}>
        <Text style={[s.small, { color: ink }]} maxFontSizeMultiplier={1.2}>
          Size
        </Text>
        <Slider
          label="Size"
          value={look.size}
          min={LIMITS[look.style][0]}
          max={LIMITS[look.style][1]}
          step={0.001}
          color={look.color}
          night={night}
          onChange={(v) => p.onInk({ size: v }, false)}
          onEnd={(v) => p.onInk({ size: v }, true)}
        />
        <Sample look={look} free={free} pageWidth={p.pageWidth} night={night} />
      </View>
    </>
  );
  // From the strip: for the next drawing, so nothing stays selected.
  const open = (which: Card) => {
    p.onCard(card === which && !selected ? null : which);
    p.onUnselect();
  };

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {p.hint && !selected && !card && (
        <View pointerEvents="none" style={[s.hintWrap, { bottom: foot }, left ? { paddingLeft: BESIDE } : { paddingRight: BESIDE }]}>
          <View style={[s.card, s.hint, night && s.night]}>
            <Text style={[s.text, { color: ink }]}>One finger marks. Two fingers move the page.</Text>
          </View>
        </View>
      )}

      {selected && (
        <Animated.View key={`${selected.id}:${card}`} onLayout={onSize} style={[s.place, besideMark]}>
          <Animated.View entering={FadeIn.duration(150)} style={[s.card, night && s.night, card === "ink" ? [s.inkCard, { width: cardWidth }] : s.menu]}>
            {card === "ink" ? (
              inkCard(selected, !!selected.path)
            ) : (
              <>
                {!!selected.note && (
                  <Text style={[s.text, s.noteText, { color: ink }]} numberOfLines={4}>
                    {selected.note}
                  </Text>
                )}
                <View style={s.menuRow}>
                  <Pressable onPress={() => p.onCard("ink")} accessibilityRole="button" accessibilityLabel="Change colour and size" style={s.icon}>
                    <View style={[s.pickDot, { backgroundColor: selected.color }]} />
                  </Pressable>
                  <IconBtn
                    icon={selected.note ? "document-text" : "document-text-outline"}
                    label={selected.note ? "Edit note" : "Add a note"}
                    color={btnInk}
                    style={s.icon}
                    onPress={() => setNote(selected.note ?? "")}
                  />
                  <IconBtn icon="trash-outline" label="Delete highlight" color={colors.coral} style={s.icon} onPress={p.onDelete} />
                </View>
              </>
            )}
          </Animated.View>
        </Animated.View>
      )}

      {card && !selected && (
        <Animated.View key={card} onLayout={onSize} style={[s.place, besideStrip]}>
          <Animated.View entering={FadeIn.duration(150)} style={[s.card, s.inkCard, night && s.night, { width: cardWidth }]}>
            {card === "ink" ? (
              inkCard(inkOf(tool), tool.free && tool.style !== "box")
            ) : (
              <>
                <View style={[s.group, night && s.soft]} accessibilityRole="radiogroup" accessibilityLabel="Pen">
                  {TOOLS.map((t) => (
                    <Choice key={t.style} label={t.label} on={t.style === tool.style} ink={ink} night={night} onPress={() => p.onTool({ style: t.style })}>
                      <Letter style={t.style} color={tool.color} ink={ink} />
                    </Choice>
                  ))}
                </View>
                <View style={[s.group, night && s.soft, tool.style === "box" && s.off]} accessibilityRole="radiogroup" accessibilityLabel="Line">
                  {[false, true].map((free) => (
                    <Choice
                      key={String(free)}
                      label={free ? "Free" : "Straight"}
                      on={free === tool.free}
                      off={tool.style === "box"}
                      ink={ink}
                      night={night}
                      onPress={() => p.onTool({ free })}
                    >
                      <Line free={free} color={tool.color} />
                    </Choice>
                  ))}
                </View>
              </>
            )}
          </Animated.View>
        </Animated.View>
      )}

      <GestureDetector gesture={drag}>
        <Animated.View onLayout={(e) => stripH.set(e.nativeEvent.layout.height)} style={[s.place, s.card, s.strip, night && s.night, stripStyle]}>
          <View style={[s.handle, night && { backgroundColor: "#5a5a9a" }]} />
          <Pressable
            onPress={() => open("pens")}
            accessibilityRole="button"
            accessibilityLabel="Change pen"
            accessibilityValue={{ text: tool.free && tool.style !== "box" ? `${name}, free` : name }}
            accessibilityState={{ expanded: card === "pens" }}
            style={[btn, s.now, night && s.soft]}
          >
            {tool.free && tool.style !== "box" ? <Line free color={tool.color} thick={tool.style === "marker"} /> : <Letter style={tool.style} color={tool.color} ink={ink} />}
          </Pressable>
          <Pressable
            onPress={() => open("ink")}
            accessibilityRole="button"
            accessibilityLabel="Colour and size"
            accessibilityState={{ expanded: card === "ink" && !selected }}
            style={btn}
          >
            <View style={[s.pickDot, { backgroundColor: tool.color }]} />
          </Pressable>
          <IconBtn icon="arrow-undo" label="Undo" color={btnInk} style={btn} disabled={!p.canUndo} onPress={p.onUndo} />
          {p.canRedo && <IconBtn icon="arrow-redo" label="Redo" color={btnInk} style={btn} onPress={p.onRedo} />}
          <IconBtn icon="checkmark" label="Stop highlighting" color={btnInk} style={btn} onPress={p.onClose} />
        </Animated.View>
      </GestureDetector>

      <Modal visible={note !== null} transparent animationType="fade" statusBarTranslucent supportedOrientations={ORIENTATIONS} onRequestClose={() => setNote(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={s.scrim}>
          <View style={[s.note, night && s.night]}>
            <Text style={[s.noteTitle, { color: ink }]}>Note</Text>
            <TextInput
              value={note ?? ""}
              onChangeText={setNote}
              autoFocus
              multiline
              maxLength={NOTE_MAX}
              placeholder="Write a short note"
              placeholderTextColor={night ? "#8f8fb5" : colors.inkSoft}
              accessibilityLabel="Note"
              style={[s.input, { color: ink }, night && { borderColor: "#3a3a7a", backgroundColor: "#24244a" }]}
            />
            <View style={s.noteBtns}>
              <Pressable onPress={() => setNote(null)} accessibilityRole="button" style={({ pressed }) => [s.noteBtn, pressed && s.pressed]}>
                <Text style={[s.noteBtnText, { color: btnInk }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  p.onNote(note?.trim() || null);
                  setNote(null);
                }}
                accessibilityRole="button"
                style={({ pressed }) => [s.noteBtn, { backgroundColor: colors.primary }, pressed && s.pressed]}
              >
                <Text style={[s.noteBtnText, { color: colors.white }]}>Save</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

// A short piece at its real thickness on the page.
const WAVE = [0, 5000, 1700, 1000, 3300, 1000, 5000, 5000, 6700, 9000, 8300, 9000, 10000, 5000];
function Sample({ look, free, pageWidth, night }: { look: Ink; free: boolean; pageWidth: number; night: boolean }) {
  const thick = look.size * pageWidth;
  const box = free ? { x: 10, y: 15, w: 28, h: 12 } : look.style === "marker" ? { x: 6, y: 21 - thick / 2, w: 36, h: thick } : { x: 8, y: 10, w: 32, h: 22 };
  return (
    <View style={[s.sample, night && s.sampleNight]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Stroke mark={{ ...look, path: free ? WAVE : null }} box={box} pageWidth={pageWidth} />
    </View>
  );
}

function Letter({ style, color, ink }: { style: MarkStyle; color: string; ink: string }) {
  return (
    <View
      style={[
        s.letterBox,
        style === "marker" && { backgroundColor: `${color}80` },
        style === "underline" && { borderBottomWidth: 3, borderColor: color },
        style === "box" && { borderWidth: 2, borderColor: color },
      ]}
    >
      <Text style={[s.letter, { color: ink }]} maxFontSizeMultiplier={1}>
        A
      </Text>
    </View>
  );
}

function Line({ free, color, thick = false }: { free: boolean; color: string; thick?: boolean }) {
  return (
    <Svg width={30} height={20} viewBox="0 0 30 20">
      <Path d={free ? "M4 13C8 1 12 3 15 10S22 18 26 7" : "M4 10H26"} fill="none" stroke={color} strokeWidth={thick ? 6 : 3} strokeOpacity={thick ? 0.6 : 1} strokeLinecap="round" />
    </Svg>
  );
}

type ChoiceProps = { label: string; on: boolean; off?: boolean; ink: string; night: boolean; onPress: () => void; children: React.ReactNode };
function Choice({ label, on, off = false, ink, night, onPress, children }: ChoiceProps) {
  return (
    <Pressable
      disabled={off}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: on, disabled: off }}
      style={[s.choice, on && s.on, on && night && s.onNight]}
    >
      {children}
      <Text style={[s.small, { color: ink }]} numberOfLines={1} maxFontSizeMultiplier={1.1}>
        {label}
      </Text>
    </Pressable>
  );
}

type BtnProps = {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  color: string;
  disabled?: boolean;
  style: React.ComponentProps<typeof View>["style"];
  onPress: () => void;
};
function IconBtn({ icon, label, color, disabled = false, style, onPress }: BtnProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [style, disabled && s.off, pressed && s.pressed]}
    >
      <Ionicons name={icon} size={21} color={color} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  place: { position: "absolute", left: 0, top: 0 },
  card: { borderRadius: radius.xl, backgroundColor: colors.white, borderWidth: 1.5, borderColor: "#c9caf9", ...shadow },
  night: { backgroundColor: colors.nightCard, borderColor: "#3a3a7a" },
  soft: { backgroundColor: "#2c2c55" },
  off: { opacity: 0.35 },
  pressed: { transform: [{ scale: 0.94 }] },
  strip: { width: STRIP, paddingBottom: 4, alignItems: "center" },
  handle: { width: 20, height: 4, marginTop: 7, marginBottom: 5, borderRadius: radius.pill, backgroundColor: "#c9caf9" },
  icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  iconShort: { height: 38 },
  now: { backgroundColor: colors.primarySoft },
  menu: { paddingHorizontal: 6, paddingVertical: 1, maxWidth: 230 },
  menuRow: { flexDirection: "row", justifyContent: "center" },
  noteText: { paddingHorizontal: 10, paddingTop: 10 },
  hintWrap: { position: "absolute", left: 0, right: 0, paddingHorizontal: GAP, alignItems: "center" },
  hint: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: radius.lg },
  text: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  small: { fontFamily: fonts.bodyBold, fontSize: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  inkCard: { padding: 12, gap: 8 },
  group: { flexDirection: "row", padding: 3, borderRadius: radius.lg, backgroundColor: colors.primarySoft },
  choice: { flex: 1, paddingVertical: 7, gap: 4, alignItems: "center", borderRadius: radius.lg - 3, borderWidth: 1.5, borderColor: "transparent" },
  on: { backgroundColor: colors.white, borderColor: colors.primary },
  onNight: { backgroundColor: colors.nightCard },
  letterBox: { width: 22, height: 22, alignItems: "center", justifyContent: "center", borderRadius: 3 },
  letter: { fontFamily: fonts.display, fontWeight: "700", fontSize: 14, lineHeight: 17 },
  sample: { width: 51, height: 45, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.white, overflow: "hidden" },
  sampleNight: { borderColor: "#3a3a7a", backgroundColor: "#d9d9e6" },
  dots: { flexDirection: "row", flexWrap: "wrap" },
  dotCell: { width: "16.66%", height: 42, alignItems: "center", justifyContent: "center" },
  pick: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, borderWidth: 2, borderColor: "transparent" },
  pickDot: { width: 26, height: 26, borderRadius: radius.pill },
  scrim: { flex: 1, justifyContent: "center", alignItems: "center", padding: 20, backgroundColor: "rgba(22,22,58,0.35)" },
  note: { width: "100%", maxWidth: 440, flexShrink: 1, padding: 16, gap: 10, borderRadius: radius.lg, backgroundColor: colors.white, borderWidth: 1.5, borderColor: "#c9caf9" },
  noteTitle: { fontFamily: fonts.display, fontWeight: "700", fontSize: 17 },
  input: {
    minHeight: 60, maxHeight: 160, flexShrink: 1, padding: 12, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.line,
    fontFamily: fonts.body, fontSize: 16, textAlignVertical: "top",
  },
  noteBtns: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  noteBtn: { minWidth: 84, height: 44, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  noteBtnText: { fontFamily: fonts.bodyBold, fontSize: 14 },
});
