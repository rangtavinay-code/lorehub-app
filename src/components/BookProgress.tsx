import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { loadStudy, type Book, type Part } from "../lib/library";
import { useKept } from "../lib/study";
import { countDone } from "../lib/studyRules";
import { colors, fonts, radius } from "../lib/theme";

// "34 of 119 chapters done" with a thin bar, for a book or one variant of it. Shows
// nothing until the chapter list is here (or if it can't be loaded).
export function BookProgress({ book, variantId }: { book: Book; variantId?: string }) {
  const [parts, setParts] = useState<Part[] | null>(null);
  const kept = useKept();
  useEffect(() => {
    let live = true;
    loadStudy(book.id, variantId)
      .then((st) => live && setParts(st.parts))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [book, variantId]); // book: a refreshed library asks again

  const { done, total } = countDone(parts ?? [], kept);
  if (total === 0) return null;
  return (
    <View style={s.wrap} accessible accessibilityLabel={`${done} of ${total} chapters done`}>
      <Text style={s.text}>
        {done} of {total} chapters done
      </Text>
      <View style={s.track}>
        <View style={[s.fill, { width: `${(done / total) * 100}%` }]} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 5, marginTop: 4, marginBottom: 6 },
  text: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.inkSoft },
  track: { height: 5, borderRadius: radius.pill, backgroundColor: colors.primarySoft, overflow: "hidden" },
  fill: { height: 5, borderRadius: radius.pill, backgroundColor: colors.done },
});
