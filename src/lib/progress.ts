// Where the student stopped. Kept on the phone for speed and synced to the API
// so it follows them to another phone. Pages here are 0-based; the API's are 1-based.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "./api";
import { startKeptSync, type KeptRow } from "./study";

export const getPage = async (chapterId: string) => Number((await AsyncStorage.getItem(`page:${chapterId}`)) ?? 0);

// "unsynced:" marks a page the API has not got yet (read without internet).
async function sendPage(chapterId: string) {
  const page = await AsyncStorage.getItem(`page:${chapterId}`);
  if (page === null) return;
  await api(`/api/content/chapters/${chapterId}/progress`, { method: "PUT", body: { page: Number(page) + 1 } });
  if ((await AsyncStorage.getItem(`page:${chapterId}`)) === page) await AsyncStorage.removeItem(`unsynced:${chapterId}`);
}

const pending: Record<string, ReturnType<typeof setTimeout>> = {};
export const setPage = async (chapterId: string, page: number) => {
  await AsyncStorage.multiSet([[`page:${chapterId}`, String(page)], [`unsynced:${chapterId}`, "1"]]);
  // Scrolling passes many pages quickly: tell the API only once they settle.
  clearTimeout(pending[chapterId]);
  pending[chapterId] = setTimeout(() => {
    delete pending[chapterId];
    sendPage(chapterId).catch(() => {});
  }, 1000);
};

const unsynced = async () =>
  (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith("unsynced:")).map((k) => k.slice("unsynced:".length));

// Sends pages read without internet, then pulls the server's. A page that still
// could not be sent is newer than the server's, so it is kept. The same reply
// carries the finished ticks and bookmarks (study.ts).
export async function syncProgress() {
  for (const id of await unsynced()) await sendPage(id).catch(() => {});
  const keptSync = await startKeptSync();
  const rows = await api<(KeptRow & { page: number })[]>("/api/content/progress");
  keptSync(rows);
  const mine = new Set(await unsynced());
  await AsyncStorage.multiSet(rows.filter((r) => !mine.has(r.chapter_id)).map((r) => [`page:${r.chapter_id}`, String(r.page - 1)]));
}

// Last chapter opened. Key is the book id, or "bookId:variantId" inside one variant.
export const getLastChapter = (key: string) => AsyncStorage.getItem(`last:${key}`);
export const setLastChapter = (key: string, chapterId: string) => AsyncStorage.setItem(`last:${key}`, chapterId);

// Variant read last on a book sold in parts (for the "Last read" tag).
export const getLastVariant = (bookId: string) => AsyncStorage.getItem(`lastVariant:${bookId}`);
export const setLastVariant = (bookId: string, variantId: string) => AsyncStorage.setItem(`lastVariant:${bookId}`, variantId);

// Where the audio stopped, in seconds. Only on this phone.
export const getAudioAt = async (chapterId: string) => Number(await AsyncStorage.getItem(`audioAt:${chapterId}`)) || 0;
export const setAudioAt = (chapterId: string, seconds: number) => AsyncStorage.setItem(`audioAt:${chapterId}`, String(Math.round(seconds * 10) / 10));

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
export const getSpeed = async () => {
  const v = Number(await AsyncStorage.getItem("speed"));
  return SPEEDS.includes(v) ? v : 1;
};
export const saveSpeed = (v: number) => AsyncStorage.setItem("speed", String(v));

// Remembered in memory too, so the next chapter doesn't flash white first.
let nightNow = false;
export const lastNight = () => nightNow;
export const getNight = async () => (nightNow = (await AsyncStorage.getItem("night")) === "1");
export const saveNight = (on: boolean) => {
  nightNow = on;
  return AsyncStorage.setItem("night", on ? "1" : "0");
};

// "Hold a word to play from there" is shown once.
export const getHoldHintSeen = async () => (await AsyncStorage.getItem("holdHint")) === "1";
export const setHoldHintSeen = () => AsyncStorage.setItem("holdHint", "1");

// Read along (word highlighting) is off until the student turns it on; then it
// stays on for every chapter on this phone.
export const getReadAlong = async () => (await AsyncStorage.getItem("readAlong")) === "1";
export const setReadAlong = (on: boolean) => AsyncStorage.setItem("readAlong", on ? "1" : "0");

// How pages move in the reader. Scroll until the student picks Swipe; kept on this phone.
export type PageMode = "scroll" | "swipe";
export const getPageMode = async (): Promise<PageMode> => ((await AsyncStorage.getItem("pageMode")) === "swipe" ? "swipe" : "scroll");
export const setPageMode = (mode: PageMode) => AsyncStorage.setItem("pageMode", mode);

// How Read along lights up the page; kept on this phone. Colours are "r,g,b" so the
// intensity (alpha) can be added.
export const LOOK_COLORS = [
  { name: "Yellow", rgb: "255,200,40" },
  { name: "Orange", rgb: "255,130,30" },
  { name: "Pink", rgb: "255,80,150" },
  { name: "Green", rgb: "40,190,110" },
  { name: "Blue", rgb: "30,150,255" },
  { name: "Purple", rgb: "83,82,237" },
];
export const LOOK_MIN = 0.1;
export const LOOK_MAX = 0.5; // stronger than this and the book text gets hard to read
export type Ink = { rgb: string; alpha: number };
export type ReadAlongLook = { line: boolean; wordInk: Ink; lineInk: Ink }; // line: false = only the word
export const DEFAULT_LOOK: ReadAlongLook = {
  line: true,
  wordInk: { rgb: "255,200,40", alpha: 0.28 },
  lineInk: { rgb: "83,82,237", alpha: 0.14 },
};
export const rgba = (ink: Ink) => `rgba(${ink.rgb},${ink.alpha})`;

const goodInk = (ink?: Ink) => LOOK_COLORS.some((c) => c.rgb === ink?.rgb) && ink!.alpha >= LOOK_MIN && ink!.alpha <= LOOK_MAX;
export const getLook = async (): Promise<ReadAlongLook> => {
  try {
    const look = JSON.parse((await AsyncStorage.getItem("readAlongLook")) ?? "null") as ReadAlongLook | null;
    if (look && typeof look.line === "boolean" && goodInk(look.wordInk) && goodInk(look.lineInk)) return look;
  } catch {
    // damaged: use the default
  }
  return DEFAULT_LOOK;
};
export const saveLook = (look: ReadAlongLook) => AsyncStorage.setItem("readAlongLook", JSON.stringify(look));
