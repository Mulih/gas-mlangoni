import * as SecureStore from "expo-secure-store";   // encrypted storage: Android Keystore / iOS Keychain

const KEY = "gasmlangoni_rider_refresh";            // the name the refresh token is saved under
const OLD_KEY = "gasmlangoni_rider_token";          // where the old 30-day token lived, before sessions

// Returns the saved refresh token, or null if nobody is signed in
export function getStoredRefreshToken(): Promise<string | null> {
    return SecureStore.getItemAsync(KEY);
}

// Saves the refresh token, encrypted, so the rider stays signed in after closing the app
export function storeRefreshToken(token: string): Promise<void> {
    return SecureStore.setItemAsync(KEY, token);
}

// Deletes the saved token (log out, or the server ended the session).
// Also removes a leftover old-style token, which the server no longer accepts.
export async function clearStoredRefreshToken(): Promise<void> {
    await SecureStore.deleteItemAsync(KEY);
    await SecureStore.deleteItemAsync(OLD_KEY);
}
