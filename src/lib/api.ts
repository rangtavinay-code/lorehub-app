// One door to the LoreHub API. Sends `X-Client: app` so the API answers with
// tokens instead of browser cookies; tokens live in the phone's secure storage.
import * as SecureStore from "expo-secure-store";

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "https://api.lorehub.in";
export const MEDIA_URL = process.env.EXPO_PUBLIC_MEDIA_URL ?? "https://media.lorehub.in";

const ACCESS = "lh_access";
const REFRESH = "lh_refresh";

export type Tokens = { accessToken: string; refreshToken: string };

export class ApiError extends Error {
  constructor(public status: number, message: string, public body: Record<string, unknown> = {}) {
    super(message);
  }
}

export const saveTokens = async (t: Tokens) => {
  await SecureStore.setItemAsync(ACCESS, t.accessToken);
  await SecureStore.setItemAsync(REFRESH, t.refreshToken);
};
export const getRefreshToken = () => SecureStore.getItemAsync(REFRESH);
export const clearTokens = async () => {
  await SecureStore.deleteItemAsync(ACCESS);
  await SecureStore.deleteItemAsync(REFRESH);
};

// Called when the session can't be renewed, so the app drops back to login.
let onSignedOut: () => void = () => {};
export const setSignedOutHandler = (fn: () => void) => (onSignedOut = fn);

async function send(path: string, method: string, body: unknown, token: string | null) {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      "X-Client": "app",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { res, json };
}

// One refresh at a time: parallel 401s all wait on the same renewal.
// false = the server refused it (signed out). No internet or a server fault
// throws instead: signing out would delete the student's downloads.
let refreshing: Promise<boolean> | null = null;
function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const refreshToken = await getRefreshToken();
      if (!refreshToken) return false;
      const { res, json } = await send("/api/auth/refresh", "POST", { refreshToken }, null);
      if (res.status === 401) return false;
      if (!res.ok) throw new ApiError(res.status, "Something went wrong. Please try again.");
      await saveTokens(json.data as Tokens);
      return true;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Calls the API and returns `data`. Throws ApiError with the server's message. */
export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined ? "POST" : "GET");
  let { res, json } = await send(path, method, opts.body, await SecureStore.getItemAsync(ACCESS));

  if (res.status === 401 && !path.startsWith("/api/auth/login")) {
    if (await refresh()) {
      ({ res, json } = await send(path, method, opts.body, await SecureStore.getItemAsync(ACCESS)));
    } else if (await getRefreshToken()) {
      await clearTokens();
      onSignedOut();
    }
  }
  if (!res.ok) throw new ApiError(res.status, String(json.error ?? "Something went wrong. Please try again."), json);
  return json.data as T;
}

/** The server answered and said no, so a copy kept on the phone must not be used instead. */
export const isRefusal = (e: unknown) => e instanceof ApiError && [401, 403, 404].includes(e.status);

export const errorText = (e: unknown) =>
  e instanceof ApiError ? e.message : "Can't reach LoreHub. Check your internet and try again.";
