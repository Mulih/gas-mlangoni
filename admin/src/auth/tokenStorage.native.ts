import * as SecureStore from "expo-secure-store";   // encrypted storage: Android Keystore
import type { StoredSession, TokenStorage } from "./tokenStorage.types";

// The name the session is saved under. Separate from the vendor and rider apps' keys.
const KEY = "gasmlangoni_admin_session";

// Phone: keep the session in encrypted storage, so reopening the app within
// the hour doesn't ask for Google again.
const storage: TokenStorage = {
    async load() {
        const raw = await SecureStore.getItemAsync(KEY);
        if (!raw) return null;
        try {
            const parsed: unknown = JSON.parse(raw);
            // Check the shape: an older or damaged entry is treated as "signed out"
            if (
                typeof parsed === "object" && parsed !== null &&
                typeof (parsed as StoredSession).token === "string" &&
                typeof (parsed as StoredSession).email === "string" &&
                typeof (parsed as StoredSession).expiresAt === "number"
            ) {
                return parsed as StoredSession;
            }
        } catch {
            // not JSON: fall through and clear it
        }
        await SecureStore.deleteItemAsync(KEY);
        return null;
    },
    save(session) {
        return SecureStore.setItemAsync(KEY, JSON.stringify(session));
    },
    clear() {
        return SecureStore.deleteItemAsync(KEY);
    },
};

export const loadSession = storage.load;
export const saveSession = storage.save;
export const clearSession = storage.clear;
