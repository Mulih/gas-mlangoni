import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { apiFetch, setAuthToken, setUnauthorizedHandler } from "../api/client";
import type { AdminSignInResponse } from "../api/types";
import { loadSession, saveSession, clearSession } from "./tokenStorage";   // SecureStore on Android, memory on web
import { signOutOfGoogle } from "./googleAccount";                         // per platform too
import type { StoredSession } from "./tokenStorage.types";

// Which screen the app shows
export type AuthState = "loading" | "signedOut" | "signedIn";

interface AuthContextValue {
    state: AuthState;
    email: string | null;
    expiresAt: number | null;                       // when the admin token stops working (ms)
    notice: string | null;                          // why the admin was signed out, shown on Sign in
    signIn: (idToken: string) => Promise<void>;     // Google ID token -> our admin token. Throws ApiError or a network Error.
    signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// Don't restore a session with less than a minute left: the first screen would load and then bounce
const MIN_REMAINING_MS = 60_000;

const SESSION_ENDED = "Your session has ended (admin sign-ins last one hour). Please sign in again.";

export function AuthProvider({ children }: { children: ReactNode }) {
    const [state, setState] = useState<AuthState>("loading");
    const [session, setSession] = useState<StoredSession | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    // Ends the session on this device. The admin token can't be revoked on the
    // server (it simply expires within the hour), so there is no logout call.
    const endSession = useCallback(async (reason: string | null) => {
        setAuthToken(null);          // stop sending it at once, before anything awaits
        setSession(null);
        setNotice(reason);
        setState("signedOut");
        await clearSession();
        await signOutOfGoogle();
    }, []);

    const signOut = useCallback(() => endSession(null), [endSession]);

    const signIn = useCallback(async (idToken: string) => {
        const res = await apiFetch<AdminSignInResponse>("/auth/google", {
            method: "POST",
            body: { idToken, role: "admin" },
        });
        const next: StoredSession = {
            token: res.accessToken,
            email: res.admin.email,
            expiresAt: Date.now() + res.expiresInSec * 1000,
        };
        await saveSession(next);
        setAuthToken(next.token);
        setSession(next);
        setNotice(null);
        setState("signedIn");
    }, []);

    // At launch: restore a saved session that still has time left (Android only;
    // on the web memory starts empty, so this always shows Sign in)
    useEffect(() => {
        setUnauthorizedHandler(() => void endSession(SESSION_ENDED));   // any 401 on a signed-in call
        let cancelled = false;
        (async () => {
            let saved: StoredSession | null = null;
            try {
                saved = await loadSession();
            } catch {
                saved = null;   // storage unreadable: treat as signed out
            }
            if (cancelled) return;
            if (saved && saved.expiresAt - Date.now() > MIN_REMAINING_MS) {
                setAuthToken(saved.token);
                setSession(saved);
                setState("signedIn");
            } else {
                if (saved) await clearSession();
                setState("signedOut");
            }
        })();
        return () => {
            cancelled = true;
            setUnauthorizedHandler(null);
        };
    }, [endSession]);

    // Sign out when the hour is up, rather than waiting for the next request's 401,
    // so an admin never acts on a screen that can no longer save anything
    useEffect(() => {
        if (!session) return;
        const timer = setTimeout(() => void endSession(SESSION_ENDED), Math.max(0, session.expiresAt - Date.now()));
        return () => clearTimeout(timer);
    }, [session, endSession]);

    const value = useMemo<AuthContextValue>(
        () => ({
            state,
            email: session?.email ?? null,
            expiresAt: session?.expiresAt ?? null,
            notice,
            signIn,
            signOut,
        }),
        [state, session, notice, signIn, signOut],
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Screens call useAuth(); it throws clearly if AuthProvider is missing
export function useAuth(): AuthContextValue {
    const context = useContext(AuthContext);
    if (!context) throw new Error("useAuth must be used within an AuthProvider");
    return context;
}
