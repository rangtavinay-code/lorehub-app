import type { ReactNode } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { ORIENTATIONS } from "../lib/screen";
import { colors, fonts, houseEasing, radius, shadow } from "../lib/theme";

// Website "rise" entrance: fade + slide up with the house easing, staggered by index.
export function Rise({ i = 0, children, style }: { i?: number; children: ReactNode; style?: ViewStyle }) {
  return (
    <Animated.View entering={FadeInDown.duration(550).delay(i * 70).easing(houseEasing)} style={style}>
      {children}
    </Animated.View>
  );
}

type BtnProps = {
  label: string;
  onPress: () => void;
  variant?: "primary" | "soft" | "outline" | "danger";
  loading?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
};

export function Button({ label, onPress, variant = "primary", loading, disabled, icon }: BtnProps) {
  const v = btn[variant];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.btn,
        v.box,
        variant === "primary" && shadow,
        { opacity: disabled ? 0.5 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.text.color} />
      ) : (
        <>
          {icon}
          <Text style={[s.btnText, v.text]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Field(props: TextInputProps) {
  return <TextInput placeholderTextColor={colors.inkSoft} {...props} style={[s.field, props.style]} />;
}

// Centre popup. Scrolls, because sideways the keyboard leaves very little room.
export function Dialog({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} supportedOrientations={ORIENTATIONS}>
      <ScrollView style={s.backdrop} contentContainerStyle={s.dialogWrap} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={s.dialog}>{children}</View>
      </ScrollView>
    </Modal>
  );
}

export const H1 = ({ children }: { children: ReactNode }) => <Text style={s.h1}>{children}</Text>;
export const Body = ({ children, style }: { children: ReactNode; style?: object }) => (
  <Text style={[s.body, style]}>{children}</Text>
);

const btn = {
  primary: { box: { backgroundColor: colors.primary }, text: { color: colors.white } },
  soft: { box: { backgroundColor: colors.primarySoft }, text: { color: colors.primaryDeep } },
  outline: { box: { borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.white }, text: { color: colors.ink } },
  danger: { box: { borderWidth: 1.5, borderColor: "#f3c4cb", backgroundColor: colors.white }, text: { color: "#d1364a" } },
};

const s = StyleSheet.create({
  btn: {
    minHeight: 52,
    borderRadius: radius.pill,
    paddingHorizontal: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  btnText: { fontFamily: fonts.display, fontSize: 16, fontWeight: "700" },
  field: {
    minHeight: 52,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 20,
    fontSize: 16,
    fontFamily: fonts.body,
    color: colors.ink,
  },
  backdrop: { flex: 1, backgroundColor: "rgba(22,22,58,.45)" },
  dialogWrap: { flexGrow: 1, justifyContent: "center", padding: 24 },
  dialog: { width: "100%", maxWidth: 440, alignSelf: "center", backgroundColor: colors.white, borderRadius: radius.xl, padding: 20, gap: 12 },
  h1: { fontFamily: fonts.display, fontSize: 28, fontWeight: "700", color: colors.ink, letterSpacing: -0.5 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
});
