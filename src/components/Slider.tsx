import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { colors, radius } from "../lib/theme";

const THUMB = 24;

// A sliding bar. onChange runs while the finger moves, onEnd once when it lifts.
type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  color: string;
  fill?: string; // inside the round handle
  night: boolean;
  onChange: (value: number) => void;
  onEnd?: (value: number) => void;
};
export function Slider({ label, value, min, max, step, color, fill, night, onChange, onEnd }: Props) {
  const [width, setWidth] = useState(0);
  const start = useRef(0); // finger's page position minus its place on the bar
  const last = useRef(value);
  const part = Math.min(1, Math.max(0, (value - min) / (max - min)));
  const room = Math.max(1, width - THUMB);

  const set = (to: number) => {
    const next = Math.min(max, Math.max(min, Number((Math.round(to / step) * step).toFixed(4))));
    if (next !== last.current) onChange(next);
    last.current = next;
  };
  const drag = (x: number) => set(min + ((x - THUMB / 2) / room) * (max - min));
  const end = () => onEnd?.(last.current);

  return (
    <View
      style={s.slider}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        last.current = value;
        start.current = e.nativeEvent.pageX - e.nativeEvent.locationX;
        drag(e.nativeEvent.locationX);
      }}
      onResponderMove={(e) => drag(e.nativeEvent.pageX - start.current)}
      onResponderRelease={end}
      onResponderTerminate={end}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(part * 100) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => {
        last.current = value;
        set(value + ((max - min) / 10) * (e.nativeEvent.actionName === "increment" ? 1 : -1));
        end();
      }}
    >
      {/* Not touchable, so the finger's place is always measured on the bar itself. */}
      <View pointerEvents="none" style={[s.track, night && { backgroundColor: "#2c2c55" }]}>
        <View style={{ height: 6, width: part * room + THUMB / 2, backgroundColor: color }} />
      </View>
      <View pointerEvents="none" style={[s.thumb, { left: part * room, borderColor: color }]}>
        {!!fill && <View style={{ flex: 1, backgroundColor: fill }} />}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  slider: { flex: 1, height: 42, justifyContent: "center" },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.primarySoft, overflow: "hidden" },
  thumb: { position: "absolute", top: 9, width: THUMB, height: THUMB, borderRadius: radius.pill, borderWidth: 2.5, backgroundColor: colors.white, overflow: "hidden" },
});
