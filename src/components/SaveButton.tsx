import Ionicons from "@expo/vector-icons/Ionicons";
import { Alert, Pressable, StyleSheet, Text } from "react-native";
import type { Chapter } from "../lib/library";
import { canSave, cancelSave, removeSaved, saveChapters, useSaveCounts, useSaveState, type Scope } from "../lib/offline";
import { colors, fonts, radius } from "../lib/theme";

const askRemove = (what: string, ids: string[]) =>
  Alert.alert("Remove download?", `${what} will need internet to open again.`, [
    { text: "Keep", style: "cancel" },
    { text: "Remove", style: "destructive", onPress: () => removeSaved(ids) },
  ]);

// Saves one chapter (pages, audio, Read along) inside the app. Tap again to
// cancel, or to remove it once saved.
export function SaveChapter({ chapter, scope }: { chapter: Chapter; scope: Scope }) {
  const state = useSaveState(chapter.id);
  if (!canSave(chapter)) return null;
  const going = typeof state === "number";
  const onPress = () => {
    if (going) cancelSave([chapter.id]);
    else if (state === "saved") askRemove("This chapter", [chapter.id]);
    else saveChapters([chapter], scope);
  };
  const label = going ? "Cancel download of" : state === "saved" ? "Downloaded, remove" : "Download";
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${chapter.title}`}
      style={({ pressed }) => [s.round, state === "saved" && s.done, pressed && s.pressed]}
    >
      {going && state >= 0 ? (
        <Text style={s.percent}>{Math.round(state * 100)}%</Text>
      ) : (
        <Ionicons
          name={going ? "time-outline" : state === "saved" ? "checkmark" : "arrow-down"}
          size={18}
          color={state === "saved" ? colors.white : colors.primaryDeep}
        />
      )}
    </Pressable>
  );
}

// Same for every open chapter of a part.
export function SavePart({ title, chapters, scope }: { title: string; chapters: Chapter[]; scope: Scope }) {
  const list = chapters.filter(canSave);
  const ids = list.map((c) => c.id);
  const { done, going } = useSaveCounts(ids);
  if (list.length === 0) return null;
  const all = done === list.length;
  const onPress = () => {
    if (going > 0) cancelSave(ids);
    else if (all) askRemove(`"${title}"`, ids);
    else saveChapters(list, scope);
  };
  const label = going > 0 ? `Cancel · ${done}/${list.length}` : all ? "Downloaded" : "Download all";
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${title}`}
      style={({ pressed }) => [s.pill, pressed && s.pressed]}
    >
      <Ionicons name={going > 0 ? "close" : all ? "checkmark" : "arrow-down"} size={14} color={colors.primaryDeep} />
      <Text style={s.pillText}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  round: {
    width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: radius.pill,
    borderWidth: 2, borderColor: "#c9caf9", backgroundColor: colors.white,
  },
  done: { backgroundColor: colors.primary, borderColor: colors.primary },
  pressed: { borderColor: colors.primary, transform: [{ scale: 0.94 }] },
  percent: { fontFamily: fonts.bodyBold, fontSize: 10, color: colors.primaryDeep },
  pill: {
    flexDirection: "row", alignItems: "center", gap: 4, height: 30, paddingHorizontal: 10, borderRadius: radius.pill,
    borderWidth: 2, borderColor: "#c9caf9", backgroundColor: colors.white,
  },
  pillText: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.primaryDeep },
});
