// Downloaded chapters: pages, audio and the Read along file, encrypted by vault.ts.
// Nothing unencrypted touches the phone's storage while downloading.
//
// offline/{chapterId}/  m = manifest, p0.. = pages, a0.. = audio pieces, s = Read along
// A chapter is built in {chapterId}.part and renamed at the end, so a folder
// with the plain name is always complete.
import { fetch } from "expo/fetch";
import { Directory, File, FileMode, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";
import { Alert } from "react-native";
import { ApiError, errorText, isRefusal } from "./api";
import { getAudioUrls, getPageUrls, loadStudy, type Book, type Chapter, type Study } from "./library";
import { noLongerOwned, ownsScope, scopeKey, type SavedInfo } from "./offlineRules";
import type { Sync } from "./readAlong";
import { markChecked, offlineAllowed, openVault, playDir, readLocked, readLockedBase64, readLockedJson, vaultDir, vaultEra, wipeVault, writeLocked, writeLockedJson } from "./vault";

const PIECE = 4 * 1024 * 1024; // audio is fetched in pieces, to keep memory low
const MIN_FREE = 200 * 1024 * 1024; // leave the phone some room

export const EXPIRED_MSG = "Connect to the internet once to keep reading your downloads.";

export type Scope = { book: string; variant: string | null };
export type Manifest = SavedInfo & {
  pages: number; // audio (from SavedInfo): number of pieces, 0 = none
  sync: boolean;
  print: string; // changes when the files on the server change
};

// ---- What the buttons show ----

const saved = new Map<string, Manifest>();
const busy = new Map<string, number>(); // 0..1, or -1 = waiting its turn
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((fn) => fn());
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** "none", "saved", or progress as a number (-1 = waiting). */
export type SaveState = "none" | "saved" | number;
const stateOf = (id: string): SaveState => busy.get(id) ?? (saved.has(id) ? "saved" : "none");
export const useSaveState = (id: string) => useSyncExternalStore(subscribe, () => stateOf(id));

/** How many of these chapters are saved, and how many are on their way. */
export function useSaveCounts(ids: string[]) {
  const done = useSyncExternalStore(subscribe, () => ids.filter((id) => stateOf(id) === "saved").length);
  const going = useSyncExternalStore(subscribe, () => ids.filter((id) => busy.has(id)).length);
  return { done, going };
}

export const isSaved = (id: string) => saved.has(id);

/** Worth a download button: open to this student and has something to save. */
export const canSave = (c: Chapter) => !c.locked && (c.pages > 0 || c.hasAudio);

// ---- Start and wipe ----

const chapterDir = (id: string) => new Directory(vaultDir(), id);

let started: Promise<void> | null = null;
export function startOffline() {
  started ??= (async () => {
    await openVault();
    for (const item of vaultDir().list()) {
      if (!(item instanceof Directory)) continue;
      try {
        if (item.name.endsWith(".part")) throw new Error("unfinished");
        saved.set(item.name, await readLockedJson<Manifest>(new File(item, "m")));
      } catch {
        item.delete();
      }
    }
    changed();
  })().catch(() => {
    started = null; // secure storage not ready: no downloads now, try again later
  }) as Promise<void>;
  return started;
}

export async function wipeOffline() {
  queue.length = 0;
  current?.stop.abort();
  saved.clear();
  busy.clear();
  changed();
  await wipeVault();
}

// ---- Downloading, one chapter at a time ----

type Job = { chapter: Chapter; scope: Scope; stop: AbortController; quiet: boolean };
const queue: Job[] = [];
let current: Job | null = null;
let failed = "";

export function saveChapters(chapters: Chapter[], scope: Scope, quiet = false) {
  for (const chapter of chapters) {
    if (!canSave(chapter) || busy.has(chapter.id) || (saved.has(chapter.id) && !quiet)) continue;
    queue.push({ chapter, scope, stop: new AbortController(), quiet });
    if (!quiet) busy.set(chapter.id, -1);
  }
  changed();
  void pump();
}

export function cancelSave(ids: string[]) {
  for (let i = queue.length - 1; i >= 0; i--) if (ids.includes(queue[i].chapter.id)) queue.splice(i, 1);
  if (current && ids.includes(current.chapter.id)) current.stop.abort();
  ids.forEach((id) => busy.delete(id));
  changed();
}

export function removeSaved(ids: string[]) {
  for (const id of ids) {
    saved.delete(id);
    const dir = chapterDir(id);
    if (dir.exists) dir.delete();
  }
  changed();
}

async function pump() {
  if (current) return;
  while ((current = queue.shift() ?? null)) {
    const job = current;
    try {
      await download(job);
    } catch (e) {
      if (!job.stop.signal.aborted && !job.quiet) {
        failed = errorText(e);
        // No internet: the rest would fail too.
        if (!(e instanceof ApiError)) cancelSave(queue.map((j) => j.chapter.id));
      }
    }
    // Cancelled and tapped again: the new turn is already waiting, keep its mark.
    if (!job.quiet && !queue.some((j) => j.chapter.id === job.chapter.id)) busy.delete(job.chapter.id);
    changed();
  }
  if (failed) Alert.alert("Couldn't download", failed);
  failed = "";
}

async function get(url: string, signal: AbortSignal, range?: string) {
  const res = await fetch(url, { signal, headers: range ? { Range: range } : undefined });
  if (!res.ok) throw new ApiError(res.status, "A file couldn't be downloaded. Please try again.");
  return res;
}

// Asks for one byte of each file: enough to see its version and size.
async function look(chapter: Chapter, signal: AbortSignal) {
  const pages = chapter.pages > 0 ? await getPageUrls(chapter.id) : [];
  const media = chapter.hasAudio ? await getAudioUrls(chapter.id) : null;
  const marks: string[] = [];
  let audioSize = 0;
  for (const url of [...pages, media?.audio, media?.sync]) {
    if (!url) continue;
    const res = await get(url, signal, "bytes=0-0");
    await res.arrayBuffer();
    const size = res.headers.get("content-range")?.split("/")[1] ?? "";
    marks.push(`${res.headers.get("etag") ?? ""}/${size}`);
    if (url === media?.audio) audioSize = Number(size);
  }
  if (media && !audioSize) throw new ApiError(0, "The audio couldn't be downloaded. Please try again.");
  return { pages, media, audioSize, print: marks.join("|") };
}

async function download({ chapter, scope, stop, quiet }: Job) {
  const { signal } = stop;
  const era = vaultEra();
  await startOffline();
  const src = await look(chapter, signal);
  if (quiet && saved.get(chapter.id)?.print === src.print) return; // still the newest

  const pieces = Math.ceil(src.audioSize / PIECE);
  const total = src.pages.length + pieces + 1;
  let done = 0;
  const part = new Directory(vaultDir(), `${chapter.id}.part`);
  const keep = async (name: string, bytes: Uint8Array) => {
    if (signal.aborted) throw new Error("cancelled");
    if (Paths.availableDiskSpace < MIN_FREE) throw new ApiError(0, "Your phone is almost full. Free up some space and try again.");
    await writeLocked(new File(part, name), bytes);
    done++;
    if (!quiet && !signal.aborted) {
      busy.set(chapter.id, done / total);
      changed();
    }
  };

  if (part.exists) part.delete();
  part.create({ intermediates: true });
  try {
    for (const [i, url] of src.pages.entries()) await keep(`p${i}`, await (await get(url, signal)).bytes());
    for (let i = 0; i < pieces; i++) {
      const from = i * PIECE;
      const to = Math.min(from + PIECE, src.audioSize) - 1;
      const bytes = await (await get(src.media!.audio, signal, `bytes=${from}-${to}`)).bytes();
      if (bytes.length !== to - from + 1) throw new ApiError(0, "The audio couldn't be downloaded. Please try again.");
      await keep(`a${i}`, bytes);
    }
    if (src.media?.sync) {
      // A long audio download can outlive this link.
      const res = await get(src.media.sync, signal).catch(async () => {
        const fresh = (await getAudioUrls(chapter.id)).sync;
        if (!fresh) throw new ApiError(0, "Read along couldn't be downloaded. Please try again.");
        return get(fresh, signal);
      });
      await keep("s", await res.bytes());
    }
    const m: Manifest = { id: chapter.id, ...scope, pages: src.pages.length, audio: pieces, sync: !!src.media?.sync, print: src.print };
    await writeLockedJson(new File(part, "m"), m);

    // Cancelled, logged out, or (a quiet update) removed by the student meanwhile.
    if (signal.aborted || era !== vaultEra() || (quiet && !saved.has(chapter.id))) throw new Error("cancelled");
    const old = chapterDir(chapter.id);
    if (old.exists) old.delete();
    part.rename(chapter.id);
    saved.set(chapter.id, m);
  } catch (e) {
    const left = new Directory(vaultDir(), `${chapter.id}.part`);
    if (left.exists) left.delete();
    throw e;
  }
}

/** Picks up corrected pages, new audio or a new Read along file. Silent; needs internet. */
export function updateSaved(chapter: Chapter) {
  const m = saved.get(chapter.id);
  if (m) saveChapters([chapter], { book: m.book, variant: m.variant }, true);
}

// ---- Ownership ----

/** Asks the server about every downloaded book and deletes what is no longer owned. */
export async function verifySaved(books: Book[]) {
  const era = vaultEra();
  await startOffline();
  const studies = new Map<string, Study | null>();
  for (const { book, variant } of saved.values()) {
    const key = scopeKey(book, variant);
    if (studies.has(key) || !ownsScope(books, book, variant)) continue;
    studies.set(
      key,
      await loadStudy(book, variant, true).catch((e) => {
        if (isRefusal(e) && (e as ApiError).status !== 401) return null;
        throw e; // no answer: nothing is deleted and the 30 days keep counting
      })
    );
  }
  if (era !== vaultEra()) return;
  const { remove, dropAudio } = noLongerOwned([...saved.values()], books, studies);
  removeSaved(remove);
  for (const id of dropAudio) await removeAudio(id);
  await markChecked(era);
}

async function removeAudio(id: string) {
  const m = saved.get(id);
  if (!m) return;
  if (m.pages === 0) return removeSaved([id]);
  const left: Manifest = { ...m, audio: 0, sync: false, print: "" };
  await writeLockedJson(new File(chapterDir(id), "m"), left);
  saved.set(id, left);
  for (const name of ["s", ...Array.from({ length: m.audio }, (_, i) => `a${i}`)]) {
    const file = new File(chapterDir(id), name);
    if (file.exists) file.delete();
  }
}

// ---- Reading ----

/** The downloaded chapter, or null if there is none or it was too long without internet. */
export async function openSaved(id: string): Promise<Manifest | null> {
  await startOffline();
  const m = saved.get(id);
  return m && (await offlineAllowed()) ? m : null;
}

/** Unlocked in memory only. */
export const readPage = async (id: string, page: number) =>
  `data:image/webp;base64,${await readLockedBase64(new File(chapterDir(id), `p${page}`))}`;

export const readSync = (id: string) => readLockedJson<Sync>(new File(chapterDir(id), "s"));

/** Unlocks the audio into the app's private temp folder. Delete the file when the player closes. */
export async function unlockAudio(m: Manifest): Promise<File> {
  playDir().create({ intermediates: true, idempotent: true });
  const out = new File(playDir(), `${Date.now()}.mp3`);
  out.create();
  const handle = out.open(FileMode.ReadWrite);
  try {
    for (let i = 0; i < m.audio; i++) await handle.writeBytes(await readLocked(new File(chapterDir(m.id), `a${i}`)));
  } catch (e) {
    handle.close();
    lockAudio(out);
    throw e;
  }
  handle.close();
  return out;
}

export function lockAudio(file: File) {
  if (file.exists) file.delete();
}
