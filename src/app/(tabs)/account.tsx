import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Body, Button, Dialog, Field, H1, Rise } from "../../components/ui";
import { api, errorText } from "../../lib/api";
import { formatDate, type Book } from "../../lib/library";
import { useScreen } from "../../lib/screen";
import { useSession } from "../../lib/session";
import { colors, fonts, radius } from "../../lib/theme";

const WHATSAPP = "https://wa.me/918544715162";
const PRIVACY = "https://lorehub.in/privacy-policy";
const TERMS = "https://lorehub.in/terms-and-conditions";

export default function Account() {
  const { user, books, signOut, deleteAccount, reloadBooks } = useSession();
  const { landscape } = useScreen();
  const col = [s.col, landscape && { flex: 1 }];
  // Which password popup is open: change it, or confirm account deletion.
  const [dialog, setDialog] = useState<"password" | "delete" | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);

  const close = () => {
    setDialog(null);
    setCurrent("");
    setNext("");
  };

  const logOut = () =>
    Alert.alert("Log out?", "Your downloads and reading progress on this phone will be deleted.", [
      { text: "Cancel", style: "cancel" },
      { text: "Log out", style: "destructive", onPress: signOut },
    ]);

  // Store rules require this button. The API blocks the account and wipes
  // personal details; orders stay (without your name) for tax records.
  const askDelete = () =>
    Alert.alert("Delete account?", "This permanently deletes your account and your access to all books. It cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Continue", style: "destructive", onPress: () => setDialog("delete") },
    ]);

  const run = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await work();
      close();
      if (done) Alert.alert(done);
    } catch (e) {
      Alert.alert("Something went wrong", errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const cancelSub = (b: Book) =>
    Alert.alert(
      "Cancel subscription?",
      "Autopay stops now. You keep reading every month you already paid for.",
      [
        { text: "Keep it", style: "cancel" },
        {
          text: "Cancel subscription",
          style: "destructive",
          onPress: () =>
            run(async () => {
              await api(`/api/subscriptions/${b.subscriptionId}/cancel`, { method: "POST" });
              await reloadBooks();
            }, "Subscription cancelled"),
        },
      ]
    );

  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
      <ScrollView contentContainerStyle={s.wrap}>
        <Rise i={0}>
          <H1>Account</H1>
        </Rise>

        {/* Sideways: details on the left, buttons on the right. */}
        <View style={[s.col, landscape && { flexDirection: "row" }]}>
          <View style={col}>
            <Rise i={1} style={s.card}>
              <Row label="Name" value={user?.name ?? "—"} />
              <Row label="Email" value={user?.email ?? "—"} line />
              <Row label="Phone" value={user?.phone ?? "—"} line />
            </Rise>

            <Rise i={2} style={s.card}>
              <Text style={s.cardTitle}>Your purchases</Text>
              {books.length === 0 ? (
                <Body>Nothing here yet.</Body>
              ) : (
                books.map((b, n) => (
                  <View key={b.id} style={[s.purchase, n > 0 && s.line]}>
                    <Text style={s.pTitle}>{b.title}</Text>
                    <Text style={s.pSub}>
                      {b.subtitle}
                      {b.accessTill ? ` · Access till ${formatDate(b.accessTill)}` : ""}
                    </Text>
                    {b.subscriptionId && (
                      <Pressable onPress={() => cancelSub(b)} hitSlop={6} style={{ marginTop: 6 }}>
                        <Text style={s.cancel}>Cancel subscription</Text>
                      </Pressable>
                    )}
                  </View>
                ))
              )}
            </Rise>
          </View>
          <View style={col}>
            <Rise i={3} style={{ gap: 10 }}>
              <Button
                label="WhatsApp support"
                variant="soft"
                icon={<Ionicons name="logo-whatsapp" size={20} color={colors.primaryDeep} />}
                onPress={() => Linking.openURL(WHATSAPP)}
              />
              <Button label="Change password" variant="outline" onPress={() => setDialog("password")} />
              <Button label="Log out" variant="outline" onPress={logOut} />
              <Button label="Delete account" variant="danger" onPress={askDelete} />
            </Rise>

            <Rise i={4} style={s.legal}>
              <Pressable onPress={() => Linking.openURL(PRIVACY)} hitSlop={8}>
                <Text style={s.legalText}>Privacy policy</Text>
              </Pressable>
              <Text style={s.legalText}>·</Text>
              <Pressable onPress={() => Linking.openURL(TERMS)} hitSlop={8}>
                <Text style={s.legalText}>Terms</Text>
              </Pressable>
            </Rise>
          </View>
        </View>
      </ScrollView>

      <Dialog open={!!dialog} onClose={close}>
            <Text style={s.cardTitle}>{dialog === "delete" ? "Enter your password to delete" : "Change password"}</Text>
            <Field placeholder="Current password" secureTextEntry value={current} onChangeText={setCurrent} autoFocus textContentType="password" />
            {dialog === "password" ? (
              <>
                <Field placeholder="New password (8+ characters)" secureTextEntry value={next} onChangeText={setNext} textContentType="newPassword" />
                <Button
                  label="Save"
                  disabled={busy || !current || next.length < 8}
                  onPress={() =>
                    run(
                      () => api("/api/auth/change-password", { method: "PATCH", body: { currentPassword: current, newPassword: next } }),
                      "Password changed"
                    )
                  }
                />
              </>
            ) : (
              <Button label="Delete my account" variant="danger" disabled={busy || !current} onPress={() => run(() => deleteAccount(current))} />
            )}
            <Button label="Cancel" variant="outline" onPress={close} />
      </Dialog>
    </SafeAreaView>
  );
}

function Row({ label, value, line }: { label: string; value: string; line?: boolean }) {
  return (
    <View style={[s.row, line && s.line]}>
      <Text style={s.label}>{label}</Text>
      <Text style={s.value} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 20, gap: 16 },
  col: { gap: 16 },
  card: { backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 16 },
  cardTitle: { fontFamily: fonts.display, fontWeight: "700", fontSize: 16, color: colors.ink, marginBottom: 8 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 10 },
  line: { borderTopWidth: 1, borderTopColor: colors.primarySoft },
  label: { fontFamily: fonts.body, color: colors.inkSoft },
  value: { fontFamily: fonts.bodyBold, color: colors.ink, flexShrink: 1 },
  purchase: { paddingVertical: 10 },
  pTitle: { fontFamily: fonts.display, fontWeight: "600", color: colors.ink, fontSize: 15 },
  pSub: { fontFamily: fonts.body, color: colors.inkSoft, fontSize: 12, marginTop: 2 },
  cancel: { fontFamily: fonts.bodyBold, color: colors.coral, fontSize: 13 },
  legal: { flexDirection: "row", justifyContent: "center", gap: 8, marginTop: 4 },
  legalText: { fontFamily: fonts.body, color: colors.inkSoft, fontSize: 13 },
});
