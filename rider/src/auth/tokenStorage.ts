import * as SecureStore from "expo-secure-store";   // encrypted storage: Android Keystore / iOS Keychain

const KEY = "gasmlangoni_rider_token";              // the name the token is saved under

// Returns the saved rider token, or null if nobody is signed in
export function getStoredToken(): Promise<string | null> {
    return SecureStore.getItemAsync(KEY);
}

// Saves the rider token, encrypted, so the rider stays signed in after closing the app
export function storeToken(token: string): Promise<void> {
    return SecureStore.setItemAsync(KEY, token);
}

// Deletes the saved token (log out, or the server rejected it)
export function clearStoredToken(): Promise<void> {
    return SecureStore.deleteItemAsync(KEY);
}