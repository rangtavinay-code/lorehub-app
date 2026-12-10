import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedProps, useAnimatedStyle, useDerivedValue, type SharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { gripsOf, isFree, pathLine, toPage, toScreen, type Frame, type Ink, type Mark, type Point, type Rect, type Shape } from "../lib/highlightRules";
import { colors, radius } from "../lib/theme";

// held: the selected highlight being moved or resized, not a new one
export type Live = Shape & { held?: boolean };
const LENS = { w: 156, h: 96, border: 2 };
export const LENS_ZOOM = 2.5; // of a full-width page
const LENS_UP = 62; // from the pointer to the bubble, so the finger never covers it
const GRIP = 20;
const APath = Animated.createAnimatedComponent(Path);

function thickness(ink: Ink, pageWidth: number) {
  "worklet";
  return Math.max(1, ink.size * pageWidth);
}

// A level stroke or a box.
function paint(ink: Ink, pageWidth: number) {
  "worklet";
  const { style, color, alpha } = ink;
  const line = thickness(ink, pageWidth);
  const tint = (a: number) => `${color}${Math.round(a * 255).toString(16).padStart(2, "0")}`;
  return {
    backgroundColor: style === "marker" ? tint(alpha) : style === "box" ? tint(alpha * 0.12) : "transparent",
    borderColor: tint(alpha),
    borderTopWidth: style === "box" ? line : 0,
    borderLeftWidth: style === "box" ? line : 0,
    borderRightWidth: style === "box" ? line : 0,
    borderBottomWidth: style === "marker" ? 0 : line,
  };
}

const pen = { fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;

// One highlight standing still. box: its place in its parent, in points.
type StrokeProps = { mark: Ink & { path: number[] | null }; box: Rect; pageWidth: number; children?: React.ReactNode };
export function Stroke({ mark, box, pageWidth, children }: StrokeProps) {
  const free = mark.style !== "box" ? mark.path : null;
  const place = { left: box.x, top: box.y, width: box.w, height: box.h };
  if (!free) return <View style={[s.mark, place, paint(mark, pageWidth)]}>{children}</View>;
  const line = thickness(mark, pageWidth);
  const pad = line / 2 + 1; // the line is drawn around the path, so it sticks out
  return (
    <View style={[s.free, place]}>
      <Svg width={box.w + pad * 2} height={box.h + pad * 2} style={{ position: "absolute", left: -pad, top: -pad }}>
        <Path {...pen} d={pathLine(free, { x: pad, y: pad, w: box.w, h: box.h })} stroke={mark.color} strokeOpacity={mark.alpha} strokeWidth={line} />
      </Svg>
      {children}
    </View>
  );
}

// Saved highlights, drawn on the page. The picture is fitted ("contain") in the page box.
export function Marks({ marks, box, ratio }: { marks: Mark[]; box: { width: number; height: number }; ratio: number }) {
  const w = Math.min(box.width, box.height / ratio);
  const h = w * ratio;
  const dot = w * 0.022;
  return (
    <View pointerEvents="none" style={{ position: "absolute", width: w, height: h, left: (box.width - w) / 2, top: (box.height - h) / 2 }}>
      {marks.map((m) => (
        <Stroke key={m.id} mark={m} box={{ x: m.x * w, y: m.y * h, w: m.w * w, h: m.h * h }} pageWidth={w}>
          {!!m.note && <View style={[s.dot, { width: dot, height: dot, top: -dot / 2, right: -dot / 2 }]} />}
        </Stroke>
      ))}
    </View>
  );
}

// The highlight under the finger. color: of a free line, a plain prop because an animated one stays black.
// ponytail: Android redraws the whole Svg on every move; limit it to the drawn part if cheap phones stutter.
type MovingProps = { shape: SharedValue<Live | null>; frame: SharedValue<Frame | null>; free: boolean; color: string };
function Moving({ shape, frame, free, color }: MovingProps) {
  const body = useAnimatedStyle(() => {
    if (!shape.value || !frame.value || isFree(shape.value)) return { opacity: 0 };
    const r = toScreen(shape.value, frame.value);
    return { opacity: 1, left: r.x, top: r.y, width: r.w, height: r.h, ...paint(shape.value, frame.value.w) };
  });
  const line = useAnimatedProps(() => {
    const m = shape.value;
    if (!m?.path || !frame.value || !isFree(m)) return { d: "M0 0", strokeOpacity: 0, strokeWidth: 1 };
    return { d: pathLine(m.path, toScreen(m, frame.value)), strokeOpacity: m.alpha, strokeWidth: thickness(m, frame.value.w) };
  });
  return (
    <>
      <Animated.View style={[s.mark, body]} />
      {free && (
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <APath {...pen} stroke={color} animatedProps={line} />
        </Svg>
      )}
    </>
  );
}

// Above the page: what the finger is drawing, and the selected highlight's handles.
// The page itself always draws the saved highlights, so selecting one can't hide it.
type LiveProps = { shape: SharedValue<Live | null>; frame: SharedValue<Frame | null>; selected: Mark | null; free: boolean; color: string; width: number };
export function LiveMark({ shape, frame, selected, free, color, width }: LiveProps) {
  const grips = useDerivedValue(() => {
    const m = shape.value?.held ? shape.value : selected; // a new stroke has nothing selected until it is finished
    return m && frame.value ? gripsOf(m, frame.value, width) : null;
  });
  const start = useAnimatedStyle(() => ({
    opacity: grips.value ? 1 : 0,
    transform: [{ translateX: (grips.value?.start.x ?? 0) - GRIP / 2 }, { translateY: (grips.value?.start.y ?? 0) - GRIP / 2 }],
  }));
  const end = useAnimatedStyle(() => ({
    opacity: grips.value ? 1 : 0,
    transform: [{ translateX: (grips.value?.end.x ?? 0) - GRIP / 2 }, { translateY: (grips.value?.end.y ?? 0) - GRIP / 2 }],
  }));
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Moving shape={shape} frame={frame} free={free} color={color} />
      <Animated.View style={[s.grip, start]} />
      <Animated.View style={[s.grip, end]} />
    </View>
  );
}

// Zoom bubble and pointer. children: the page (with its watermark), LENS_ZOOM times as
// big as `page`. Stays mounted while highlighting, so the picture is ready at the first touch.
type LensProps = {
  aim: SharedValue<Point | null>; // null = hidden
  frame: SharedValue<Frame | null>; // of the page under the pointer
  shape: SharedValue<Live | null>;
  free: boolean;
  zoom: SharedValue<number>; // of the reader
  color: string;
  width: number; // reading area
  page: { width: number; height: number };
  ratio: number;
  night: boolean;
  children: React.ReactNode;
};
export function Lens({ aim, frame, shape, free, zoom, color, width, page, ratio, night, children }: LensProps) {
  const big = { width: page.width * LENS_ZOOM, height: page.height * LENS_ZOOM };
  const w = Math.min(big.width, big.height / ratio);
  const h = w * ratio;
  const left = (big.width - w) / 2;
  const top = (big.height - h) / 2;

  const bubble = useAnimatedStyle(() => {
    if (!aim.value) return { opacity: 0 };
    const { x, y } = aim.value;
    const room = y > LENS.h + LENS_UP + 8; // else in the top corner away from the finger
    const tx = room ? Math.min(width - LENS.w - 8, Math.max(8, x - LENS.w / 2)) : x < width / 2 ? width - LENS.w - 8 : 8;
    return { opacity: 1, transform: [{ translateX: tx }, { translateY: room ? y - LENS.h - LENS_UP : 8 }] };
  });
  // The page as the bubble shows it.
  const inner = useDerivedValue<Frame | null>(() => {
    if (!aim.value || !frame.value) return null;
    const p = toPage(aim.value, frame.value);
    const k = Math.max(1, (zoom.value * 1.5) / LENS_ZOOM); // always bigger than the page itself
    return { w: k * w, h: k * h, cx: LENS.w / 2 + k * w * (0.5 - p.x), cy: LENS.h / 2 + k * h * (0.5 - p.y) };
  });
  const inside = useAnimatedStyle(() => {
    const f = inner.value;
    if (!f) return {};
    const k = f.w / w;
    return { transform: [{ translateX: f.cx - f.w / 2 - k * left }, { translateY: f.cy - f.h / 2 - k * top }, { scale: k }] };
  });
  const pointer = useAnimatedStyle(() =>
    aim.value ? { opacity: 1, transform: [{ translateX: aim.value.x - 7 }, { translateY: aim.value.y - 7 }] } : { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }] }
  );

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[s.pointer, { borderColor: color }, pointer]} />
      <Animated.View style={[s.lens, night && s.lensNight, bubble]}>
        <Animated.View style={[s.inside, big, inside]}>{children}</Animated.View>
        <View style={s.over}>
          <Moving shape={shape} frame={inner} free={free} color={color} />
        </View>
        <View style={[s.cross, { left: LENS.w / 2 - LENS.border - 9, top: LENS.h / 2 - LENS.border - 0.75, width: 18, height: 1.5 }]} />
        <View style={[s.cross, { left: LENS.w / 2 - LENS.border - 0.75, top: LENS.h / 2 - LENS.border - 9, width: 1.5, height: 18 }]} />
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  mark: { position: "absolute", borderRadius: 2 },
  free: { position: "absolute" },
  dot: { position: "absolute", borderRadius: radius.pill, backgroundColor: colors.primary },
  grip: {
    position: "absolute", left: 0, top: 0, width: GRIP, height: GRIP, borderRadius: radius.pill,
    backgroundColor: colors.primary, borderWidth: 3, borderColor: colors.white, boxShadow: "0 1px 4px rgba(0,0,0,0.35)",
  },
  pointer: { position: "absolute", left: 0, top: 0, width: 14, height: 14, borderRadius: radius.pill, borderWidth: 2.5 },
  lens: {
    position: "absolute", left: 0, top: 0, width: LENS.w, height: LENS.h, overflow: "hidden", borderRadius: radius.lg,
    borderWidth: LENS.border, borderColor: colors.primary, backgroundColor: colors.white,
  },
  lensNight: { borderColor: "#a5a5ff", backgroundColor: colors.nightCard },
  inside: { position: "absolute", left: -LENS.border, top: -LENS.border, transformOrigin: "top left" },
  over: { position: "absolute", left: -LENS.border, top: -LENS.border, width: LENS.w, height: LENS.h },
  cross: { position: "absolute", backgroundColor: colors.primaryDeep, opacity: 0.7 },
});
