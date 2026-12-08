// Pure rules for downloaded chapters (no phone code here, so offlineRules.test.ts can run them).
import type { Book, Study } from "./library";

export const OFFLINE_DAYS = 30; // without internet, before ownership must be checked again
const DAY = 24 * 60 * 60 * 1000;
const CLOCK_SLACK = 10 * 60 * 1000; // phones correct their own clock by a little

/** checkedAt: last time the server confirmed the library. lastSeen: latest time this phone has shown. */
export function canOpenOffline(now: number, checkedAt: number, lastSeen: number): boolean {
  if (!checkedAt || now < lastSeen - CLOCK_SLACK) return false; // never checked, or the clock was turned back
  return now - checkedAt <= OFFLINE_DAYS * DAY;
}

export type SavedInfo = { id: string; book: string; variant: string | null; audio: number };
export const scopeKey = (book: string, variant?: string | null) => `${book}:${variant ?? ""}`;

/** Does the student still own this book, and this variant of it? */
export function ownsScope(books: Book[], book: string, variant: string | null): boolean {
  const b = books.find((x) => x.id === book);
  if (!b) return false;
  return !variant || !!b.variants?.some((v) => v.id === variant && v.owned);
}

/** What must go after a fresh check. studies: by scopeKey; null = the server refused that book. */
export function noLongerOwned(saved: SavedInfo[], books: Book[], studies: Map<string, Study | null>) {
  const remove: string[] = [];
  const dropAudio: string[] = []; // audiobook ended, ebook still owned
  for (const s of saved) {
    const study = ownsScope(books, s.book, s.variant) ? studies.get(scopeKey(s.book, s.variant)) : null;
    if (study === undefined) continue; // downloaded while the check was running
    const chapter = study?.parts.flatMap((p) => p.chapters).find((c) => c.id === s.id);
    if (!chapter || chapter.locked) remove.push(s.id);
    else if (s.audio > 0 && !chapter.hasAudio) dropAudio.push(s.id);
  }
  return { remove, dropAudio };
}
