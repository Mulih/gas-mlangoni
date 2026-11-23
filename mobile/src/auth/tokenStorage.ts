import * as SecureStore from "expo-secure-store";   // encrypted storage: Android Keystore / iOS Keychain

const KEY = "gasmlangoni_customer_refresh";         // the name the refresh token is saved under

// Returns the saved refresh token, or null if nobody is signed in
export function getStoredRefreshToken(): Promise<string | null> {
    return SecureStore.getItemAsync(KEY);
}

// Saves the refresh token, encrypted, so the customer stays signed in after closing the app
export function storeRefreshToken(token: string): Promise<void> {
    return SecureStore.setItemAsync(KEY, token);
}

// Deletes the saved token (log out, or the server ended the session)
export function clearStoredRefreshToken(): Promise<void> {
    return SecureStore.deleteItemAsync(KEY);
}
