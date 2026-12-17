import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from "react-native";
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from "react-native-gesture-handler";
import Animated, { FadeIn, ReduceMotion, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { LIMITS, limit, ringSpots, toScreen, type Frame, type Ink, type Mark, type MarkStyle, type Point } from "../lib/highlightRules";
import { MARK_COLORS, NOTE_MAX, type MarkTool } from "../lib/highlights";
import { ORIENTATIONS } from "../lib/screen";
import { colors, fonts, houseEasing, radius, shadow } from "../lib/theme";
import { Stroke, type Live } from "./Highlights";
import { Slider } from "./Slider";

const TOOLS: { style: MarkStyle; label: string }[] = [
  { style: "marker", label: "Marker" },
  { style: "underline", label: "Underline" },
  { style: "box", label: "Box" },
];
const SIZE = 56; // the round button, as big as the audio one
const SEG = 40; // one choice in a round button or a "sausage" of several
const EDGE = 2; // the border around them
const GAP = 6;
const KEEP = SIZE / 2 + GAP; // the button's middle stays this far inside the reading area
// Never: the motion is the point of this control, and the user's own PC reports "reduce motion".
const SPRING = { damping: 14, stiffness: 180, mass: 0.8, reduceMotion: ReduceMotion.Never };
const FOLD_MS = 150;
const SIZE_STEPS = 6; // − and + go from the smallest size to the biggest in this many taps
const AWAY = { transform: [{ translateX: -9999 }, { translateY: 0 }] }; // out of sight and out of reach

export type Card = "ink" | null; // the colour card of the selected highlight
type Level = "main" | "pens" | "ink";
// One choice. Without onPress it only shows something (the size).
type Seg = { key: string; label: string; on?: boolean; off?: boolean; filled?: boolean; state?: "radio"; onPress?: () => void; body: React.ReactNode };
// A round button (one choice) or a "sausage" of choices that belong together.
type Item = { key: string; label?: string; segs: Seg[] };
const widthOf = (it: Item) => it.segs.length * SEG + EDGE * 2;

// Highlight tools. A round button the student can drag anywhere; a tap springs round
// buttons out of it, in arcs that face the open part of the screen. Beside the selected
// highlight a small menu changes only that one.
type Props = {
  card: Card;
  onCard: (card: Card) => void;
  tool: MarkTool;
  selected: Mark | null;
  anchor: Mark | null; // the selected one as saved, so the card stands still while its size slides
  frame: SharedValue<Frame | null>; // of the selected one's page
  shape: SharedValue<Live | null>; // being drawn or moved: the menu hides
  aim: SharedValue<Point | null>; // finger down: the ring folds away
  pageWidth: number; // for the real size in the sample
  width: number; // reading area
  height: number;
  foot: number; // kept free at the bottom for the page count and the round icon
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
  const [note, setNote] = useState<string | null>(null); // null = note editor closed
  const ink = night ? colors.nightInk : colors.ink;
  const btnInk = night ? colors.nightInk : colors.primaryDeep;
  const freeLine = tool.free && tool.style !== "box";
  const [min, max] = LIMITS[tool.style];
  const size = tool.sizes[tool.style];

  // ---- The round button: dragged anywhere, its place kept as parts of the area ----
  const room = { w: width, h: Math.max(height - foot, SIZE + GAP * 2) };
  const centre = tool.at
    ? { x: limit(tool.at.x * room.w, KEEP, room.w - KEEP), y: limit(tool.at.y * room.h, KEEP, room.h - KEEP) }
    : { x: Math.max(KEEP, room.w - 37), y: KEEP }; // top right, under the apps button
  const bx = useSharedValue(centre.x);
  const by = useSharedValue(centre.y);
  const from = useSharedValue({ x: 0, y: 0 });
  useEffect(() => {
    bx.set(centre.x);
    by.set(centre.y);
  }, [centre.x, centre.y, bx, by]);

  // ---- Which ring is out. Changing ring folds the old one in first. ----
  const [shown, setShown] = useState<Level | null>(null);
  const [out, setOut] = useState<{ next: Level | null } | null>(null); // folding in, then this ring comes out
  useEffect(() => {
    if (!out) return;
    const id = setTimeout(() => {
      setShown(out.next);
      setOut(null);
    }, FOLD_MS);
    return () => clearTimeout(id);
  }, [out]);
  const go = (next: Level | null) => {
    if (shown === null && next) {
      setShown(next);
      setOut(null);
    } else setOut({ next });
  };
  const fold = () => go(null);
  const level = out ? null : shown;
  // A finger on the page folds it away, so it never covers the drawing.
  useAnimatedReaction(
    () => !!aim.value || !!shape.value?.held,
    (busy, was) => {
      if (busy && !was) scheduleOnRN(fold);
    }
  );

  const startDrag = () => {
    fold();
    p.onUnselect();
    p.onCard(null);
  };
  const drop = (x: number, y: number) => p.onTool({ at: { x, y } });
  const drag = usePanGesture({
    maxPointers: 1,
    minDistance: 8,
    onActivate: () => {
      "worklet";
      from.set({ x: bx.value, y: by.value });
      scheduleOnRN(startDrag);
    },
    onUpdate: (e) => {
      "worklet";
      bx.set(limit(from.value.x + e.translationX, KEEP, room.w - KEEP));
      by.set(limit(from.value.y + e.translationY, KEEP, room.h - KEEP));
    },
    onDeactivate: () => {
      "worklet";
      scheduleOnRN(drop, bx.value / room.w, by.value / room.h);
    },
  });
  const tapButton = () => {
    if (level === "main") return fold();
    if (level) return go("main"); // back
    p.onUnselect(); // the ring is for the next drawing, so nothing stays selected
    p.onCard(null);
    go("main");
  };
  // A gesture tap, not a Pressable: a Pressable inside the drag misses taps on the web.
  const down = useSharedValue(0);
  const tap = useTapGesture({
    maxDistance: 8,
    onBegin: () => {
      "worklet";
      down.set(withTiming(1, { duration: 90, reduceMotion: ReduceMotion.Never }));
    },
    onActivate: () => {
      "worklet";
      scheduleOnRN(tapButton);
    },
    onFinalize: () => {
      "worklet";
      down.set(withSpring(0, SPRING));
    },
  });
  const button = useExclusiveGestures(drag, tap);
  const buttonStyle = useAnimatedStyle(() => ({
    opacity: withTiming(aim.value ? 0.25 : 1, { duration: 160 }),
    transform: [{ translateX: bx.value - SIZE / 2 }, { translateY: by.value - SIZE / 2 }, { scale: 1 - 0.06 * down.value }],
  }));
  const spin = useSharedValue(0);
  useEffect(() => {
    spin.set(withSpring(level === "main" ? 1 : 0, SPRING));
  }, [level, spin]);
  const pencil = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, spin.value), transform: [{ rotate: `${spin.value * 90}deg` }] }));
  const cross = useAnimatedStyle(() => ({ opacity: Math.min(1, spin.value), transform: [{ rotate: `${(spin.value - 1) * 90}deg` }] }));

  // ---- The buttons of each ring. Choices that belong together share one sausage. ----
  const setSize = (n: number) => p.onInk({ size: limit(n, min, max) }, true);
  const step = (max - min) / SIZE_STEPS;
  const icon = (name: React.ComponentProps<typeof Ionicons>["name"], color = btnInk) => <Ionicons name={name} size={21} color={color} />;
  const one = (seg: Seg): Item => ({ key: seg.key, segs: [seg] });
  const colour = (c: (typeof MARK_COLORS)[number]): Item =>
    one({
      key: c.hex,
      label: c.name,
      on: c.hex === tool.color,
      state: "radio",
      onPress: () => c.hex !== tool.color && p.onInk({ color: c.hex }, true),
      body: <View style={[s.pickDot, { backgroundColor: c.hex }]} />,
    });
  const dotSize = 6 + (18 * (size - min)) / (max - min);
  const rings: Item[][] =
    shown === "pens"
      ? [
          [
            {
              key: "pen",
              label: "Pen",
              segs: TOOLS.map((t) => ({
                key: t.style,
                label: t.label,
                on: t.style === tool.style,
                state: "radio",
                onPress: () => p.onTool({ style: t.style }),
                body: <Letter style={t.style} color={tool.color} ink={ink} />,
              })),
            },
          ],
          [
            {
              key: "line",
              label: "Line",
              segs: [false, true].map((free) => ({
                key: String(free),
                label: free ? "Free line" : "Straight line",
                on: tool.style !== "box" && free === tool.free,
                off: tool.style === "box",
                state: "radio",
                onPress: () => p.onTool({ free }),
                body: <Line free={free} color={tool.color} />,
              })),
            },
          ],
        ]
      : shown === "ink"
        ? [
            [
              {
                key: "size",
                label: "Size",
                segs: [
                  { key: "smaller", label: "Smaller", off: size <= min + 1e-6, onPress: () => setSize(size - step), body: icon("remove") },
                  { key: "now", label: "Size now", body: <View style={[s.sizeDot, { backgroundColor: tool.color, width: dotSize, height: dotSize }]} /> },
                  { key: "bigger", label: "Bigger", off: size >= max - 1e-6, onPress: () => setSize(size + step), body: icon("add") },
                ],
              },
            ],
            MARK_COLORS.slice(0, 6).map(colour),
            MARK_COLORS.slice(6).map(colour),
          ]
        : [
            [
              one({
                key: "pens",
                label: "Change pen and line",
                on: true,
                onPress: () => go("pens"),
                body: freeLine ? <Line free color={tool.color} thick={tool.style === "marker"} /> : <Letter style={tool.style} color={tool.color} ink={ink} />,
              }),
              one({ key: "ink", label: "Colour and size", onPress: () => go("ink"), body: <View style={[s.pickDot, { backgroundColor: tool.color }]} /> }),
              {
                key: "steps",
                label: "Undo and redo",
                segs: [
                  { key: "undo", label: "Undo", off: !p.canUndo, onPress: p.onUndo, body: icon("arrow-undo") },
                  { key: "redo", label: "Redo", off: !p.canRedo, onPress: p.onRedo, body: icon("arrow-redo") },
                ],
              },
              one({ key: "done", label: "Stop highlighting", filled: true, onPress: p.onClose, body: icon("checkmark", colors.white) }),
            ],
          ];
  const spots = shown ? ringSpots(centre, rings.map((r) => r.map((it) => ({ w: widthOf(it), h: SEG + EDGE * 2 }))), room).flat() : [];
  const items = rings.flat();

  // ---- The selected highlight's menu: above it, below when there is no room ----
  const box = useSharedValue({ w: 0, h: 0 }); // of the open card or menu
  const onSize = (e: LayoutChangeEvent) => box.set({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  const cardWidth = Math.min(300, width - GAP * 2);
  const besideMark = useAnimatedStyle(() => {
    const f = frame.value;
    const { w, h } = box.value;
    if (!anchor || !f || !h || shape.value?.held) return AWAY;
    const b = toScreen(anchor, f);
    if (b.y + b.h < 0 || b.y > height) return AWAY; // scrolled away
    const out = 32 + (anchor.path ? (anchor.size * f.w) / 2 : 0); // past the handles
    const above = b.y - out - h;
    const below = b.y + b.h + out;
    const y = above >= GAP ? above : below + h <= height - GAP ? below : GAP;
    return { transform: [{ translateX: limit(b.x + b.w / 2 - w / 2, GAP, width - w - GAP) }, { translateY: y }] };
  });

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {p.hint && !selected && !shown && (
        <View pointerEvents="none" style={[s.hintWrap, { bottom: foot }]}>
          <View style={[s.card, s.hint, night && s.night]}>
            <Text style={[s.text, { color: ink }]}>One finger marks. Two fingers move the page.</Text>
          </View>
        </View>
      )}

      {selected && (
        <Animated.View key={`${selected.id}:${card}`} onLayout={onSize} style={[s.place, besideMark]}>
          <Animated.View entering={FadeIn.duration(150)} style={[s.card, night && s.night, card === "ink" ? [s.inkCard, { width: cardWidth }] : s.menu]}>
            {card === "ink" ? (
              <>
                <View style={s.dots} accessibilityRole="radiogroup" accessibilityLabel="Colour">
                  {MARK_COLORS.map((c) => {
                    const on = c.hex === selected.color;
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
                    value={selected.size}
                    min={LIMITS[selected.style][0]}
                    max={LIMITS[selected.style][1]}
                    step={0.001}
                    color={selected.color}
                    night={night}
                    onChange={(v) => p.onInk({ size: v }, false)}
                    onEnd={(v) => p.onInk({ size: v }, true)}
                  />
                  <Sample look={selected} free={!!selected.path} pageWidth={p.pageWidth} night={night} />
                </View>
              </>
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

      {shown &&
        items.map((it, i) => (
          <Orb key={`${shown}:${it.key}`} item={it} from={centre} to={spots[i]} order={i} open={!out} night={night} />
        ))}

      <GestureDetector gesture={button}>
        <Animated.View style={[s.place, buttonStyle]}>
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel={level === "main" ? "Close highlight tools" : level ? "Back" : "Highlight tools"}
            accessibilityHint={level ? undefined : "Drag to move it"}
            accessibilityState={{ expanded: !!level }}
            accessibilityActions={[{ name: "activate" }]}
            onAccessibilityAction={tapButton}
            style={s.fab}
          >
            {level === "pens" || level === "ink" ? (
              <Animated.View key="back" entering={FadeIn.duration(140)}>
                <Ionicons name="arrow-back" size={24} color={colors.white} />
              </Animated.View>
            ) : (
              <>
                <Animated.View style={[s.face, pencil]}>
                  <Ionicons name="pencil" size={23} color={colors.white} />
                </Animated.View>
                <Animated.View style={[s.face, cross]}>
                  <Ionicons name="close" size={27} color={colors.white} />
                </Animated.View>
              </>
            )}
            <View style={[s.badge, { backgroundColor: tool.color }]} />
          </View>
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

// One round button or sausage of the ring. It springs out of the big button, the next one
// a moment later, and folds straight back in.
function Orb({ item, from, to, order, open, night }: { item: Item; from: Point; to: Point; order: number; open: boolean; night: boolean }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(open ? withDelay(order * 28, withSpring(1, SPRING), ReduceMotion.Never) : withTiming(0, { duration: FOLD_MS - 20, easing: houseEasing, reduceMotion: ReduceMotion.Never }));
  }, [open, order, t]);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const w = widthOf(item);
  const h = SEG + EDGE * 2;
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, t.value * 1.5),
    transform: [{ translateX: dx * t.value }, { translateY: dy * t.value }, { scale: 0.3 + 0.7 * t.value }],
  }));
  const pill = item.segs.length > 1;
  return (
    <Animated.View
      pointerEvents={open ? "box-none" : "none"}
      accessibilityRole={pill && item.segs[0].state ? "radiogroup" : undefined}
      accessibilityLabel={pill ? item.label : undefined}
      style={[s.place, s.orb, night && s.orbNight, { left: from.x - w / 2, top: from.y - h / 2, width: w, height: h }, !pill && item.segs[0].on && s.orbOn, !pill && item.segs[0].filled && s.orbFilled, style]}
    >
      {item.segs.map((seg) =>
        seg.onPress ? (
          <Pressable
            key={seg.key}
            onPress={seg.onPress}
            disabled={seg.off}
            accessibilityRole={seg.state ?? "button"}
            accessibilityLabel={seg.label}
            accessibilityState={seg.state ? { checked: !!seg.on, disabled: !!seg.off } : { disabled: !!seg.off }}
            hitSlop={pill ? 0 : 4}
            style={({ pressed }) => [s.seg, pill && seg.on && (night ? s.segOnNight : s.segOn), seg.off && s.off, pressed && s.pressed]}
          >
            {seg.body}
          </Pressable>
        ) : (
          <View key={seg.key} accessible accessibilityLabel={seg.label} style={s.seg}>
            {seg.body}
          </View>
        )
      )}
    </Animated.View>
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
    <Svg width={26} height={18} viewBox="0 0 30 20">
      <Path d={free ? "M4 13C8 1 12 3 15 10S22 18 26 7" : "M4 10H26"} fill="none" stroke={color} strokeWidth={thick ? 6 : 3} strokeOpacity={thick ? 0.6 : 1} strokeLinecap="round" />
    </Svg>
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
  off: { opacity: 0.35 },
  pressed: { transform: [{ scale: 0.92 }] },
  // Same as the reader's round audio button.
  fab: { width: SIZE, height: SIZE, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", ...shadow },
  face: { position: "absolute" },
  badge: { position: "absolute", top: 4, right: 4, width: 13, height: 13, borderRadius: radius.pill, borderWidth: 2, borderColor: colors.white },
  orb: {
    flexDirection: "row", borderRadius: radius.pill, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.white, borderWidth: EDGE, borderColor: "#c9caf9", ...shadow, shadowRadius: 10, shadowOffset: { width: 0, height: 5 },
  },
  seg: { width: SEG, height: SEG, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  segOn: { backgroundColor: colors.primarySoft, borderWidth: EDGE, borderColor: colors.primary },
  segOnNight: { backgroundColor: "#2c2c55", borderWidth: EDGE, borderColor: colors.primary },
  sizeDot: { borderRadius: radius.pill },
  orbNight: { backgroundColor: "#24244a", borderColor: "#3a3a7a" },
  orbOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  orbOnNight: { backgroundColor: "#2c2c55", borderColor: colors.primary },
  orbFilled: { backgroundColor: colors.primary, borderColor: colors.primary },
  icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  menu: { paddingHorizontal: 6, paddingVertical: 1, maxWidth: 230 },
  menuRow: { flexDirection: "row", justifyContent: "center" },
  noteText: { paddingHorizontal: 10, paddingTop: 10 },
  hintWrap: { position: "absolute", left: 0, right: 0, paddingHorizontal: GAP, alignItems: "center" },
  hint: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: radius.lg },
  text: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  small: { fontFamily: fonts.bodyBold, fontSize: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  inkCard: { padding: 12, gap: 8 },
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
  noteBtnText: { fontFamily: fonts.bodyBold, fontSize: 14 },
  noteBtn: { minWidth: 84, height: 44, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
});
