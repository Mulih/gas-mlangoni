import type { StoredSession, TokenStorage } from "./tokenStorage.types";

// Browser: memory only, never localStorage or a cookie. Any script that runs
// on the page could read localStorage, and this token can see customer phone
// numbers and move money. The cost is signing in again after a reload, which
// Google makes one click.
let current: StoredSession | null = null;

const storage: TokenStorage = {
    async load() {
        return current;
    },
    async save(session) {
        current = session;
    },
    async clear() {
        current = null;
    },
};

export const loadSession = storage.load;
export const saveSession = storage.save;
export const clearSession = storage.clear;
