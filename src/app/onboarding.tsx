import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Body, Button, Field, H1, Rise } from "../components/ui";
import { errorText } from "../lib/api";
import { missingSteps, useSession } from "../lib/session";
import { colors, fonts, radius } from "../lib/theme";

// Name -> phone -> password, only the missing ones, no skip. Each step saves on its own
// (same as the website wizard), so quitting halfway keeps what was entered.
const COPY = {
  name: { title: "What's your name?", hint: "We use it on your account.", placeholder: "Full name" },
  phone: { title: "Your phone number", hint: "For order help on WhatsApp.", placeholder: "10-digit mobile number" },
  password: { title: "Set a password", hint: "At least 8 characters. Use it to sign in next time.", placeholder: "New password" },
};

export default function Onboarding() {
  const { user, saveProfile } = useSession();
  const [steps] = useState(() => (user ? missingSteps(user) : []));
  const [i, setI] = useState(0);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const step = steps[i];
  if (!step) return null;

  const clean = step === "phone" ? value.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "") : value.trim();
  const valid = step === "name" ? clean.length >= 2 : step === "phone" ? /^[6-9]\d{9}$/.test(clean) : value.length >= 8;

  // Each step saves on the API before moving on.
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await saveProfile(step === "name" ? { fullName: clean } : step === "phone" ? { phone: clean } : { password: value });
      setValue("");
      setI(i + 1);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {/* Scrolls: sideways the keyboard leaves very little room. */}
        <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
        <View style={s.dots}>
          {steps.map((k, n) => (
            <View key={k} style={[s.dot, n <= i && s.dotOn]} />
          ))}
        </View>
        <Text style={s.count}>
          Step {i + 1} of {steps.length}
        </Text>
        <Rise key={step} i={0} style={{ gap: 14 }}>
          <H1>{COPY[step].title}</H1>
          <Body>{COPY[step].hint}</Body>
          <Field
            placeholder={COPY[step].placeholder}
            value={value}
            onChangeText={setValue}
            autoFocus
            secureTextEntry={step === "password"}
            keyboardType={step === "phone" ? "phone-pad" : "default"}
            autoCapitalize={step === "name" ? "words" : "none"}
            textContentType={step === "name" ? "name" : step === "phone" ? "telephoneNumber" : "newPassword"}
            onSubmitEditing={() => valid && !busy && save()}
          />
          {!!error && <Text style={s.error}>{error}</Text>}
          <Button label={i === steps.length - 1 ? "Finish" : "Next"} disabled={!valid || busy} onPress={save} />
        </Rise>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  wrap: { flexGrow: 1, width: "100%", maxWidth: 528, alignSelf: "center", justifyContent: "center", padding: 24, gap: 10 },
  dots: { flexDirection: "row", gap: 8 },
  dot: { flex: 1, height: 6, borderRadius: radius.pill, backgroundColor: colors.line },
  dotOn: { backgroundColor: colors.primary },
  count: { fontFamily: fonts.body, color: colors.inkSoft, marginBottom: 12 },
  error: { fontFamily: fonts.bodyBold, color: "#c73434", fontSize: 13 },
});
