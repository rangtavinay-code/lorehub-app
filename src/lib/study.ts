// Finished chapters and bookmarked pages. Kept on the phone, so they work without
// internet, and sent to the API so they survive a logout and follow the student.
// ponytail: a chapter's bookmarks are sent as one list, so if two phones change the
// same chapter offline the last one to connect wins. One row per bookmark fixes that.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { ApiError, api } from "./api";
import { NOTHING, keptKey, mergeKept, withPage, type Field, type Kept, type KeptMap } from "./studyRules";
import { vaultEra } from "./vault";

const MAX = 200; // bookmarks per chapter, the same as the API

let kept: KeptMap = {};
let unsent: Record<string, number> = {}; // keptKey -> number of the change
let changes = 0;
const changedAt = new Map<string, number>(); // same, but kept after sending

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
/** Everything, by chapter id. A chapter with no tick and no bookmark is missing. */
export const useKept = () => useSyncExternalStore(subscribe, () => kept);

let writing: Promise<unknown> = Promise.resolve();
function store(next: KeptMap) {
  kept = next;
  listeners.forEach((fn) => fn());
  // Together, so a change is never on the phone without its "not sent" flag.
  const rows: [string, string][] = [["kept", JSON.stringify(kept)], ["keptOut", JSON.stringify(Object.keys(unsent))]];
  writing = writing.then(() => AsyncStorage.multiSet(rows)).catch(() => {});
}

let opening: Promise<void> | null = null;
/** Reads the phone's copy, once. */
export function openKept(): Promise<void> {
  opening ??= (async () => {
    const era = vaultEra();
    try {
      const [[, map], [, out]] = await AsyncStorage.multiGet(["kept", "keptOut"]);
      if (era !== vaultEra()) return;
      kept = JSON.parse(map ?? "{}") as KeptMap;
      unsent = Object.fromEntries((JSON.parse(out ?? "[]") as string[]).map((k) => [k, 0]));
    } catch {
      kept = {}; // damaged: the server still has the sent ones
      unsent = {};
    }
    listeners.forEach((fn) => fn());
  })();
  return opening;
}

// ---- Changes ----

let timer: ReturnType<typeof setTimeout> | undefined;
async function change(chapterId: string, field: Field, make: (now: Kept) => Kept) {
  const era = vaultEra();
  await openKept();
  if (era !== vaultEra()) return;
  const key = keptKey(chapterId, field);
  unsent[key] = ++changes;
  changedAt.set(key, changes);
  store({ ...kept, [chapterId]: make(kept[chapterId] ?? NOTHING) });
  clearTimeout(timer); // several quick changes = one round
  timer = setTimeout(() => void (sending ?? Promise.resolve()).then(sendKept), 1000);
}

export const toggleDone = (chapterId: string) => change(chapterId, "done", (k) => ({ ...k, done: !k.done }));

/** false when the chapter has no room for another bookmark. */
export function toggleBookmark(chapterId: string, page: number): boolean {
  const pages = kept[chapterId]?.bookmarks ?? [];
  if (pages.length >= MAX && !pages.includes(page)) return false;
  void change(chapterId, "bookmarks", (k) => ({ ...k, bookmarks: withPage(k.bookmarks, page) }));
  return true;
}

// ---- Sending and fetching ----

export const unsentKept = async () => {
  await openKept();
  return Object.keys(unsent).length;
};

let sending: Promise<void> | null = null;
/** Sends what the API has not got yet. Never throws; what fails stays for next time. */
export function sendKept(): Promise<void> {
  sending ??= sendAll()
    .catch(() => {})
    .finally(() => {
      sending = null;
    });
  return sending;
}

async function sendAll() {
  const era = vaultEra();
  await openKept();
  for (const key of Object.keys(unsent)) {
    if (era !== vaultEra()) return; // signed out
    const [chapterId, field] = key.split(":") as [string, Field];
    const stamp = unsent[key];
    const now = kept[chapterId] ?? NOTHING;
    const body = field === "done" ? { done: now.done } : { bookmarks: now.bookmarks.map((p) => p + 1) };
    try {
      await api(`/api/content/chapters/${chapterId}/progress`, { method: "PUT", body });
    } catch (e) {
      if (e instanceof ApiError && [400, 403].includes(e.status)) continue; // refused: keep it, try the others
      return; // no internet or a server fault
    }
    if (era !== vaultEra()) return;
    if (unsent[key] !== stamp) continue; // changed meanwhile
    delete unsent[key];
    store(kept);
  }
}

export type KeptRow = { chapter_id: string; done?: boolean; bookmarks?: number[] }; // pages from 1

/** Call before asking the server; give the result its reply. Newer changes on this phone are kept. */
export async function startKeptSync() {
  await openKept();
  await sendKept();
  const era = vaultEra();
  const before = changes;
  const mine = new Set(Object.keys(unsent));
  return (rows: KeptRow[]) => {
    if (era !== vaultEra()) return;
    if (rows.some((r) => r.done === undefined)) return; // an API from before this feature
    for (const [key, at] of changedAt) if (at > before) mine.add(key);
    const server = Object.fromEntries(rows.map((r) => [r.chapter_id, { done: !!r.done, bookmarks: (r.bookmarks ?? []).map((p) => p - 1) }]));
    store(mergeKept(server, kept, mine));
  };
}

/** Logout: session.tsx clears the storage itself after this. */
export async function clearKept() {
  clearTimeout(timer);
  kept = {};
  unsent = {};
  changedAt.clear();
  opening = Promise.resolve(); // nothing left to read
  listeners.forEach((fn) => fn());
  await writing;
}
