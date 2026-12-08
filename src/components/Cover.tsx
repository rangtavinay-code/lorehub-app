import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";
import { colors, fonts, radius } from "../lib/theme";

// Real cover from assets.lorehub.in; a brand-coloured stand-in when a book has
// none. Takes a book or a variant; locked = greyed.
export function Cover({ book, size = 96, locked = false }: { book: { title: string; cover: string | null }; size?: number; locked?: boolean }) {
  const box = { width: size, height: size * 1.35 };
  if (book.cover) {
    return (
      <Image
        source={book.cover}
        style={[s.cover, box, locked && { opacity: 0.45 }]}
        contentFit="cover"
        transition={200}
        accessibilityLabel={book.title}
      />
    );
  }
  return (
    <View style={[s.cover, s.stand, box, { backgroundColor: locked ? "#b9b9c8" : colors.primary }]}>
      <View style={s.spine} />
      <Text style={[s.title, { fontSize: size / 8 }]} numberOfLines={4}>
        {book.title}
      </Text>
      <View style={s.sun} />
    </View>
  );
}

const s = StyleSheet.create({
  cover: { borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.primarySoft },
  stand: { padding: 10, paddingLeft: 16, justifyContent: "flex-end" },
  spine: { position: "absolute", left: 0, top: 0, bottom: 0, width: 6, backgroundColor: "rgba(255,255,255,.25)" },
  title: { color: colors.white, fontFamily: fonts.display, fontWeight: "700" },
  sun: { position: "absolute", top: -14, right: -14, width: 44, height: 44, borderRadius: 22, backgroundColor: colors.sun, opacity: 0.9 },
});
