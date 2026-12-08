import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AuthBackdrop, EyeIcon, Float, GoogleLogo, Headphones } from "../components/AuthScene";
import { AnimatedLogo } from "../components/Logo";
import { openingIsOver } from "../components/Opening";
import { errorText } from "../lib/api";
import { useScreen } from "../lib/screen";
import { useSession } from "../lib/session";
import { colors, fonts } from "../lib/theme";

// Same look as the website's /auth on a phone, minus the Register tab (no
// sign-up in the app). The same messages appear for every email, so nobody can
// find out whether an account exists.
const LINK_SENT = "Check your email for a login link.";
const BAD_LOGIN = "Email or password is incorrect.";

export default function Login() {
  const { signInWithPassword, signInWithGoogle, signInWithLink, emailLoginLink } = useSession();
  const { landscape } = useScreen();
  // Opened from the emailed login link: lorehub://login?token_hash=...
  const { token_hash: tokenHash } = useLocalSearchParams<{ token_hash?: string }>();
  const usedLink = useRef<string | null>(null);
  const [linkSent, setLinkSent] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [errs, setErrs] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [playLogo] = useState(openingIsOver); // not right after the opening already played it
  const [focus, setFocus] = useState<"email" | "password" | null>(null);

  const emailError = () =>
    !email.trim() ? "Email is required" : !/^\S+@\S+\.\S+$/.test(email.trim()) ? "Enter a valid email address" : undefined;

  // Runs a sign-in, showing the server's message if it fails.
  const attempt = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      if ((await run()) === "bad") setError(BAD_LOGIN);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!tokenHash || usedLink.current === tokenHash) return;
    usedLink.current = tokenHash;
    attempt(() => signInWithLink(tokenHash)).then(() => {});
  }, [tokenHash]); // eslint-disable-line react-hooks/exhaustive-deps -- once per link

  const submit = () => {
    const e = { email: emailError(), password: password ? undefined : "Password is required" };
    setErrs(e);
    if (e.email || e.password) return;
    attempt(() => signInWithPassword(email, password));
  };

  // The API emails a link only if the account exists; the reply is the same either way.
  const sendLink = () => {
    const e = emailError();
    setErrs({ email: e });
    if (e) return;
    attempt(async () => {
      await emailLoginLink(email);
      setLinkSent(true);
    });
  };

  return (
    <View style={s.screen}>
      <AuthBackdrop />
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView contentContainerStyle={[s.side, landscape && s.sideWide]} keyboardShouldPersistTaps="handled">
            <View style={s.logoWrap}>
              <AnimatedLogo width={(46 * 900) / 287} play={playLogo} />
              <Float dur={6.8} delay={-3.5} tilt={-20} style={s.headphones}>
                <Headphones color="#ff9f43" accent="#e67e22" />
              </Float>
            </View>

            <View style={s.card}>
              {linkSent ? (
                <>
                  <Text style={s.title}>Check your email</Text>
                  <Text style={s.subtitle}>{LINK_SENT} Open it on this phone to sign in.</Text>
                  <Pressable style={s.submit} onPress={() => setLinkSent(false)}>
                    <Text style={s.submitText}>Back to login</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Text style={s.title}>Welcome back</Text>
                  <Text style={s.subtitle}>Log in to continue your prep.</Text>

                  <View style={{ gap: 8 }}>
                    <Pressable style={s.social} onPress={() => attempt(signInWithGoogle)} disabled={busy}>
                      <GoogleLogo />
                      <Text style={s.socialText}>Continue with Google</Text>
                    </Pressable>
                    {/* Apple sign-in hidden until built (user decision 2026-12-06). */}
                  </View>

                  <View style={s.divider}>
                    <View style={s.rule} />
                    <Text style={s.or}>or</Text>
                    <View style={s.rule} />
                  </View>

                  {!!error && <Text style={s.error}>{error}</Text>}

                  <View style={s.field}>
                    <Text style={s.label}>Email</Text>
                    <TextInput
                      style={[s.input, focus === "email" && s.inputFocus, errs.email && s.inputBad]}
                      value={email}
                      onChangeText={(v) => {
                        setEmail(v);
                        if (errs.email) setErrs((f) => ({ ...f, email: undefined }));
                      }}
                      onFocus={() => setFocus("email")}
                      onBlur={() => setFocus(null)}
                      autoCapitalize="none"
                      autoComplete="email"
                      keyboardType="email-address"
                      textContentType="emailAddress"
                      returnKeyType="next"
                    />
                    {errs.email && <Text style={s.fieldError}>{errs.email}</Text>}
                  </View>

                  <View style={s.field}>
                    <Text style={s.label}>Password</Text>
                    <View>
                      <TextInput
                        style={[s.input, { paddingRight: 46 }, focus === "password" && s.inputFocus, errs.password && s.inputBad]}
                        value={password}
                        onChangeText={(v) => {
                          setPassword(v);
                          if (errs.password) setErrs((f) => ({ ...f, password: undefined }));
                        }}
                        onFocus={() => setFocus("password")}
                        onBlur={() => setFocus(null)}
                        secureTextEntry={!show}
                        autoComplete="current-password"
                        textContentType="password"
                        returnKeyType="go"
                        onSubmitEditing={submit}
                      />
                      <Pressable style={s.eye} onPress={() => setShow((v) => !v)} accessibilityLabel={show ? "Hide password" : "Show password"}>
                        <EyeIcon open={show} color={colors.inkSoft} />
                      </Pressable>
                    </View>
                    {errs.password && <Text style={s.fieldError}>{errs.password}</Text>}
                  </View>

                  <Pressable style={s.forgot} onPress={sendLink} hitSlop={6}>
                    <Text style={s.forgotText}>Forgot password?</Text>
                  </Pressable>

                  <Pressable style={({ pressed }) => [s.submit, pressed && { backgroundColor: colors.primaryDeep, transform: [{ translateY: 1 }] }]} onPress={submit} disabled={busy}>
                    {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.submitText}>Login</Text>}
                  </Pressable>
                </>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

// Values from web globals.css ".auth-*" at max-width 900px.
const display = { fontFamily: fonts.display, fontWeight: "600" as const };
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  side: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 18 },
  sideWide: { flexDirection: "row", gap: 48 }, // logo beside the card
  logoWrap: { marginBottom: 12 },
  headphones: { width: 44, aspectRatio: 1, top: -10, right: 10, zIndex: 2, shadowOpacity: 0.18, shadowRadius: 4, shadowOffset: { width: 0, height: 6 } },
  card: {
    width: "100%",
    maxWidth: 324,
    flexShrink: 1,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 18,
    paddingVertical: 16,
    paddingHorizontal: 14,
    boxShadow: "0 14px 30px -16px rgba(83, 82, 237, 0.45)",
  },
  title: { fontFamily: fonts.display, fontWeight: "700", fontSize: 19, letterSpacing: -0.38, color: colors.ink, marginBottom: 3 },
  subtitle: { fontFamily: fonts.body, fontSize: 12.5, color: colors.inkSoft, marginBottom: 12 },
  social: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: 40,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  socialText: { ...display, fontSize: 16, color: colors.ink },
  divider: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 10 },
  rule: { flex: 1, height: 1, backgroundColor: colors.line },
  or: { fontFamily: fonts.bodyBold, fontSize: 11.5, color: colors.inkSoft },
  error: {
    backgroundColor: "#fff0f0",
    borderWidth: 1.5,
    borderColor: "#ffd6d6",
    color: "#c73434",
    fontFamily: fonts.body,
    fontSize: 13.5,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 16,
    overflow: "hidden",
  },
  field: { marginBottom: 9 },
  label: { fontFamily: fonts.body, fontSize: 12.5, color: colors.ink, marginBottom: 3 },
  input: {
    paddingVertical: 9,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.line,
    fontSize: 16,
    fontFamily: fonts.body,
    color: colors.ink,
    backgroundColor: colors.white,
  },
  inputFocus: { borderColor: colors.primary },
  inputBad: { borderColor: colors.coral },
  fieldError: { color: "#c73434", fontFamily: fonts.bodyBold, fontSize: 12.5, marginTop: 5 },
  eye: { position: "absolute", right: 6, top: 0, bottom: 0, justifyContent: "center", padding: 8 },
  forgot: { alignSelf: "flex-end", marginTop: -3, marginBottom: 10 },
  forgotText: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.primaryDeep },
  submit: {
    marginTop: 6,
    minHeight: 42,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
    boxShadow: "0 14px 30px -16px rgba(83, 82, 237, 0.45)",
  },
  submitText: { ...display, fontSize: 14.5, color: colors.white },
});
