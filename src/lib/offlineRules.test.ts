// Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Book, Study } from "./library";
import { canOpenOffline, noLongerOwned, ownsScope } from "./offlineRules.ts";

const DAY = 86_400_000;
const T = 1_800_000_000_000;

test("opens for 30 days, and not with the clock turned back", () => {
  assert.equal(canOpenOffline(T + 30 * DAY, T, T), true);
  assert.equal(canOpenOffline(T + 30 * DAY + 1, T, T), false);
  assert.equal(canOpenOffline(T + DAY, T, T + 20 * DAY), false);
  assert.equal(canOpenOffline(T, 0, 0), false);
});

const book = (id: string, owned?: Record<string, boolean>): Book => ({
  id, title: id, subtitle: "", cover: null,
  variants: owned && Object.entries(owned).map(([v, o]) => ({ id: v, title: v, cover: null, owned: o })),
});
const study = (...ch: [id: string, locked: boolean, hasAudio: boolean][]): Study => ({
  watermark: { email: "", phone: null },
  parts: [{ id: "p", title: "", chapters: ch.map(([id, locked, hasAudio]) => ({ id, locked, hasAudio, number: 1, title: "", pages: 1, seconds: null })) }],
});

test("an unbought variant is not owned", () => {
  const books = [book("epfo", { a: true, b: false })];
  assert.equal(ownsScope(books, "epfo", "a"), true);
  assert.equal(ownsScope(books, "epfo", "b"), false);
  assert.equal(ownsScope(books, "gone", null), false);
});

test("deletes only what is no longer owned", () => {
  const saved = [
    { id: "keep", book: "geo", variant: null, audio: 2 },
    { id: "noAudio", book: "geo", variant: null, audio: 2 },
    { id: "locked", book: "geo", variant: null, audio: 0 },
    { id: "lostVariant", book: "epfo", variant: "b", audio: 0 },
    { id: "refused", book: "old", variant: null, audio: 0 },
    { id: "justSaved", book: "new", variant: null, audio: 0 },
  ];
  const books = [book("geo"), book("epfo", { a: true, b: false }), book("old"), book("new")];
  const studies = new Map([["geo:", study(["keep", false, true], ["noAudio", false, false], ["locked", true, false])], ["old:", null]]);
  assert.deepEqual(noLongerOwned(saved, books, studies), { remove: ["locked", "lostVariant", "refused"], dropAudio: ["noAudio"] });
});
