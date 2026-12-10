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

const NEAR_X = 0.03; // of the page's width: covers a short word the audio didn't match

/** Index of the word at a point of the page (fractions), or -1. */
export function wordNear(words: Sync["words"], page: number, p: { x: number; y: number }): number {
  let best = -1;
  let least = Infinity;
  words.forEach(([, , on, , x, y, w, h], i) => {
    if (on !== page) return;
    const dx = Math.max(x - p.x, p.x - (x + w), 0);
    const dy = Math.max(y - p.y, p.y - (y + h), 0);
    if (dx > NEAR_X || dy > h / 2 || dx + dy >= least) return;
    best = i;
    least = dx + dy;
  });
  return best;
}
