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

// The rider as GET /riders/me returns it
export interface Rider {
    id: string;
    name: string;
    phone: string;
    email: string | null;
    approvalStatus: "PENDING" | "APPROVED" | "SUSPENDED";
    status: string;   // OFFLINE / AVAILABLE / OFFERED / ON_DELIVERY
}

// Which screen the app should show
export type AuthState =
    | "loading"        // checking the saved session at launch
    | "signedOut"      // Sign in screen
    | "needsProfile"   // signed in with Google, not signed up yet: Complete your profile
    | "waiting"        // PENDING or SUSPENDED: Waiting for approval
    | "approved"       // the tabs
    | "offline";       // saved session, but the server can't be reached: No connection

// The pair the server hands out at sign-in, sign-up and every refresh
interface SessionTokens {
    accessToken: string;    // sent with every request; lasts 15 minutes; memory only
    refreshToken: string;   // swapped for a new pair when the access token expires; saved encrypted
}

// POST /auth/google answers one of two ways
type GoogleSignInResponse =
    | (SessionTokens & { rider: Rider })              // already a rider: a full session
    | { rider: null; signupToken: string };           // not yet: a 15-minute token that only opens sign-up

interface AuthContextValue {
    state: AuthState;
    rider: Rider | null;
    googleName: string | null;                                     // the Google account's name, to prefill sign-up
    signIn: () => Promise<void>;                                   // Continue with Google
    requestPhoneCode: (phone: string) => Promise<number>;          // texts a code; resolves to seconds until resend
    completeProfile: (name: string, phone: string, code: string) => Promise<void>; // sign-up with the SMS code
    refresh: () => Promise<void>;                                  // re-check status with the server
    signOut: () => Promise<void>;                                  // Log out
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
    const [rider, setRider] = useState<Rider | null>(null);
    const [googleName, setGoogleName] = useState<string | null>(null);

    // Store the rider and pick the screen from their approval status
    function applyRider(r: Rider) {
        setRider(r);
        setState(r.approvalStatus === "APPROVED" ? "approved" : "waiting");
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
        setRider(null);
        setGoogleName(null);
        setState("signedOut");
    }

    // Ask the server who we are. Used at launch and whenever a screen needs fresh status.
    async function refresh() {
        try {
            // Right after launch there's no access token in memory yet: get one first.
            // refreshOnce (not renewSession directly) so this can't race a refresh started by a 401.
            if (!hasAuthToken() && !(await refreshOnce())) {
                setState("signedOut");                         // nothing saved, or the session is over: show Sign in
                return;
            }
            applyRider(await apiFetch<Rider>("/riders/me"));   // approved -> tabs, otherwise Waiting
        } catch (err) {
            if (err instanceof ApiError && err.status === 401) return;   // already signed out via the handler
            setState("offline");                               // no answer or a server error: keep the session, offer Try again
        }
    }

    // Continue with Google -> our backend -> either a session or "please sign up".
    // Throws on failure, so the Sign in screen can show the right message.
    async function signIn() {
        await GoogleSignin.hasPlayServices();                  // Android: Google Play services must be available
        const result = await GoogleSignin.signIn();            // opens Google's account picker
        if (result.type !== "success") return;                 // rider cancelled: stay on Sign in, no message
        const idToken = result.data.idToken;                   // the proof we send to our backend
        if (!idToken) throw new Error("NO_ID_TOKEN");          // usually means webClientId is wrong

        const res = await apiFetch<GoogleSignInResponse>("/auth/google", {
            method: "POST",
            body: { idToken, role: "rider" },
        });
        if (res.rider) {
            await startSession(res);                           // a rider: keep them signed in
            applyRider(res.rider);
        } else {
            setAuthToken(res.signupToken);                     // memory only: it's useless after 15 minutes anyway
            setGoogleName(result.data.user.name);              // saves typing on the next screen
            setState("needsProfile");
        }
    }

    // Texts a code to the M-Pesa number. Resolves to how many seconds until another can be sent.
    // Throws ApiError with a code (invalid_phone, rate_limited, sms_failed) for the form to show.
    async function requestPhoneCode(phone: string) {
        const res = await apiFetch<{ retryAfterSec: number }>("/auth/otp/request", {
            method: "POST",
            body: { phone, purpose: "RIDER_PHONE" },
        });
        return res.retryAfterSec;
    }

    // Sign-up. Throws ApiError with a code (invalid_code, phone_taken, ...) for the screen to show.
    async function completeProfile(name: string, phone: string, code: string) {
        const res = await apiFetch<SessionTokens & { rider: Rider }>("/riders/me", {
            method: "POST",
            body: { name, phone, code },
        });
        await startSession(res);       // the sign-up token is replaced by a real session
        applyRider(res.rider);         // a new rider is PENDING, so this shows Waiting
    }

    useEffect(() => {
        setRefreshHandler(renewSession);                // how the API client gets a new access token after a 401
        setUnauthorizedHandler(() => void signOut());   // a 401 that a refresh couldn't fix signs the rider out
        refresh();                                      // at launch: restore the saved session
    }, []);                                             // [] = once, when the app starts

    // Live updates only for approved riders; signing out, a suspension
    // or losing the connection at launch closes the channel
    useEffect(() => {
        if (state === "approved") startLive();
        else stopLive();
    }, [state]);

    return (
        <AuthContext.Provider
            value={{ state, rider, googleName, signIn, requestPhoneCode, completeProfile, refresh, signOut }}
        >
            {children}
        </AuthContext.Provider>
    );
}

// Screens call useAuth(); it throws clearly if AuthProvider is missing, like useCustomer in the mobile app
export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error("useAuth must be used within an AuthProvider");
    return context;
}
