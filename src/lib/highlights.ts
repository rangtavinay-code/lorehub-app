// The student's highlights. Kept on the phone, so they work without internet, and
// sent to the API so they follow them to another phone.
//
// marks:{chapterId}         all highlights of a chapter
// markOut:{chapterId}:{id}  changed or deleted here, not sent yet
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { useSyncExternalStore } from "react";
import { ApiError, api } from "./api";
import { DEFAULTS, LIMITS, limit, mergeMarks, place, whole, type Ink, type Mark, type MarkStyle, type Shape } from "./highlightRules";
import { LOOK_COLORS } from "./progress";
import { vaultEra } from "./vault";

const MAX = 500; // per chapter, the same as the API
export const NOTE_MAX = 500;

const hex = (rgb: string) => `#${rgb.split(",").map((n) => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
export const MARK_COLORS = [
  ...LOOK_COLORS.map((c) => ({ name: c.name, hex: hex(c.rgb) })),
  { name: "Red", hex: "#E5383B" },
  { name: "Brown", hex: "#A0622D" },
  { name: "Lime", hex: "#9BD60A" },
  { name: "Teal", hex: "#12A5A0" },
  { name: "Sky", hex: "#5CC8F5" },
  { name: "Grey", hex: "#6B7280" },
];

// ---- What the reader shows ----

const store = new Map<string, Mark[]>();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
const put = (chapterId: string, marks: Mark[]) => {
  store.set(chapterId, marks);
  listeners.forEach((fn) => fn());
};

/** undefined until read from the phone; don't change highlights before that. */
export const useMarks = (chapterId: string) => useSyncExternalStore(subscribe, () => store.get(chapterId));

async function stored(chapterId: string): Promise<Mark[]> {
  try {
    const list = JSON.parse((await AsyncStorage.getItem(`marks:${chapterId}`)) ?? "[]");
    return Array.isArray(list) ? list.map(whole) : [];
  } catch {
    return []; // damaged: the server still has the sent ones
  }
}

// ---- Changes ----

let changes = 0;
let writing: Promise<unknown> = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | undefined;
function change(chapterId: string, id: string, marks: Mark[]) {
  put(chapterId, marks);
  changes++;
  // Together, so a highlight is never on the phone without its "not sent" flag.
  const rows: [string, string][] = [
    [`marks:${chapterId}`, JSON.stringify(marks)],
    [`markOut:${chapterId}:${id}`, `${Date.now()}-${changes}`],
  ];
  writing = writing.then(() => AsyncStorage.multiSet(rows)).catch(() => {});
  clearTimeout(timer); // several quick changes = one round
  timer = setTimeout(() => void (sending ?? Promise.resolve()).then(sendMarks), 1000);
}

// Undo and redo, only for the open chapter and only until it is left.
type Step = { id: string; before: Mark | null; after: Mark | null };
const STEPS = 50;
let past: Step[] = [];
let future: Step[] = [];
export const useCanUndo = () => useSyncExternalStore(subscribe, () => past.length > 0);
export const useCanRedo = () => useSyncExternalStore(subscribe, () => future.length > 0);

function apply(chapterId: string, id: string, after: Mark | null) {
  const marks = store.get(chapterId) ?? [];
  past = [...past, { id, before: marks.find((m) => m.id === id) ?? null, after }].slice(-STEPS);
  future = [];
  change(chapterId, id, place(marks, id, after));
}
/** Returns the page it changed, or null when there is nothing to undo. */
export function undoMark(chapterId: string): number | null {
  const step = past[past.length - 1];
  if (!step) return null;
  past = past.slice(0, -1);
  future = [...future, step];
  change(chapterId, step.id, place(store.get(chapterId) ?? [], step.id, step.before));
  return (step.before ?? step.after)?.page ?? null;
}
export function redoMark(chapterId: string): number | null {
  const step = future[future.length - 1];
  if (!step) return null;
  future = future.slice(0, -1);
  past = [...past, step];
  change(chapterId, step.id, place(store.get(chapterId) ?? [], step.id, step.after));
  return (step.after ?? step.before)?.page ?? null;
}

/** Returns the new highlight, or null when the chapter is full. */
export function addMark(chapterId: string, shape: Shape): Mark | null {
  if ((store.get(chapterId) ?? []).length >= MAX) return null;
  const added: Mark = { ...shape, id: randomUUID(), note: null };
  apply(chapterId, added.id, added);
  return added;
}
export function editMark(chapterId: string, id: string, patch: Partial<Omit<Mark, "id" | "page">>) {
  const mark = store.get(chapterId)?.find((m) => m.id === id);
  if (mark) apply(chapterId, id, { ...mark, ...patch });
}
export const removeMark = (chapterId: string, id: string) => apply(chapterId, id, null);

// ---- Sending and fetching ----

async function outKeys(prefix = "markOut:") {
  await writing;
  return (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefix));
}
export const unsentMarks = async () => (await outKeys()).length;

let sending: Promise<void> | null = null;
/** Sends what the API has not got yet. Never throws; what fails stays for next time. */
export function sendMarks(): Promise<void> {
  sending ??= sendAll()
    .catch(() => {})
    .finally(() => {
      sending = null;
    });
  return sending;
}

async function sendAll() {
  const era = vaultEra();
  for (const key of await outKeys()) {
    const [, chapterId, id] = key.split(":");
    const stamp = await AsyncStorage.getItem(key);
    const mark = (store.get(chapterId) ?? (await stored(chapterId))).find((m) => m.id === id);
    if (era !== vaultEra()) return; // signed out
    try {
      if (mark) {
        const { page, style, color, size, alpha, path, x, y, w, h, note } = mark;
        await api(`/api/content/chapters/${chapterId}/annotations/${id}`, {
          method: "PUT",
          body: { pageNumber: page + 1, style, color, size, opacity: alpha, path, x, y, width: w, height: h, content: note },
        });
      } else await api(`/api/content/annotations/${id}`, { method: "DELETE" });
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 403) continue; // no access right now: keep it
      // Never going to be accepted, or already deleted. Anything else: try again later.
      if (!(mark ? [400, 409] : [404]).includes(status)) return;
    }
    await writing;
    if (era !== vaultEra()) return;
    if ((await AsyncStorage.getItem(key)) === stamp) await AsyncStorage.removeItem(key); // else changed meanwhile
  }
}

type Row = { id: string; page_number: number; type: string; style: MarkStyle; color: string; size: number; opacity: number; path: number[] | null; x: number; y: number; width: number; height: number; content: string | null };

/** On opening a chapter: the phone's copy at once, then the server's. */
export async function openMarks(chapterId: string) {
  past = [];
  future = [];
  const era = vaultEra();
  if (!store.has(chapterId)) {
    const marks = await stored(chapterId);
    if (era !== vaultEra()) return;
    if (!store.has(chapterId)) put(chapterId, marks);
  }
  await sendMarks();
  const before = changes;
  const rows = await api<Row[]>(`/api/content/chapters/${chapterId}/annotations`);
  const prefix = `markOut:${chapterId}:`;
  const unsent = new Set((await outKeys(prefix)).map((k) => k.slice(prefix.length)));
  // Changed while asking: this reply may be older than the phone's copy.
  if (era !== vaultEra() || before !== changes) return;
  const server = rows
    .filter((r) => r.type === "highlight")
    .map((r): Mark => ({ id: r.id, page: r.page_number - 1, style: r.style, color: r.color, size: r.size, alpha: r.opacity, path: r.path, x: r.x, y: r.y, w: r.width, h: r.height, note: r.content }))
    .map(whole);
  const marks = mergeMarks(server, store.get(chapterId) ?? [], unsent);
  put(chapterId, marks);
  writing = writing.then(() => AsyncStorage.setItem(`marks:${chapterId}`, JSON.stringify(marks))).catch(() => {});
}

/** Logout: session.tsx clears the storage itself after this. */
export async function clearMarks() {
  clearTimeout(timer);
  store.clear();
  past = [];
  future = [];
  await writing;
}

// ---- The student's last tool, kept on this phone ----

export type MarkTool = {
  style: MarkStyle;
  color: string;
  free: boolean; // marker and underline follow the finger instead of staying level
  at: { x: number; y: number } | null; // the round tools button, as parts of the reading area; null = top right
  sizes: Record<MarkStyle, number>; // each style keeps its own
};
const styles: MarkStyle[] = ["marker", "underline", "box"];
const sizesFrom = (size: (style: MarkStyle) => number) => Object.fromEntries(styles.map((k) => [k, size(k)])) as MarkTool["sizes"];
export const DEFAULT_TOOL: MarkTool = { style: "marker", color: MARK_COLORS[0].hex, free: false, at: null, sizes: sizesFrom((k) => DEFAULTS[k].size) };
export const inkOf = (t: MarkTool): Ink => ({ style: t.style, color: t.color, size: t.sizes[t.style], alpha: DEFAULTS[t.style].alpha });
export const getTool = async (): Promise<MarkTool> => {
  try {
    const t = JSON.parse((await AsyncStorage.getItem("markTool")) ?? "null") as Partial<MarkTool> | null;
    return {
      style: styles.find((k) => k === t?.style) ?? DEFAULT_TOOL.style,
      color: MARK_COLORS.find((c) => c.hex === t?.color)?.hex ?? DEFAULT_TOOL.color,
      free: t?.free === true,
      at: [t?.at?.x, t?.at?.y].every((n) => typeof n === "number" && n >= 0 && n <= 1) ? { x: t!.at!.x, y: t!.at!.y } : null,
      sizes: sizesFrom((k) => {
        const n = t?.sizes?.[k];
        return Number.isFinite(n) ? limit(n!, ...LIMITS[k]) : DEFAULTS[k].size;
      }),
    };
  } catch {
    return DEFAULT_TOOL; // damaged
  }
};
export const saveTool = (t: MarkTool) => AsyncStorage.setItem("markTool", JSON.stringify(t));

export const getHintSeen = async () => (await AsyncStorage.getItem("markHint")) === "1";
export const setHintSeen = () => AsyncStorage.setItem("markHint", "1");
