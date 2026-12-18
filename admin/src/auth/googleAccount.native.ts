import { GoogleSignin, isErrorWithCode, statusCodes } from "@react-native-google-signin/google-signin";
import { GOOGLE_WEB_CLIENT_ID } from "../config/env";

// Tell the library which app this is, once, as the vendor app does.
// Without webClientId, Android returns a null idToken.
GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });

export type GoogleIdTokenResult =
    | { type: "token"; idToken: string }
    | { type: "cancelled" }               // the admin closed the account picker: no message
    | { type: "error"; message: string };

// Opens Google's account picker and returns the ID token our backend verifies
export async function getGoogleIdToken(): Promise<GoogleIdTokenResult> {
    try {
        await GoogleSignin.hasPlayServices();               // Android: Google Play services must be available
        const result = await GoogleSignin.signIn();
        if (result.type !== "success") return { type: "cancelled" };
        const idToken = result.data.idToken;
        // Usually means the web client id is wrong, or the Android OAuth client
        // (package + SHA-1) isn't registered in Google Cloud for this build
        if (!idToken) return { type: "error", message: "Google didn't return a sign-in token. The app's Google setup needs checking." };
        return { type: "token", idToken };
    } catch (err) {
        if (isErrorWithCode(err)) {
            if (err.code === statusCodes.IN_PROGRESS) return { type: "cancelled" };   // a second tap while the picker opens
            if (err.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
                return { type: "error", message: "Google Play services is missing or out of date on this phone." };
            }
        }
        return { type: "error", message: "Google sign-in didn't work. Check your connection and try again." };
    }
}

// Forget the chosen account, so the picker shows again next time
export async function signOutOfGoogle(): Promise<void> {
    try {
        await GoogleSignin.signOut();
    } catch {
        // not signed in with Google on this phone: nothing to undo
    }
}
