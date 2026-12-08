// Port of the website's /auth phone layout (web/app/auth/page.tsx + globals.css
// ".auth-*" rules at max-width 900px): rising purple bubbles, floating books,
// page sheet, and the headphones perched on the logo. Same SVGs, sizes,
// positions and timings as the site.
import { useEffect, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { colors } from "../lib/theme";

export function ClosedBook({ color, accent }: { color: string; accent: string }) {
  return (
    <Svg viewBox="0 0 64 64" width="100%" height="100%">
      <Rect x="12" y="8" width="42" height="50" rx="6" fill={color} />
      <Rect x="12" y="8" width="10" height="50" rx="5" fill={accent} />
      <Rect x="48" y="12" width="4" height="42" rx="2" fill="#fff" opacity={0.85} />
      <Rect x="28" y="20" width="18" height="3.5" rx="1.75" fill="#fff" opacity={0.9} />
      <Rect x="28" y="28" width="12" height="3.5" rx="1.75" fill="#fff" opacity={0.6} />
    </Svg>
  );
}

export function OpenBook({ color, page }: { color: string; page: string }) {
  return (
    <Svg viewBox="0 0 80 56" width="100%" height="100%">
      <Path
        d="M40 10C33 4 22 2 8 4c-2.4.3-4 2.3-4 4.7V42c0 2.8 2.4 5 5.2 4.7 12-1.4 22 .5 30.8 5.3 8.8-4.8 18.8-6.7 30.8-5.3 2.8.3 5.2-1.9 5.2-4.7V8.7c0-2.4-1.6-4.4-4-4.7-14-2-25 0-32 6Z"
        fill={color}
      />
      <Path d="M40 14C34 9 24.5 7.2 12.5 8.8c-1.5.2-2.5 1.4-2.5 2.9V38c0 1.8 1.6 3.2 3.4 3 10-1 19 .7 26.6 4.6V14Z" fill={page} />
      <Path d="M40 14c6-5 15.5-6.8 27.5-5.2 1.5.2 2.5 1.4 2.5 2.9V38c0 1.8-1.6 3.2-3.4 3-10-1-19 .7-26.6 4.6V14Z" fill="#fff" />
      <Rect x="16" y="16" width="16" height="2.6" rx="1.3" fill={color} opacity={0.45} />
      <Rect x="16" y="22" width="13" height="2.6" rx="1.3" fill={color} opacity={0.3} />
      <Rect x="16" y="28" width="15" height="2.6" rx="1.3" fill={color} opacity={0.3} />
      <Rect x="47" y="16" width="16" height="2.6" rx="1.3" fill={color} opacity={0.45} />
      <Rect x="47" y="22" width="14" height="2.6" rx="1.3" fill={color} opacity={0.3} />
      <Rect x="47" y="28" width="11" height="2.6" rx="1.3" fill={color} opacity={0.3} />
    </Svg>
  );
}

function PageSheet({ color }: { color: string }) {
  return (
    <Svg viewBox="0 0 48 60" width="100%" height="100%">
      <Path d="M8 6a4 4 0 0 1 4-4h18l10 10v42a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V6Z" fill="#fff" stroke={color} strokeWidth="2.5" />
      <Path d="M30 2v6a4 4 0 0 0 4 4h6L30 2Z" fill={color} opacity={0.55} />
      <Rect x="14" y="20" width="20" height="3" rx="1.5" fill={color} opacity={0.5} />
      <Rect x="14" y="28" width="16" height="3" rx="1.5" fill={color} opacity={0.35} />
      <Rect x="14" y="36" width="18" height="3" rx="1.5" fill={color} opacity={0.35} />
    </Svg>
  );
}

export function Headphones({ color, accent }: { color: string; accent: string }) {
  return (
    <Svg viewBox="0 0 64 64" width="100%" height="100%">
      <Path d="M8 34C8 18.5 18.5 8 32 8s24 10.5 24 26" stroke={color} strokeWidth="6" strokeLinecap="round" fill="none" />
      <Rect x="4" y="30" width="14" height="22" rx="7" fill={color} />
      <Rect x="46" y="30" width="14" height="22" rx="7" fill={color} />
      <Rect x="8" y="35" width="6" height="12" rx="3" fill={accent} opacity={0.85} />
      <Rect x="50" y="35" width="6" height="12" rx="3" fill={accent} opacity={0.85} />
    </Svg>
  );
}

export function GoogleLogo() {
  return (
    <Svg width={18} height={18} viewBox="0 0 18 18">
      <Path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92a8.78 8.78 0 0 0 2.68-6.62Z" />
      <Path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86a5.4 5.4 0 0 1-5.05-3.71H.96v2.33A9 9 0 0 0 9 18Z" />
      <Path fill="#FBBC05" d="M3.95 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l2.99-2.33Z" />
      <Path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.96l2.99 2.33A5.4 5.4 0 0 1 9 3.58Z" />
    </Svg>
  );
}

export function EyeIcon({ open, color }: { open: boolean; color: string }) {
  const p = { stroke: color, strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" };
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      {open ? (
        <>
          <Path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" {...p} />
          <Path d="M10.73 5.08A10.4 10.4 0 0 1 12 5c7 0 10 7 10 7a13.2 13.2 0 0 1-1.67 2.68" {...p} />
          <Path d="M6.61 6.61A13.5 13.5 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" {...p} />
          <Path d="M2 2 22 22" {...p} />
        </>
      ) : (
        <>
          <Path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" {...p} />
          <Circle cx="12" cy="12" r="3" {...p} />
        </>
      )}
    </Svg>
  );
}

// Seconds; negative delay = already part-way through, like CSS.
const PARTICLES: [left: number, dur: number, delay: number, size: number][] = [
  [4, 14, -3, 6], [8, 13, 0, 5], [13, 16, -7, 8], [18, 17, -4, 7], [23, 12.5, -12, 5], [29, 12, -9, 4],
  [35, 19, -13, 4], [38, 15, -1.5, 7], [41, 18, -2, 6], [46, 13.5, -10, 8], [52, 14, -11, 5], [57, 16.5, -5.5, 6],
  [63, 16, -6, 7], [67, 12, -14, 4], [72, 12.5, -1, 4], [76, 17.5, -8.5, 8], [81, 15, -8, 6], [85, 13, -2.5, 5],
  [90, 13.5, -5, 5], [94, 18.5, -11.5, 7], [50, 20, -16, 6], [26, 14.5, -6.5, 6], [2, 15.5, -9.5, 5], [6, 12.8, -13.5, 7],
  [11, 17.2, -2.2, 4], [16, 13.8, -10.5, 6], [21, 18.2, -5.2, 8], [31, 14.2, -15, 5], [33, 16.8, -0.8, 7], [44, 12.2, -7.8, 4],
  [48, 15.8, -12.5, 6], [55, 13.2, -3.8, 8], [60, 17.8, -9, 5], [65, 14.8, -14.5, 6], [70, 12.4, -4.5, 7], [74, 16.2, -11, 4],
  [79, 13.6, -6.8, 6], [83, 18.8, -1.8, 5], [88, 14.4, -8.2, 7], [92, 12.6, -12, 4], [96, 16.4, -3.2, 6], [98, 13.4, -15.5, 5],
];

// lh-auth-rise: linear, loops; opacity 0 -> .45 (12%) -> .28 (85%) -> 0.
function Particle({ left, dur, delay, size, height }: { left: number; dur: number; delay: number; size: number; height: number }) {
  const t = useSharedValue(((-delay) % dur) / dur);
  useEffect(() => {
    const ms = dur * 1000;
    const linear = Easing.linear;
    t.value = withSequence(
      withTiming(1, { duration: (1 - t.value) * ms, easing: linear }),
      withRepeat(withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: ms, easing: linear })), -1)
    );
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- start once
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 0.12, 0.85, 1], [0, 0.45, 0.28, 0]),
    transform: [{ translateY: -1.05 * height * t.value }],
  }));
  return <Animated.View style={[s.particle, { left: `${left}%`, width: size, height: size }, style]} />;
}

// lh-auth-float: ease-in-out, alternate; lift 16px and turn 3deg past its tilt.
export function Float({ dur, delay = 0, tilt, style, children }: { dur: number; delay?: number; tilt: number; style: ViewStyle; children: ReactNode }) {
  const ms = dur * 1000;
  const start = ((-delay) % (2 * dur)) / dur; // 0..2 through one there-and-back
  const t = useSharedValue(start <= 1 ? start : 2 - start);
  useEffect(() => {
    const ease = Easing.inOut(Easing.ease);
    const goingUp = start <= 1;
    const first = withTiming(goingUp ? 1 : 0, { duration: (goingUp ? 1 - t.value : t.value) * ms, easing: ease });
    t.value = withSequence(first, withRepeat(withTiming(goingUp ? 0 : 1, { duration: ms, easing: ease }), -1, true));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- start once
  const anim = useAnimatedStyle(() => ({
    transform: [{ translateY: -16 * t.value }, { rotate: `${tilt + 3 * t.value}deg` }],
  }));
  return <Animated.View style={[s.float, style, anim]}>{children}</Animated.View>;
}

export function AuthBackdrop() {
  const { height } = useWindowDimensions();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {PARTICLES.map(([left, dur, delay, size], i) => (
        <Particle key={i} left={left} dur={dur} delay={delay} size={size} height={height} />
      ))}
      <Float dur={7} tilt={-4} style={{ width: 116, aspectRatio: 80 / 56, top: "4%", left: "5%" }}>
        <OpenBook color={colors.primary} page={colors.primarySoft} />
      </Float>
      <Float dur={6} delay={-2} tilt={6} style={{ width: 66, aspectRatio: 1, top: "7%", right: "8%" }}>
        <ClosedBook color={colors.sun} accent="#f4b000" />
      </Float>
      <Float dur={8} delay={-4} tilt={-7} style={{ width: 70, aspectRatio: 1, bottom: "4%", left: "7%" }}>
        <ClosedBook color={colors.coral} accent="#e14f4f" />
      </Float>
      <Float dur={6.5} delay={-1} tilt={8} style={{ width: 64, aspectRatio: 48 / 60, bottom: "5%", right: "7%" }}>
        <PageSheet color="#6fd3a4" />
      </Float>
    </View>
  );
}

const s = StyleSheet.create({
  particle: { position: "absolute", bottom: -12, borderRadius: 999, backgroundColor: colors.primary },
  // drop-shadow(0 10px 14px rgba(83,82,237,.16)); iOS shadows follow the SVG's shape.
  float: { position: "absolute", shadowColor: colors.primary, shadowOpacity: 0.16, shadowRadius: 7, shadowOffset: { width: 0, height: 10 } },
});
