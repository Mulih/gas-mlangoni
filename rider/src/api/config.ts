// The API address comes from .env.local (EXPO_PUBLIC_API_URL),
// so switching ngrok, LAN or production needs no code change.
// Expo inlines EXPO_PUBLIC_ vars at bundle time; it only spots
// the literal process.env.EXPO_PUBLIC_... form, so don't destructure.
const url = process.env.EXPO_PUBLIC_API_URL;

// Fail loudly at startup instead of sending requests to "undefined/..."
if (!url) {
    throw new Error(
        "EXPO_PUBLIC_API_URL is not set. Add it to .env.local and restart Expo."
    );
}

// Drop a trailing slash so `${API_BASE_URL}/orders` never becomes "//orders"
export const API_BASE_URL = url.replace(/\/$/, "");