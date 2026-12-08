// Locked storage for offline use. Everything written here is encrypted
// (AES-256-GCM) with a key made on this phone and kept in its secure storage, so
// the files are useless outside the app, in a backup, or on another phone.
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import { canOpenOffline } from "./offlineRules";

const KEY = "lh_offline_key";
const CHECKED = "lh_offline_checked";
const SEEN = "lh_offline_seen";
// Readable with the screen locked (audio may change chapter then), never moved to another phone.
const STORE = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

export const vaultDir = () => new Directory(Paths.document, "offline");
// The phone's audio player can only play a normal file, so one unlocked copy
// lives here while its chapter is open.
export const playDir = () => new Directory(Paths.cache, "play");

// Goes up at every wipe: work started before a logout must not write after it.
let era = 0;
export const vaultEra = () => era;

let key: Promise<AESEncryptionKey> | null = null;
function getKey() {
  if (!key) {
    key = (async () => {
      const hex = await SecureStore.getItemAsync(KEY, STORE);
      if (hex) return AESEncryptionKey.import(hex, "hex");
      const fresh = await AESEncryptionKey.generate();
      await SecureStore.setItemAsync(KEY, await fresh.encoded("hex"), STORE);
      return fresh;
    })();
    key.catch(() => (key = null));
  }
  return key;
}

export async function openVault() {
  if (playDir().exists) playDir().delete(); // left behind if the app was killed
  // No key = nothing already here can ever be opened (e.g. restored from a backup).
  if (!(await SecureStore.getItemAsync(KEY, STORE)) && vaultDir().exists) vaultDir().delete();
  await getKey();
  vaultDir().create({ intermediates: true, idempotent: true });
}

export async function wipeVault() {
  era++;
  key = null;
  for (const dir of [vaultDir(), playDir()]) if (dir.exists) dir.delete();
  for (const k of [KEY, CHECKED, SEEN]) await SecureStore.deleteItemAsync(k, STORE);
}

export async function writeLocked(file: File, bytes: Uint8Array) {
  const sealed = await aesEncryptAsync(bytes, await getKey());
  await file.write(await sealed.combined());
}

const unseal = async (file: File) => AESSealedData.fromCombined(await file.bytes());
export const readLocked = async (file: File): Promise<Uint8Array> => aesDecryptAsync(await unseal(file), await getKey());
export const readLockedBase64 = async (file: File): Promise<string> =>
  aesDecryptAsync(await unseal(file), await getKey(), { output: "base64" });

export const writeLockedJson = (file: File, data: unknown) => writeLocked(file, new TextEncoder().encode(JSON.stringify(data)));
export const readLockedJson = async <T>(file: File): Promise<T> => JSON.parse(new TextDecoder().decode(await readLocked(file))) as T;

// Last good server replies, so the library and chapter lists open without internet.
const snapFile = (name: string) => new File(vaultDir(), `${name.replace(/[^\w-]/g, "_")}.snap`);

/** from: vaultEra() taken before the request, so a reply that lands after logout is dropped. */
export async function saveSnapshot(name: string, data: unknown, from: number) {
  if (from !== era) return;
  try {
    vaultDir().create({ intermediates: true, idempotent: true });
    await writeLockedJson(snapFile(name), data);
    if (from !== era && snapFile(name).exists) snapFile(name).delete(); // logged out while writing
  } catch {
    // Only costs offline use; the online reply is already on screen.
  }
}

export async function readSnapshot<T>(name: string): Promise<T | null> {
  try {
    const file = snapFile(name);
    return file.exists ? await readLockedJson<T>(file) : null;
  } catch {
    return null;
  }
}

const readTime = async (k: string) => Number((await SecureStore.getItemAsync(k, STORE)) ?? 0);

/** The server has just confirmed everything downloaded is still owned. */
export async function markChecked(from: number) {
  if (from !== era) return;
  const now = String(Date.now());
  await SecureStore.setItemAsync(CHECKED, now, STORE);
  await SecureStore.setItemAsync(SEEN, now, STORE);
}
export const lastChecked = () => readTime(CHECKED);

export async function offlineAllowed(): Promise<boolean> {
  const now = Date.now();
  const seen = await readTime(SEEN);
  const ok = canOpenOffline(now, await readTime(CHECKED), seen);
  if (now > seen) await SecureStore.setItemAsync(SEEN, String(now), STORE);
  return ok;
}
