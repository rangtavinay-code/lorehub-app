// Read along file made by api/scripts/sync-audio.py: where each word sits on the
// page and when it is spoken. No book text. x, y, w, h are fractions of the page.
type Box = [x: number, y: number, w: number, h: number];
export type Sync = {
  pages: [width: number, height: number][];
  lines: [page: number, ...Box][];
  words: [start: number, end: number, page: number, line: number, ...Box][]; // sorted by start
};

// What to light up right now.
export type Spot = { page: number; size: [number, number]; line: Box; word: Box };

/** Index of the last word that has started by time t, or -1. */
export function wordAt(words: Sync["words"], t: number): number {
  let lo = 0;
  let hi = words.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid][0] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export function spotAt(sync: Sync, index: number): Spot | null {
  const word = sync.words[index];
  if (!word) return null;
  const [, , page, line, ...box] = word;
  const [, ...lineBox] = sync.lines[line];
  return { page, size: sync.pages[page], line: lineBox, word: box };
}
