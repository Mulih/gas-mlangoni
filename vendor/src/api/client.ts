import { API_BASE_URL } from "./config";   // your existing backend address

// An error for when the server answered, but not with success (4xx/5xx).
// A network failure is a plain Error instead, which is how screens tell "server said no" from "no connection".
export class ApiError extends Error {
    status: number;   // the HTTP status, e.g. 401, 403, 409
    body: unknown;    // the server's JSON error body, e.g. { error: "phone_taken" }
    constructor(status: number, body: unknown) {
        super(`HTTP ${status}`);   // the message shown if this error is ever logged
        this.status = status;
        this.body = body;
    }
}

// The short-lived access token (or the sign-up token before sign-up). Kept in memory only:
// it expires in 15 minutes, and the refresh token in encrypted storage gets a new one when needed.
let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;                 // what to do when the session is over (AuthContext signs out)
let refreshHandler: (() => Promise<string | null>) | null = null;   // how to get a new access token

// Remember the token for future requests (null = signed out)
export function setAuthToken(token: string | null) {
    authToken = token;
}

// The token itself, for the live connection (liveSocket.ts), which can't go through apiFetch
export function getAuthToken(): string | null {
    return authToken;
}

// True once a token is in memory; false right after launch, before the first refresh
export function hasAuthToken(): boolean {
    return authToken !== null;
}

// AuthContext registers its sign-out function here, once
export function setUnauthorizedHandler(handler: () => void) {
    onUnauthorized = handler;
}

// AuthContext registers this once; it returns the new access token, or null if the session is over
export function setRefreshHandler(handler: () => Promise<string | null>) {
    refreshHandler = handler;
}

// "Single flight": if several requests get a 401 at the same moment, they all wait for ONE refresh.
// Refresh tokens are single-use, so two refreshes racing would look like token theft to the server.
let refreshing: Promise<string | null> | null = null;
export function refreshOnce(): Promise<string | null> {
    if (!refreshHandler) return Promise.resolve(null);
    refreshing ??= refreshHandler().finally(() => { refreshing = null; });
    return refreshing;
}

// One helper for every backend call: adds the token, sends JSON, reads JSON, turns errors into ApiError.
// isRetry is only set by apiFetch itself, when it repeats a request after a refresh.
export async function apiFetch<T>(
    path: string,
    init: { method?: string; body?: unknown } = {},
    isRetry = false,
): Promise<T> {
    const res = await fetch(`${API_BASE_URL}${path}`, {
        method: init.method ?? "GET",                                       // GET unless told otherwise
        headers: {
            "Content-Type": "application/json",                             // we always send JSON
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}), // the header only when signed in
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body), // no body for GET
    });

    // A 401 on /auth/* is the answer itself (dead refresh token), not an expired access token
    const expired = res.status === 401 && !path.startsWith("/auth/");
    if (expired && !isRetry) {
        // Get a new access token and send the same request once more.
        // A network failure during the refresh rejects here, so the caller sees "no connection", not a sign-out.
        if (await refreshOnce()) return apiFetch<T>(path, init, true);
    }

    if (res.status === 204) return undefined as T;   // success with nothing to read (push-token route)

    const text = await res.text();                   // read as text first, so an empty or HTML body can't crash us
    let body: unknown = null;
    try {
        body = text ? JSON.parse(text) : null;       // "null" is a valid answer (no current order)
    } catch {
        body = text;                                 // not JSON: keep the raw text for debugging
    }

    if (!res.ok) {
        if (expired) onUnauthorized?.();             // couldn't refresh, or the new token was refused too: sign out
        throw new ApiError(res.status, body);        // let the screen decide what to show
    }
    return body as T;
}
