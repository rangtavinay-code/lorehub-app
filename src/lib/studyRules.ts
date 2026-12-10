// Finished chapters and bookmarks: the pure part (no phone imports, so node can test it).
import type { Part } from "./library";

export type Kept = { done: boolean; bookmarks: number[] }; // bookmarked pages, from 0, in order
export type KeptMap = Record<string, Kept>; // by chapter id
export type Field = keyof Kept;
export const keptKey = (chapterId: string, field: Field) => `${chapterId}:${field}`;
export const NOTHING: Kept = { done: false, bookmarks: [] };

/** The server's data, except the fields in `mine` (by keptKey), which this phone changed more recently. */
export function mergeKept(server: KeptMap, local: KeptMap, mine: Set<string>): KeptMap {
  const merged: KeptMap = {};
  for (const id of new Set([...Object.keys(server), ...Object.keys(local)])) {
    const s = server[id] ?? NOTHING;
    const l = local[id] ?? NOTHING;
    const done = (mine.has(keptKey(id, "done")) ? l : s).done;
    const bookmarks = (mine.has(keptKey(id, "bookmarks")) ? l : s).bookmarks;
    if (done || bookmarks.length > 0) merged[id] = { done, bookmarks };
  }
  return merged;
}

export const withPage = (pages: number[], page: number) =>
  pages.includes(page) ? pages.filter((p) => p !== page) : [...pages, page].sort((a, b) => a - b);

/** Finished / total, counting only chapters the student can open today. */
export function countDone(parts: Part[], kept: KeptMap) {
  const open = parts.flatMap((p) => p.chapters).filter((c) => !c.locked && (c.pages > 0 || c.hasAudio));
  return { done: open.filter((c) => kept[c.id]?.done).length, total: open.length };
}
