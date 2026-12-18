// Web only (imported by .web files): loads Google Identity Services and sets it up once.
import { GOOGLE_WEB_CLIENT_ID } from "../config/env";

const SCRIPT_URL = "https://accounts.google.com/gsi/client";

// One load for the whole page, however many times the sign-in screen mounts
let loading: Promise<GoogleAccountsId> | null = null;

// Adds Google's script tag and resolves once window.google.accounts.id exists.
// A failed load (offline, blocked by an extension) is forgotten, so "Try again" reloads it.
function loadScript(): Promise<GoogleAccountsId> {
    const ready = window.google?.accounts?.id;
    if (ready) return Promise.resolve(ready);

    loading ??= new Promise<GoogleAccountsId>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = SCRIPT_URL;
        script.async = true;
        script.onload = () => {
            const id = window.google?.accounts?.id;
            if (id) resolve(id);
            else reject(new Error("GIS_MISSING"));
        };
        script.onerror = () => {
            script.remove();
            loading = null;
            reject(new Error("GIS_LOAD_FAILED"));
        };
        document.head.appendChild(script);
    });
    return loading;
}

// Google asks for initialize() to be called once per page. The callback it gets
// is fixed at that moment, so it forwards to whichever sign-in button is on
// screen now (set each time one mounts).
let initialised = false;
let currentHandler: ((response: GoogleCredentialResponse) => void) | null = null;

export async function prepareGoogleIdentity(
    onCredential: (response: GoogleCredentialResponse) => void,
): Promise<GoogleAccountsId> {
    const id = await loadScript();
    currentHandler = onCredential;
    if (!initialised) {
        id.initialize({
            client_id: GOOGLE_WEB_CLIENT_ID,
            callback: (response) => currentHandler?.(response),
            auto_select: false,   // never sign an admin in without a click
            ux_mode: "popup",     // stay on the page; a redirect would wipe the in-memory session anyway
            context: "signin",
        });
        initialised = true;
    }
    return id;
}

// After sign-out: stop Google from offering the same account automatically
export function disableGoogleAutoSelect(): void {
    window.google?.accounts?.id?.disableAutoSelect();
}
