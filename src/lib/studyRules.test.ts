// Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Chapter } from "./library.ts";
import { wordNear, type Sync } from "./readAlong.ts";
import { countDone, keptKey, mergeKept, withPage } from "./studyRules.ts";

test("the server wins, except for what this phone changed and has not sent", () => {
  const server = { a: { done: true, bookmarks: [1] }, b: { done: true, bookmarks: [] } };
  const local = { a: { done: false, bookmarks: [4] }, b: { done: false, bookmarks: [] }, c: { done: true, bookmarks: [2] } };
  assert.deepEqual(mergeKept(server, local, new Set()), server);
  // Field by field: an unsent tick must not bring old bookmarks back.
  assert.deepEqual(mergeKept(server, local, new Set([keptKey("a", "done"), keptKey("c", "bookmarks")])), {
    a: { done: false, bookmarks: [1] },
    b: { done: true, bookmarks: [] },
    c: { done: false, bookmarks: [2] },
  });
});

test("a bookmark is added in order and removed", () => {
  assert.deepEqual(withPage([2, 10], 9), [2, 9, 10]);
  assert.deepEqual(withPage([2, 9, 10], 9), [2, 10]);
});

test("locked and coming soon chapters are not counted", () => {
  const ch = (id: string, c: Partial<Chapter> = {}): Chapter => ({ id, number: 1, title: id, pages: 5, locked: false, hasAudio: false, seconds: null, ...c });
  const parts = [{ id: "p", title: "", chapters: [ch("a"), ch("b"), ch("locked", { locked: true }), ch("soon", { pages: 0 }), ch("audio", { pages: 0, hasAudio: true })] }];
  const done = { done: true, bookmarks: [] };
  assert.deepEqual(countDone(parts, { a: done, audio: done, locked: done, soon: done, other: done }), { done: 2, total: 3 });
});

test("holding the page finds the word under the finger", () => {
  // Two lines on page 0, the first word again on page 1.
  const words: Sync["words"] = [
    [1, 2, 0, 0, 0.1, 0.1, 0.1, 0.02],
    [2, 3, 0, 0, 0.22, 0.1, 0.1, 0.02],
    [3, 4, 0, 1, 0.1, 0.13, 0.1, 0.02],
    [5, 6, 1, 2, 0.1, 0.1, 0.1, 0.02],
  ];
  assert.equal(wordNear(words, 0, { x: 0.15, y: 0.11 }), 0);
  assert.equal(wordNear(words, 0, { x: 0.215, y: 0.11 }), 1); // the gap: the closer word
  assert.equal(wordNear(words, 0, { x: 0.15, y: 0.139 }), 2);
  assert.equal(wordNear(words, 1, { x: 0.15, y: 0.11 }), 3);
  assert.equal(wordNear(words, 0, { x: 0.15, y: 0.5 }), -1); // a picture
  assert.equal(wordNear(words, 0, { x: 0.6, y: 0.11 }), -1); // the empty end of a line
});
