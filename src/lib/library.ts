// Library data from the API, shaped for the screens. Rule: the app only shows
// what the student owns, and never a price (store rules), even though some
// API replies carry prices for the website.
import { MEDIA_URL, api, isRefusal } from "./api";
import { readSnapshot, saveSnapshot, vaultEra } from "./vault";

export type Chapter = {
  id: string;
  number: number; // as on the website: restarts in each part, can be 0
  title: string;
  pages: number; // 0 = pages not ready yet
  locked: boolean; // true = "Not included in your plan"
  hasAudio: boolean;
  seconds: number | null; // audio length
};

export type Part = { id: string; title: string; chapters: Chapter[] };

// A named slice of a book sold on its own (website "variants"). Each one is its
// own reader. owned = false: listed locked, never opens.
export type Variant = { id: string; title: string; cover: string | null; owned: boolean };

export type Book = {
  id: string; // product or subscription product id
  title: string;
  subtitle: string;
  cover: string | null;
  accessTill?: string; // ISO date, only for subscriptions
  subscriptionId?: string; // for cancel
  variants?: Variant[]; // set on a book sold in parts
};

export type User = {
  email: string;
  name: string | null;
  phone: string | null;
  hasPassword: boolean;
  avatar?: string | null; // missing in copies saved by older app versions
};

// Reader scope: one book, or one variant of it.
export type Study = {
  parts: Part[];
  watermark: { email: string; phone: string | null };
};

type PurchaseRow = {
  product: { id: string; title: string; cover_image_url: string | null };
  product_plan: { includes_audiobook: boolean } | null;
  variants?: { id: string; title: string; is_all: boolean; mockup_image_url: string | null }[];
  all_variants?: { id: string; title: string; mockup_image_url: string | null }[];
  subscription_status?: string;
  subscription_id?: string;
  access_till?: string | null;
};

export async function loadBooks(): Promise<Book[]> {
  const rows = await api<PurchaseRow[]>("/api/orders/my-purchases");
  return rows.map((r) => {
    const isSub = !!r.subscription_status;
    const bought = r.variants ?? [];
    const ownsAll = bought.some((v) => v.is_all);
    // "All parts" is a buying bundle with no chapters of its own, so never listed.
    const owned = bought.filter((v) => !v.is_all);
    // Admin replies carry no all_variants, so owned ones must come from `variants`.
    const rest = (r.all_variants ?? []).filter((v) => !owned.some((o) => o.id === v.id));
    const list: Variant[] = [
      ...owned.map((v) => ({ id: v.id, title: v.title, cover: v.mockup_image_url, owned: true })),
      ...rest.map((v) => ({ id: v.id, title: v.title, cover: v.mockup_image_url, owned: ownsAll })),
    ];
    const variants = list.length > 0 ? list : undefined;
    return {
      id: r.product.id,
      title: r.product.title,
      cover: r.product.cover_image_url,
      subtitle: isSub ? "Subscription" : r.product_plan?.includes_audiobook ? "Ebook + Audiobook" : "Ebook",
      ...(isSub ? { accessTill: r.access_till ?? undefined, subscriptionId: r.subscription_id } : {}),
      variants,
    };
  });
}

type StudyReply = {
  access: { email: string; phone: string | null };
  parts: {
    id: string;
    title: string;
    edition_month: string | null;
    locked: boolean;
    chapters: { id: string; chapter_number: number; title: string; page_count: number | null; has_pages: boolean; has_audio: boolean; duration_seconds: number | null }[];
  }[];
};

const SLOW_MS = 4000;

// The server's reply, or the copy kept on this phone when there is no internet
// (or it is too slow). Never the copy when the server refuses.
function orSnapshot<T>(net: Promise<T>, name: string): Promise<T> {
  const failed = net.catch(async (e) => {
    const copy = isRefusal(e) ? null : await readSnapshot<T>(name);
    if (!copy) throw e;
    return copy;
  });
  const slow = new Promise<T>((resolve) => {
    const timer = setTimeout(() => readSnapshot<T>(name).then((copy) => copy && resolve(copy)), SLOW_MS);
    const stop = () => clearTimeout(timer);
    net.then(stop, stop);
  });
  return Promise.race([failed, slow]);
}

// Cached per sign-in; cleared on sign-out (clearStudyCache).
const studyCache = new Map<string, Promise<Study>>();
export const clearStudyCache = () => studyCache.clear();

/** fresh: ask the server even if cached, and fail rather than use the phone's copy. */
export function loadStudy(bookId: string, variantId?: string | null, fresh = false): Promise<Study> {
  const key = `${bookId}:${variantId ?? ""}`;
  const hit = studyCache.get(key);
  if (hit && !fresh) return hit;

  const era = vaultEra();
  const net = api<StudyReply>(
    `/api/content/products/${bookId}/study${variantId ? `?variant=${encodeURIComponent(variantId)}` : ""}`
  ).then(
    (r): Study => ({
      watermark: { email: r.access.email, phone: r.access.phone },
      parts: r.parts.map((p) => ({
        id: p.id,
        title: p.title || p.edition_month || "",
        chapters: p.chapters.map((c) => ({
          id: c.id,
          number: c.chapter_number,
          title: c.title,
          pages: c.has_pages ? c.page_count ?? 0 : 0,
          locked: p.locked,
          hasAudio: c.has_audio,
          seconds: c.duration_seconds,
        })),
      })),
    })
  );
  const shown = fresh ? net : orSnapshot(net, `study-${key}`);
  if (!fresh) studyCache.set(key, shown);
  net.then(
    (study) => {
      if (era !== vaultEra()) return; // signed out meanwhile
      studyCache.set(key, net);
      void saveSnapshot(`study-${key}`, study, era);
    },
    () => studyCache.get(key) === shown && studyCache.delete(key) // let a failed load retry
  );
  return shown;
}

/** Signed page image links, in page order. They last 15 minutes. */
export async function getPageUrls(chapterId: string): Promise<string[]> {
  const r = await api<{ pages: { page: number; url: string }[] }>(`/api/content/chapters/${chapterId}/page-urls`);
  return r.pages.sort((a, b) => a.page - b.page).map((p) => p.url);
}

/** Audio link (1 hour) and the Read along file's link (15 minutes, null = none). */
export async function getAudioUrls(chapterId: string): Promise<{ audio: string; sync: string | null }> {
  const r = await api<{ ticket: string; syncUrl?: string | null }>(`/api/content/chapters/${chapterId}/media-ticket`, { method: "POST" });
  return { audio: `${MEDIA_URL}/audio/${chapterId}?t=${encodeURIComponent(r.ticket)}`, sync: r.syncUrl ?? null };
}

// Inside a variant a part is called a "Subject" (user wording 2026-12-06);
// a variant-less book keeps its own part titles as they are.
export const partLabel = (part: Part, index: number, inVariant: boolean) =>
  inVariant ? `Subject ${index + 1} · ${part.title}` : part.title;

export const countChapters = (parts: Part[]) => parts.reduce((n, p) => n + p.chapters.length, 0);

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
