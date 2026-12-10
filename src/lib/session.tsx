// Signed-in state for the whole app, backed by the LoreHub API.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import * as WebBrowser from "expo-web-browser";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Alert, AppState } from "react-native";
import { ApiError, api, clearTokens, getRefreshToken, saveTokens, setSignedOutHandler, type Tokens } from "./api";
import { clearMarks, sendMarks, unsentMarks } from "./highlights";
import { clearStudyCache, loadBooks, type Book, type User } from "./library";
import { startOffline, verifySaved, wipeOffline } from "./offline";
import { syncProgress } from "./progress";
import { clearKept, openKept, sendKept, unsentKept } from "./study";
import { lastChecked, readSnapshot, saveSnapshot, vaultEra } from "./vault";

type LoginResult = "ok" | "bad" | "cancelled";

type Session = {
  ready: boolean; // false while a saved login is being restored
  user: User | null;
  books: Book[];
  signInWithPassword: (email: string, password: string) => Promise<LoginResult>;
  signInWithGoogle: () => Promise<LoginResult>;
  signInWithLink: (tokenHash: string) => Promise<void>;
  emailLoginLink: (email: string) => Promise<void>;
  saveProfile: (patch: { fullName?: string; phone?: string; password?: string }) => Promise<void>;
  reloadBooks: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
};

const RECHECK_MS = 12 * 60 * 60 * 1000; // ask the server again when the app comes back after this long

const Ctx = createContext<Session | null>(null);

// Only used for the Google hand-off: Supabase proves the Google account, then
// the API swaps that for a LoreHub session. Nothing is kept here.
const supabase = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL ?? "", process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "", {
  auth: { flowType: "pkce", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const CAP_MSG = "You're logged in on 2 devices. Log out of the others and continue here?";
const askLogoutOthers = () =>
  new Promise<boolean>((resolve) =>
    Alert.alert("Too many devices", CAP_MSG, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: "Log out others", style: "destructive", onPress: () => resolve(true) },
    ])
  );

const askLoseUnsent = () =>
  new Promise<boolean>((resolve) =>
    Alert.alert("Not everything is saved yet", "Some highlights, bookmarks or finished chapters haven't reached your account. If you log out now they will be lost. Connect to the internet first to keep them.", [
      { text: "Stay logged in", style: "cancel", onPress: () => resolve(false) },
      { text: "Log out anyway", style: "destructive", onPress: () => resolve(true) },
    ])
  );

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [books, setBooks] = useState<Book[]>([]);

  const wipeLocal = useCallback(async () => {
    // Logging out wipes this phone's reading data and downloads too.
    setUser(null);
    setBooks([]);
    // First, so a reply still on its way can't sign the student back in.
    await wipeOffline().catch(() => {}); // a file that won't delete must not block the logout
    await clearTokens();
    await clearMarks();
    await clearKept();
    await AsyncStorage.clear();
    clearStudyCache();
  }, []);

  // After any login: who they are, what they own, where they stopped.
  const load = useCallback(async () => {
    const era = vaultEra();
    const [me, profile] = await Promise.all([
      api<{ email: string; full_name: string | null; phone: string | null; avatar_url: string | null }>("/api/auth/me"),
      api<{ has_set_password: boolean }>("/api/auth/profile"),
    ]);
    const name = me.full_name && me.full_name !== "LoreHub Student" ? me.full_name : null;
    const avatar = me.avatar_url?.startsWith("https://") ? me.avatar_url : null;
    const u: User = { email: me.email, name, phone: me.phone, hasPassword: profile.has_set_password, avatar };
    // Library and progress need onboarding done (the API refuses before).
    if (name && me.phone && profile.has_set_password) {
      const [list] = await Promise.all([loadBooks(), syncProgress().catch(() => {})]);
      if (era !== vaultEra()) return; // signed out meanwhile
      setBooks(list);
      void sendMarks(); // highlights made without internet
      void saveSnapshot("library", { user: u, books: list }, era);
      verifySaved(list).catch(() => {}); // no answer = tried again next time
    }
    if (era === vaultEra()) setUser(u);
  }, []);

  useEffect(() => {
    setSignedOutHandler(() => void wipeLocal());
    let stale = false; // showing the phone's copy of the library
    let loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try {
        await load();
        stale = false;
      } catch (e) {
        // No internet or a server fault: keep the session and the downloads.
        if (e instanceof ApiError && e.status === 401) await wipeLocal();
      } finally {
        loading = false;
      }
    };
    (async () => {
      try {
        await startOffline();
        await openKept();
        if (!(await getRefreshToken())) return;
        // Open with the copy on the phone, then ask the server.
        const copy = await readSnapshot<{ user: User; books: Book[] }>("library");
        stale = true;
        if (copy) {
          setUser(copy.user);
          setBooks(copy.books);
          setReady(true);
        }
        await refresh();
      } finally {
        setReady(true);
      }
    })();
    const sub = AppState.addEventListener("change", async (state) => {
      if (state !== "active" || !(await getRefreshToken())) return;
      void sendMarks();
      void sendKept();
      if (stale || Date.now() - (await lastChecked()) > RECHECK_MS) await refresh();
    });
    return () => sub.remove();
  }, [load, wipeLocal]);

  const finish = async (data: Tokens) => {
    await saveTokens(data);
    await load();
  };

  const value: Session = {
    ready,
    user,
    books,

    async signInWithPassword(email, password) {
      const body = { email: email.trim().toLowerCase(), password };
      try {
        await finish(await api<Tokens>("/api/auth/login", { body }));
        return "ok";
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return "bad";
        if (e instanceof ApiError && e.status === 403 && e.body.capTicket) {
          if (!(await askLogoutOthers())) return "cancelled";
          await finish(await api<Tokens>("/api/auth/login", { body: { ...body, logoutAll: true, capTicket: e.body.capTicket } }));
          return "ok";
        }
        throw e;
      }
    },

    async signInWithGoogle() {
      // Fixed, not Linking.createURL(): in Expo Go that gives exp://<PC's IP>, which
      // Supabase always refuses (even when allowlisted) and sends to the website.
      const redirectTo = "lorehub://auth-callback";
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (error || !data.url) throw new ApiError(0, "Google sign-in failed. Please try again.");
      const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (res.type !== "success") return "cancelled";
      const code = new URL(res.url).searchParams.get("code");
      if (!code) throw new ApiError(0, "Google sign-in failed. Please try again.");
      const { data: sess, error: exErr } = await supabase.auth.exchangeCodeForSession(code);
      if (exErr || !sess.session) throw new ApiError(0, "Google sign-in failed. Please try again.");
      const accessToken = sess.session.access_token;
      try {
        await finish(await api<Tokens>("/api/auth/google", { body: { accessToken } }));
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 403 && e.message.includes("devices"))) throw e;
        if (!(await askLogoutOthers())) return "cancelled";
        await finish(await api<Tokens>("/api/auth/google", { body: { accessToken, logoutAll: true } }));
      }
      return "ok";
    },

    async signInWithLink(tokenHash) {
      await finish(await api<Tokens>("/api/auth/magic-login", { body: { tokenHash } }));
    },

    async emailLoginLink(email) {
      await api("/api/auth/app-login-link", { body: { email: email.trim().toLowerCase() } });
    },

    async saveProfile(patch) {
      await api("/api/auth/set-password", { method: "PATCH", body: patch });
      await load();
    },

    async reloadBooks() {
      const era = vaultEra();
      const list = await loadBooks();
      if (era !== vaultEra() || !user) return;
      clearStudyCache();
      setBooks(list);
      void saveSnapshot("library", { user, books: list }, era);
      verifySaved(list).catch(() => {});
    },

    async signOut() {
      await Promise.all([sendMarks(), sendKept()]); // logging out wipes the phone
      const unsent = (await unsentMarks().catch(() => 0)) + (await unsentKept());
      if (unsent > 0 && !(await askLoseUnsent())) return;
      const refreshToken = await getRefreshToken();
      // Frees this phone's device slot; signs out locally even if offline.
      await api("/api/auth/logout", { body: { refreshToken } }).catch(() => {});
      await wipeLocal();
    },

    async deleteAccount(password) {
      await api("/api/auth/delete-account", { body: { password } });
      await wipeLocal();
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}

// Onboarding asks only for what is missing, in this order.
export const missingSteps = (u: User) =>
  (["name", "phone", "password"] as const).filter((k) => (k === "password" ? !u.hasPassword : !u[k]));
