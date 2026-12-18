// Google's OAuth "Web application" client id. Not a secret: it ends up in every
// browser and APK. It must be the SAME client id the backend checks ID tokens
// against (GOOGLE_WEB_CLIENT_ID on the server), because Google stamps it into
// each token as the audience, and the server refuses tokens meant for another app.
// - Web: Google Identity Services is initialised with it directly.
// - Android: the native library asks Google for an ID token for this audience;
//   without it Android returns a null idToken.
// Read from the environment (unlike the vendor app, which hardcodes it) so a
// staging and a production Google project can use different clients.
const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

if (!webClientId) {
    throw new Error("EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is not set. Add it to .env.local and restart Expo.");
}

export const GOOGLE_WEB_CLIENT_ID = webClientId;
