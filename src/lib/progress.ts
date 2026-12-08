// Where the student stopped. Kept on the phone for speed and synced to the API
// so it follows them to another phone. Pages here are 0-based; the API's are 1-based.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "./api";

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
// could not be sent is newer than the server's, so it is kept.
export async function syncProgress() {
  for (const id of await unsynced()) await sendPage(id).catch(() => {});
  const rows = await api<{ chapter_id: string; page: number }[]>("/api/content/progress");
  const mine = new Set(await unsynced());
  await AsyncStorage.multiSet(rows.filter((r) => !mine.has(r.chapter_id)).map((r) => [`page:${r.chapter_id}`, String(r.page - 1)]));
}

// Last chapter opened. Key is the book id, or "bookId:variantId" inside one variant.
export const getLastChapter = (key: string) => AsyncStorage.getItem(`last:${key}`);
export const setLastChapter = (key: string, chapterId: string) => AsyncStorage.setItem(`last:${key}`, chapterId);

// Variant read last on a book sold in parts (for the "Last read" tag).
export const getLastVariant = (bookId: string) => AsyncStorage.getItem(`lastVariant:${bookId}`);
export const setLastVariant = (bookId: string, variantId: string) => AsyncStorage.setItem(`lastVariant:${bookId}`, variantId);

// Read along (word highlighting) is off until the student turns it on; then it
// stays on for every chapter on this phone.
export const getReadAlong = async () => (await AsyncStorage.getItem("readAlong")) === "1";
export const setReadAlong = (on: boolean) => AsyncStorage.setItem("readAlong", on ? "1" : "0");

// How pages move in the reader. Scroll until the student picks Swipe; kept on this phone.
export type PageMode = "scroll" | "swipe";
export const getPageMode = async (): Promise<PageMode> => ((await AsyncStorage.getItem("pageMode")) === "swipe" ? "swipe" : "scroll");
export const setPageMode = (mode: PageMode) => AsyncStorage.setItem("pageMode", mode);
