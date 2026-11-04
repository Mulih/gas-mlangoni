import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { GoogleSignin } from "@react-native-google-signin/google-signin";   // the native Google sign-in sheet
import { GOOGLE_WEB_CLIENT_ID } from "../config/env";
import { apiFetch, ApiError, setAuthToken, setUnauthorizedHandler } from "../api/client";
import { getStoredToken, storeToken, clearStoredToken } from "./tokenStorage";

// The rider as GET /riders/me returns it
export interface Rider {
    id: string;
    name: string;
    phone: string;
    email: string | null;
    approvalStatus: "PENDING" | "APPROVED" | "SUSPENDED";
    status: string;   // OFFLINE / AVAILABLE / ON_DELIVERY
}

// Which screen the app should show
export type AuthState =
    | "loading"        // checking the saved token at launch
    | "signedOut"      // Sign in screen
    | "needsProfile"   // signed in with Google, not signed up yet: Complete your profile
    | "waiting"        // PENDING or SUSPENDED: Waiting for approval
    | "approved"       // the tabs
    | "offline";       // saved token, but the server can't be reached: No connection

interface AuthContextValue {
    state: AuthState;
    rider: Rider | null;
    signIn: () => Promise<void>;                                   // Continue with Google
    completeProfile: (name: string, phone: string) => Promise<void>; // sign-up form
    refresh: () => Promise<void>;                                  // re-check status with the server
    signOut: () => Promise<void>;                                  // Log out
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// Tell the library which app this is. Without webClientId, Android returns a null idToken.
GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });

export function AuthProvider({ children }: { children: ReactNode }) {
    const [state, setState] = useState<AuthState>("loading");   // start by checking the saved token
    const [rider, setRider] = useState<Rider | null>(null);

    // Store the rider and pick the screen from their approval status
    function applyRider(r: Rider) {
        setRider(r);
        setState(r.approvalStatus === "APPROVED" ? "approved" : "waiting");
    }

    async function signOut() {
        try {
            await GoogleSignin.signOut();   // forget the Google account choice, so the picker shows next time
        } catch {
            // not signed in with Google on this phone; nothing to undo
        }
        await clearStoredToken();           // delete the saved token
        setAuthToken(null);                 // stop sending it
        setRider(null);
        setState("signedOut");
    }

    // Ask the server who we are. Used at launch and whenever a screen needs fresh status.
    async function refresh() {
        const token = await getStoredToken();                  // only rider tokens are ever saved
        if (!token) {
            setState("signedOut");                             // nothing saved: show Sign in
            return;
        }
        setAuthToken(token);
        try {
            applyRider(await apiFetch<Rider>("/riders/me"));  // approved -> tabs, otherwise Waiting
        } catch (err) {
            if (err instanceof ApiError) return;               // a 401 already signed us out via the handler
            setState("offline");                               // network failure: keep the token, offer Try again
        }
    }

    // Continue with Google -> our backend -> either a rider token or "please sign up".
    // Throws on failure, so the Sign in screen can show the right message.
    async function signIn() {
        await GoogleSignin.hasPlayServices();                  // Android: Google Play services must be available
        const result = await GoogleSignin.signIn();            // opens Google's account picker
        if (result.type !== "success") return;                 // rider cancelled: stay on Sign in, no message
        const idToken = result.data.idToken;                   // the proof we send to our backend
        if (!idToken) throw new Error("NO_ID_TOKEN");          // usually means webClientId is wrong

        const res = await apiFetch<{ token: string; rider: Rider | null }>("/auth/google", {
            method: "POST",
            body: { idToken, role: "rider" },
        });
        setAuthToken(res.token);                               // use the new token from now on
        if (res.rider) {
            await storeToken(res.token);                       // a rider token: save it, so they stay signed in
            applyRider(res.rider);
        } else {
            setState("needsProfile");                          // a google token: kept in memory only, until sign-up
        }
    }

    // Sign-up. Throws ApiError 409 (phone taken) or 400 (bad phone), so the form can show the message.
    async function completeProfile(name: string, phone: string) {
        const res = await apiFetch<{ token: string; rider: Rider }>("/riders/me", {
            method: "POST",
            body: { name, phone },
        });
        setAuthToken(res.token);       // swap the google token for the rider token
        await storeToken(res.token);   // and save it
        applyRider(res.rider);         // a new rider is PENDING, so this shows Waiting
    }

    useEffect(() => {
        setUnauthorizedHandler(() => void signOut());   // any 401 from the server signs the rider out
        refresh();                                      // at launch: check the saved token
    }, []);                                             // [] = once, when the app starts

    return (
        <AuthContext.Provider value={{ state, rider, signIn, completeProfile, refresh, signOut }}>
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