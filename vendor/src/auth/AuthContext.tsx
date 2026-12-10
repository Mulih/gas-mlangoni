import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { GoogleSignin } from "@react-native-google-signin/google-signin";   // the native Google sign-in sheet
import { GOOGLE_WEB_CLIENT_ID } from "../config/env";
import {
    apiFetch,
    ApiError,
    setAuthToken,
    hasAuthToken,
    setUnauthorizedHandler,
    setRefreshHandler,
    refreshOnce,
} from "../api/client";
import { getStoredRefreshToken, storeRefreshToken, clearStoredRefreshToken } from "./tokenStorage";
import { startLive, stopLive } from "../live/liveSocket";

// The shop as GET /vendors/me returns it
export interface Vendor {
    id: string;
    businessName: string;
    email: string | null;
    payoutPhone: string | null;
    epraPermitNumber: string | null;
    permitStatus: "PENDING" | "VERIFIED" | "REJECTED" | "EXPIRED";
    isOpen: boolean;          // the "open for orders" switch
    lat: number | null;       // where the shop is; null until it's pinned
    lng: number | null;
}

// Which screen the app should show
export type AuthState =
    | "loading"        // checking the saved session at launch
    | "signedOut"      // Sign in screen
    | "needsProfile"   // signed in with Google, not signed up yet: Register your shop
    | "waiting"        // permit not VERIFIED: Waiting for approval
    | "approved"       // the tabs
    | "offline";       // saved session, but the server can't be reached: No connection

// The pair the server hands out at sign-in, sign-up and every refresh
interface SessionTokens {
    accessToken: string;    // sent with every request; lasts 15 minutes; memory only
    refreshToken: string;   // swapped for a new pair when the access token expires; saved encrypted
}

// POST /auth/google answers one of two ways
type GoogleSignInResponse =
    | (SessionTokens & { vendor: Vendor })            // already a vendor: a full session
    | { vendor: null; signupToken: string };          // not yet: a 15-minute token that only opens sign-up

// What sign-up sends, besides the SMS code
export interface ShopDetails {
    businessName: string;
    epraPermitNumber: string;
    payoutPhone: string;      // +254XXXXXXXXX
    lat: number;              // taken from the phone while standing in the shop
    lng: number;
}

// What PATCH /vendors/me accepts: send only what changes
type ShopUpdate = { isOpen?: boolean; lat?: number; lng?: number };

interface AuthContextValue {
    state: AuthState;
    vendor: Vendor | null;
    googleName: string | null;                                          // the Google account's name, to prefill sign-up
    signIn: () => Promise<void>;                                        // Continue with Google
    requestPhoneCode: (phone: string) => Promise<number>;               // texts a code; resolves to seconds until resend
    completeProfile: (details: ShopDetails, code: string) => Promise<void>; // sign-up with the SMS code
    updateShop: (changes: ShopUpdate) => Promise<void>;                 // open/close, move the pin
    refresh: () => Promise<void>;                                       // re-check status with the server
    signOut: () => Promise<void>;                                       // Log out
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// Tell the library which app this is. Without webClientId, Android returns a null idToken.
GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });

// Keep a new pair: access token in memory, refresh token in encrypted storage
async function startSession(tokens: SessionTokens) {
    await storeRefreshToken(tokens.refreshToken);   // save first: the old refresh token is already dead on the server
    setAuthToken(tokens.accessToken);
}

// Swaps the saved refresh token for a new pair. Returns the new access token,
// or null when there is no session (never signed in, or the server ended it).
// A network failure throws instead, so the caller can show "No connection" and keep the session.
async function renewSession(): Promise<string | null> {
    const refreshToken = await getStoredRefreshToken();
    if (!refreshToken) return null;
    try {
        const tokens = await apiFetch<SessionTokens>("/auth/refresh", { method: "POST", body: { refreshToken } });
        await startSession(tokens);
        return tokens.accessToken;
    } catch (err) {
        if (!(err instanceof ApiError)) throw err;   // no answer at all: the session may still be fine
        await clearStoredRefreshToken();             // the server refused it: expired, revoked, or used twice
        setAuthToken(null);
        return null;
    }
}

export function AuthProvider({ children }: { children: ReactNode }) {
    const [state, setState] = useState<AuthState>("loading");   // start by checking the saved session
    const [vendor, setVendor] = useState<Vendor | null>(null);
    const [googleName, setGoogleName] = useState<string | null>(null);

    // Store the shop and pick the screen: only a verified permit gets orders
    function applyVendor(v: Vendor) {
        setVendor(v);
        setState(v.permitStatus === "VERIFIED" ? "approved" : "waiting");
    }

    async function signOut() {
        // Tell the server to end this device's session. Best effort: logging out must work offline too.
        const refreshToken = await getStoredRefreshToken();
        if (refreshToken) {
            void apiFetch("/auth/logout", { method: "POST", body: { refreshToken } }).catch(() => {});
        }
        try {
            await GoogleSignin.signOut();   // forget the Google account choice, so the picker shows next time
        } catch {
            // not signed in with Google on this phone; nothing to undo
        }
        await clearStoredRefreshToken();    // delete the saved token
        setAuthToken(null);                 // stop sending the access token
        setVendor(null);
        setGoogleName(null);
        setState("signedOut");
    }

    // Ask the server who we are. Used at launch and whenever a screen needs fresh status.
    async function refresh() {
        try {
            // Right after launch there's no access token in memory yet: get one first.
            // refreshOnce (not renewSession directly) so this can't race a refresh started by a 401.
            if (!hasAuthToken() && !(await refreshOnce())) {
                setState("signedOut");                           // nothing saved, or the session is over: show Sign in
                return;
            }
            applyVendor(await apiFetch<Vendor>("/vendors/me"));  // verified -> tabs, otherwise Waiting
        } catch (err) {
            if (err instanceof ApiError && err.status === 401) return;   // already signed out via the handler
            setState("offline");                                 // no answer or a server error: keep the session, offer Try again
        }
    }

    // Continue with Google -> our backend -> either a session or "please sign up".
    // Throws on failure, so the Sign in screen can show the right message.
    async function signIn() {
        await GoogleSignin.hasPlayServices();                  // Android: Google Play services must be available
        const result = await GoogleSignin.signIn();            // opens Google's account picker
        if (result.type !== "success") return;                 // cancelled: stay on Sign in, no message
        const idToken = result.data.idToken;                   // the proof we send to our backend
        if (!idToken) throw new Error("NO_ID_TOKEN");          // usually means webClientId is wrong

        const res = await apiFetch<GoogleSignInResponse>("/auth/google", {
            method: "POST",
            body: { idToken, role: "vendor" },
        });
        if (res.vendor) {
            await startSession(res);                           // a vendor: keep them signed in
            applyVendor(res.vendor);
        } else {
            setAuthToken(res.signupToken);                     // memory only: it's useless after 15 minutes anyway
            setGoogleName(result.data.user.name);              // a starting point for the shop name
            setState("needsProfile");
        }
    }

    // Texts a code to the payout number. Resolves to how many seconds until another can be sent.
    // Throws ApiError with a code (invalid_phone, rate_limited, sms_failed) for the form to show.
    async function requestPhoneCode(phone: string) {
        const res = await apiFetch<{ retryAfterSec: number }>("/auth/otp/request", {
            method: "POST",
            body: { phone, purpose: "VENDOR_PHONE" },
        });
        return res.retryAfterSec;
    }

    // Sign-up. Throws ApiError with a code (invalid_code, already_signed_up, ...) for the screen to show.
    async function completeProfile(details: ShopDetails, code: string) {
        const res = await apiFetch<SessionTokens & { vendor: Vendor }>("/vendors/me", {
            method: "POST",
            body: { ...details, code },
        });
        await startSession(res);       // the sign-up token is replaced by a real session
        applyVendor(res.vendor);       // a new shop is PENDING, so this shows Waiting
    }

    // Saves a change to the shop and shows what the server stored.
    // Throws ApiError (409 not_verified / no_location) for the screen to explain.
    async function updateShop(changes: ShopUpdate) {
        applyVendor(await apiFetch<Vendor>("/vendors/me", { method: "PATCH", body: changes }));
    }

    useEffect(() => {
        setRefreshHandler(renewSession);                // how the API client gets a new access token after a 401
        setUnauthorizedHandler(() => void signOut());   // a 401 that a refresh couldn't fix signs the vendor out
        refresh();                                      // at launch: restore the saved session
    }, []);                                             // [] = once, when the app starts

    // Live updates only for verified shops (the server refuses the rest);
    // signing out or losing the permit closes the channel
    useEffect(() => {
        if (state === "approved") startLive();
        else stopLive();
    }, [state]);

    return (
        <AuthContext.Provider
            value={{ state, vendor, googleName, signIn, requestPhoneCode, completeProfile, updateShop, refresh, signOut }}
        >
            {children}
        </AuthContext.Provider>
    );
}

// Screens call useAuth(); it throws clearly if AuthProvider is missing
export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error("useAuth must be used within an AuthProvider");
    return context;
}
