// The API address comes from .env.local (EXPO_PUBLIC_API_URL) locally and from
// eas.json / the web host's settings in builds, so switching between local,
// staging and production needs no code change.
// Expo inlines EXPO_PUBLIC_ vars at bundle time; it only spots the literal
// process.env.EXPO_PUBLIC_... form, so don't destructure.
const url = process.env.EXPO_PUBLIC_API_URL;

// Fail loudly at startup instead of sending requests to "undefined/..."
if (!url) {
    throw new Error("EXPO_PUBLIC_API_URL is not set. Add it to .env.local and restart Expo.");
}

// The env var is just the server's address; the API version lives here,
// so moving to /api/v2 later is a code change, reviewed in a PR.
// The trailing slash is dropped so it never becomes "//api/v1".
export const API_BASE_URL = `${url.replace(/\/$/, "")}/api/v1`;
