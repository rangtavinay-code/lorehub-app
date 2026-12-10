import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { ZoomIn } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { BookProgress } from "../../components/BookProgress";
import { Cover } from "../../components/Cover";
import { LogoMark } from "../../components/Logo";
import { Body, Button, H1, Rise } from "../../components/ui";
import { errorText } from "../../lib/api";
import { formatDate, loadStudy, type Book, type Variant } from "../../lib/library";
import { getLastChapter, getLastVariant } from "../../lib/progress";
import { ORIENTATIONS, useScreen } from "../../lib/screen";
import { useSession } from "../../lib/session";
import { colors, fonts, houseEasing, radius, shadow } from "../../lib/theme";

// Opens the last chapter read in this scope (a book, or one variant of it),
// else the first one the plan includes, else the book page.
async function openReader(book: Book, variant: Variant | null) {
  const bookPage = `/book/${book.id}${variant ? `?variant=${variant.id}` : ""}`;
  const query = `?book=${book.id}${variant ? `&variant=${variant.id}` : ""}`;
  const last = await getLastChapter(variant ? `${book.id}:${variant.id}` : book.id);
  if (last) return router.push(`/reader/${last}${query}`);
  try {
    const { parts } = await loadStudy(book.id, variant?.id);
    const first = parts.flatMap((p) => p.chapters).find((c) => !c.locked);
    router.push(first ? `/reader/${first.id}${query}` : bookPage);
  } catch (e) {
    Alert.alert("Couldn't open", errorText(e));
  }
}

export default function Library() {
  const { user, books, reloadBooks } = useSession();
  const { win, landscape, width } = useScreen();
  const [refreshing, setRefreshing] = useState(false);
  // Variant book whose Continue popup is open, plus the variant read last.
  const [picking, setPicking] = useState<{
    book: Book;
    lastVariant: string | null;
  } | null>(null);

  // A variant book asks which variant first, like the website's /learn popup.
  const continueBook = async (book: Book) => {
    if (!book.variants) return openReader(book, null);
    setPicking({ book, lastVariant: await getLastVariant(book.id) });
  };
  const openVariant = (book: Book, v: Variant) => {
    setPicking(null);
    openReader(book, v);
  };

  // Pull down to see a book bought a minute ago on the website.
  const refresh = async () => {
    setRefreshing(true);
    await reloadBooks().catch((e) => Alert.alert("Couldn't refresh", errorText(e)));
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
      <FlatList
        key={landscape ? "wide" : "tall"} // the column count can't change on a live list
        numColumns={landscape ? 2 : 1}
        columnWrapperStyle={landscape ? { gap: 16 } : undefined}
        data={books}
        keyExtractor={(b) => b.id}
        contentContainerStyle={s.list}
        refreshing={refreshing}
        onRefresh={refresh}
        ListHeaderComponent={
          <Rise i={0} style={s.head}>
            <View style={{ flex: 1 }}>
              <Text style={s.hello}>Hi {user?.name?.split(" ")[0]} 👋</Text>
              <H1>Your library</H1>
            </View>
            <LogoMark size={52} />
          </Rise>
        }
        ListEmptyComponent={
          <Rise i={1} style={s.empty}>
            <Text style={s.emptyIcon}>📚</Text>
            <Text style={s.emptyTitle}>No books here yet</Text>
            <Body style={{ textAlign: "center" }}>
              Your purchased books appear here. Sign in with the account you used to buy.
            </Body>
          </Rise>
        }
        renderItem={({ item, index }) => (
          <Rise i={index + 1} style={landscape ? { width: (width - 56) / 2 } : undefined}>
            <Pressable style={[s.card, landscape && { flex: 1 }]} onPress={() => router.push(`/book/${item.id}`)}>
              <Cover book={item} />
              <View style={s.info}>
                <Text style={s.title} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={s.sub}>{item.subtitle}</Text>
                {item.accessTill && (
                  <View style={s.chip}>
                    <Text style={s.chipText}>Access till {formatDate(item.accessTill)}</Text>
                  </View>
                )}
                <BookProgress book={item} />
                <View style={{ marginTop: "auto" }}>
                  <Button label="Continue" onPress={() => continueBook(item)} />
                </View>
              </View>
            </Pressable>
          </Rise>
        )}
      />

      {/* Centre card, not a bottom sheet: the reader's chapter list already
          slides up, so picking a part should feel like a different step. */}
      <Modal
        visible={!!picking}
        transparent
        animationType="fade"
        statusBarTranslucent
        supportedOrientations={ORIENTATIONS}
        onRequestClose={() => setPicking(null)}
      >
        <Pressable style={s.backdrop} onPress={() => setPicking(null)} accessibilityLabel="Close">
          <Animated.View entering={ZoomIn.duration(260).easing(houseEasing)} style={s.popup}>
            {/* Swallows taps so only the dimmed area outside closes it. */}
            <Pressable onPress={() => {}} style={{ gap: 4 }}>
              <Pressable onPress={() => setPicking(null)} hitSlop={10} style={s.close} accessibilityLabel="Close">
                <Ionicons name="close" size={22} color={colors.inkSoft} />
              </Pressable>
              <Text style={s.hand}>ready when you are</Text>
              <Text style={s.sheetTitle}>{picking?.book.title}</Text>
              <Text style={s.sub}>Choose a part to open.</Text>
              {/* Only what they own: this popup opens a reader, it never sells. */}
              <ScrollView style={{ maxHeight: Math.min(360, win.height - 200) }} contentContainerStyle={{ gap: 10, paddingTop: 12 }}>
                {picking?.book.variants
                  ?.filter((v) => v.owned)
                  .map((v) => (
                    <Pressable
                      key={v.id}
                      onPress={() => openVariant(picking.book, v)}
                      style={({ pressed }) => [s.pick, pressed && { backgroundColor: colors.primarySofter }]}
                    >
                      <Cover book={v} size={44} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={s.pickTitle}>{v.title}</Text>
                      </View>
                      {v.id === picking.lastVariant && (
                        <View style={[s.chip, { marginTop: 0 }]}>
                          <Text style={s.chipText}>Last read</Text>
                        </View>
                      )}
                      <Ionicons name="chevron-forward" size={18} color={colors.primary} />
                    </Pressable>
                  ))}
              </ScrollView>
            </Pressable>
          </Animated.View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  list: { padding: 20, gap: 16 },
  head: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8 },
  hello: {
    fontFamily: fonts.body,
    color: colors.inkSoft,
    fontSize: 16,
    marginBottom: 2,
  },
  card: {
    flexDirection: "row",
    gap: 16,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadow,
    shadowOpacity: 0.12,
  },
  info: { flex: 1, gap: 4 },
  title: {
    fontFamily: fonts.display,
    fontWeight: "700",
    fontSize: 17,
    color: colors.ink,
  },
  sub: { fontFamily: fonts.body, color: colors.inkSoft, fontSize: 13 },
  chip: {
    alignSelf: "flex-start",
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 4,
  },
  chipText: {
    fontFamily: fonts.bodyBold,
    color: colors.primaryDeep,
    fontSize: 12,
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(22,22,58,.55)",
    justifyContent: "center",
    padding: 20,
  },
  popup: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    padding: 20,
    paddingTop: 22,
    ...shadow,
  },
  close: { position: "absolute", top: -6, right: -6, padding: 4, zIndex: 1 },
  hand: {
    fontFamily: fonts.body,
    fontStyle: "italic",
    color: colors.primary,
    fontSize: 14,
  },
  sheetTitle: {
    fontFamily: fonts.display,
    fontWeight: "700",
    fontSize: 22,
    color: colors.ink,
    paddingRight: 24,
  },
  pick: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: colors.primarySofter,
    borderRadius: radius.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.line,
  },
  pickTitle: {
    fontFamily: fonts.display,
    fontWeight: "700",
    fontSize: 16,
    color: colors.ink,
  },
  empty: {
    alignItems: "center",
    gap: 10,
    padding: 28,
    marginTop: 40,
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.line,
  },
  emptyIcon: { fontSize: 40 },
  emptyTitle: {
    fontFamily: fonts.display,
    fontWeight: "700",
    fontSize: 20,
    color: colors.ink,
  },
});
