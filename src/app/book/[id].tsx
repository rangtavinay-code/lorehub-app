import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BookProgress } from "../../components/BookProgress";
import { LogoSpinner } from "../../components/Logo";
import { Cover } from "../../components/Cover";
import { SaveChapter, SavePart } from "../../components/SaveButton";
import { Body, Button, Dialog, Field, Rise } from "../../components/ui";
import { api, errorText } from "../../lib/api";
import { formatDate, loadStudy, partLabel, type Part, type Variant } from "../../lib/library";
import type { Scope } from "../../lib/offline";
import { useScreen } from "../../lib/screen";
import { useSession } from "../../lib/session";
import { useKept } from "../../lib/study";
import { colors, fonts, radius, shadow } from "../../lib/theme";

// One screen, two steps on a variant book (same as the website):
// /book/{id} lists its variants, /book/{id}?variant={vid} lists that variant's
// parts and subjects. A variant-less book goes straight to its parts.
export default function BookPage() {
  const { id, variant: variantId } = useLocalSearchParams<{ id: string; variant?: string }>();
  const { books } = useSession();
  const { landscape } = useScreen();
  const book = books.find((b) => b.id === id); // only owned books exist in the session
  // Never open an unowned variant, even from a hand-made link.
  const variant = book?.variants?.find((v) => v.id === variantId && v.owned);
  const pickVariant = !!book?.variants && !variant;

  const [parts, setParts] = useState<Part[] | null>(null);
  const [error, setError] = useState("");
  const [rateOpen, setRateOpen] = useState(false);

  useEffect(() => {
    if (!book || pickVariant) return;
    loadStudy(book.id, variant?.id)
      .then((st) => setParts(st.parts))
      .catch((e) => setError(errorText(e)));
  }, [book?.id, variant?.id, pickVariant]); // eslint-disable-line react-hooks/exhaustive-deps -- book is looked up by id

  if (!book) return null;
  const query = `?book=${book.id}${variant ? `&variant=${variant.id}` : ""}`;

  const back = (
    <Pressable
      onPress={() => router.back()}
      style={({ pressed }) => [s.back, pressed && s.backPressed]}
      hitSlop={6}
      accessibilityLabel="Back"
    >
      <Ionicons name="chevron-back" size={22} color={colors.ink} />
    </Pressable>
  );
  const head = (
    <Rise i={0} style={s.head}>
      <Cover book={variant?.cover ? variant : book} size={84} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={s.title}>{book.title}</Text>
        <Text style={s.sub}>{variant ? variant.title : book.subtitle}</Text>
        {book.accessTill && <Text style={s.till}>Access till {formatDate(book.accessTill)}</Text>}
        <BookProgress key={variant?.id} book={book} variantId={variant?.id} />
      </View>
    </Rise>
  );
  const list = pickVariant ? (
    <VariantList bookId={book.id} variants={book.variants!} />
  ) : error ? (
    <Body style={{ textAlign: "center" }}>{error}</Body>
  ) : !parts ? (
    <LogoSpinner style={{ marginTop: 24 }} />
  ) : (
    <PartList parts={parts} inVariant={!!variant} query={query} scope={{ book: book.id, variant: variant?.id ?? null }} />
  );
  // Reviews belong to one-time products only.
  const rate = !book.subscriptionId && <Button label="Rate this book" variant="outline" onPress={() => setRateOpen(true)} />;

  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
      {landscape ? (
        <View style={{ flex: 1, flexDirection: "row" }}>
          <View style={s.side}>
            {back}
            <ScrollView contentContainerStyle={s.wrap}>
              {head}
              {rate}
            </ScrollView>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={[s.wrap, { paddingTop: 12 }]}>
            {list}
          </ScrollView>
        </View>
      ) : (
        <>
          {back}
          <ScrollView contentContainerStyle={s.wrap}>
            {head}
            {list}
            {rate}
          </ScrollView>
        </>
      )}
      <RateDialog open={rateOpen} onClose={() => setRateOpen(false)} productId={book.id} />
    </SafeAreaView>
  );
}

function RateDialog({ open, onClose, productId }: { open: boolean; onClose: () => void; productId: string }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      await api("/api/reviews", { body: { rating, comment, productId } });
      onClose();
      setRating(0);
      setComment("");
      Alert.alert("Thank you!", "Your rating has been saved.");
    } catch (e) {
      Alert.alert("Couldn't save", errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={onClose}>
          <Text style={s.cardTitle}>Rate this book</Text>
          <View style={s.stars}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} onPress={() => setRating(n)} hitSlop={6} accessibilityLabel={`${n} stars`}>
                <Ionicons name={n <= rating ? "star" : "star-outline"} size={34} color={colors.sun} />
              </Pressable>
            ))}
          </View>
          <Field placeholder="Tell us what you liked (optional)" value={comment} onChangeText={setComment} multiline maxLength={1000} />
          <Button label="Send" disabled={!rating || busy} onPress={send} />
          <Button label="Cancel" variant="outline" onPress={onClose} />
    </Dialog>
  );
}

// Owned first, then the rest locked: shown so the student sees what else the
// book covers, but with no price or buy button (store rules).
function VariantList({ bookId, variants }: { bookId: string; variants: Variant[] }) {
  const sorted = [...variants.filter((v) => v.owned), ...variants.filter((v) => !v.owned)];
  return (
    <>
      <Text style={s.pickHead}>Choose a part</Text>
      {sorted.map((v, i) => (
        <Rise key={v.id} i={i + 1}>
          <Pressable
            disabled={!v.owned}
            onPress={() => router.push(`/book/${bookId}?variant=${v.id}`)}
            accessibilityLabel={v.owned ? `Open ${v.title}` : `${v.title}, not in your library`}
            style={({ pressed }) => [s.card, !v.owned && s.cardLocked, pressed && { backgroundColor: colors.primarySofter }]}
          >
            <Cover book={v} size={72} locked={!v.owned} />
            <View style={s.cardInfo}>
              <Text style={[s.cardTitle, !v.owned && { color: colors.inkSoft }]} numberOfLines={2}>
                {v.title}
              </Text>
              {v.owned ? <Text style={s.open}>Open ›</Text> : <Text style={s.locked}>Not in your library</Text>}
            </View>
            {!v.owned && <Ionicons name="lock-closed" size={18} color={colors.inkSoft} />}
          </Pressable>
        </Rise>
      ))}
    </>
  );
}

function PartList({ parts, inVariant, query, scope }: { parts: Part[]; inVariant: boolean; query: string; scope: Scope }) {
  const kept = useKept();
  if (parts.length === 0) return <Body style={{ textAlign: "center" }}>Chapters are being added. Check back soon.</Body>;
  return parts.map((part, pi) => (
    <Rise key={part.id} i={pi + 1} style={s.part}>
      <View style={s.partHead}>
        <Text style={s.partTitle}>{partLabel(part, pi, inVariant)}</Text>
        <SavePart title={part.title} chapters={part.chapters} scope={scope} />
      </View>
      {part.chapters.map((c, ci) => {
        const soon = !c.locked && c.pages === 0 && !c.hasAudio;
        return (
          <Pressable
            key={c.id}
            disabled={c.locked || soon}
            onPress={() => router.push(`/reader/${c.id}${query}`)}
            style={({ pressed }) => [s.row, ci > 0 && s.rowLine, pressed && { backgroundColor: colors.primarySofter }]}
          >
            <View style={[s.num, (c.locked || soon) && s.numLocked]}>
              <Text style={[s.numText, (c.locked || soon) && { color: colors.inkSoft }]}>{c.number}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.chTitle, (c.locked || soon) && { color: colors.inkSoft }]}>{c.title}</Text>
              {c.locked ? (
                <Text style={s.locked}>Not included in your plan</Text>
              ) : (
                <Text style={s.meta}>
                  {soon ? "Coming soon" : `${c.pages} pages${c.hasAudio ? " · Audio" : ""}`}
                </Text>
              )}
            </View>
            {!c.locked && kept[c.id]?.done && <Ionicons name="checkmark-circle" size={22} color={colors.done} accessibilityLabel="Done" />}
            {c.locked && <Ionicons name="lock-closed" size={18} color={colors.inkSoft} />}
            <SaveChapter chapter={c} scope={scope} />
          </Pressable>
        );
      })}
    </Rise>
  ));
}

const s = StyleSheet.create({
  // Same round chip as the reader's back button.
  back: {
    width: 42, height: 42, alignSelf: "flex-start", alignItems: "center", justifyContent: "center",
    marginLeft: 16, marginTop: 8, marginBottom: 14, borderRadius: radius.pill,
    borderWidth: 2, borderColor: "#c9caf9", backgroundColor: colors.white,
    shadowColor: colors.primary, shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  backPressed: { borderColor: colors.primary, transform: [{ scale: 0.94 }] },
  side: { width: "36%", maxWidth: 340 },
  wrap: { padding: 20, paddingTop: 4, gap: 16 },
  head: { flexDirection: "row", gap: 16, alignItems: "center", marginBottom: 4 },
  title: { fontFamily: fonts.display, fontWeight: "700", fontSize: 22, color: colors.ink, letterSpacing: -0.3 },
  sub: { fontFamily: fonts.body, color: colors.inkSoft },
  till: { fontFamily: fonts.bodyBold, color: colors.primaryDeep, fontSize: 13 },
  part: { backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, overflow: "hidden" },
  partHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.primarySofter },
  partTitle: { flex: 1, fontFamily: fonts.display, fontWeight: "700", fontSize: 15, color: colors.primaryDeep },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, paddingHorizontal: 16 },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.primarySoft },
  num: { width: 30, height: 30, borderRadius: radius.pill, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  numLocked: { backgroundColor: "#eeeef4" },
  numText: { fontFamily: fonts.bodyBold, color: colors.primaryDeep, fontSize: 13 },
  chTitle: { fontFamily: fonts.display, fontWeight: "600", fontSize: 15, color: colors.ink },
  meta: { fontFamily: fonts.body, fontSize: 12, color: colors.inkSoft, marginTop: 2 },
  locked: { fontFamily: fonts.body, fontSize: 12, color: colors.coral, marginTop: 2 },
  // Variant cards: copied from the library card in (tabs)/index.tsx.
  pickHead: { fontFamily: fonts.display, fontWeight: "700", fontSize: 17, color: colors.ink, marginBottom: -4 },
  card: { flexDirection: "row", alignItems: "center", gap: 16, backgroundColor: colors.white, borderRadius: radius.lg, padding: 14, borderWidth: 1, borderColor: colors.line, ...shadow, shadowOpacity: 0.12 },
  cardLocked: { backgroundColor: "#f6f6fa", shadowOpacity: 0, elevation: 0 },
  cardInfo: { flex: 1, gap: 4, alignSelf: "stretch" },
  cardTitle: { fontFamily: fonts.display, fontWeight: "700", fontSize: 17, color: colors.ink },
  chip: { alignSelf: "flex-start", backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, marginTop: 2 },
  chipText: { fontFamily: fonts.bodyBold, color: colors.primaryDeep, fontSize: 12 },
  open: { fontFamily: fonts.bodyBold, color: colors.primary, fontSize: 14, marginTop: "auto", alignSelf: "flex-end" },
  stars: { flexDirection: "row", justifyContent: "center", gap: 8 },
});
