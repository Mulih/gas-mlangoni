import uuid from "react-native-uuid";
import { API_BASE_URL } from "./config";

export class ApiError extends Error {
    // message is the server's error code or text; body is the whole JSON answer,
    // for errors that carry extra fields (attemptsLeft, retryAfterSec).
    constructor(public status: number, message: string, public requestId?: string, public body: Record<string, unknown> = {}) {
        super(message);
        this.name = "ApiError";
    }
}

// The short-lived access token. Kept in memory only: it expires in 15 minutes,
// and the refresh token (in encrypted storage) gets a new one whenever needed.
let authToken: string | null = null;
// called on login, on app restart (restore) and on logout (null)
export function setAuthToken(token: string | null) { authToken = token; }
// The token itself, for the live connection (liveSocket.ts), which can't go through request()
export function getAuthToken(): string | null { return authToken; }

// How to get a new access token when the server says ours has expired.
// CustomerContext registers this once; it returns the new token, or null if the session is over.
let refreshHandler: (() => Promise<string | null>) | null = null;
export function setRefreshHandler(handler: () => Promise<string | null>) { refreshHandler = handler; }

// "Single flight": if several requests get a 401 at the same moment, they all wait for ONE refresh.
// Refresh tokens are single-use, so two refreshes racing would look like token theft to the server.
let refreshing: Promise<string | null> | null = null;
export function refreshOnce(): Promise<string | null> {
    if (!refreshHandler) return Promise.resolve(null);
    refreshing ??= refreshHandler().finally(() => { refreshing = null; });
    return refreshing;
}

async function request<T>(path: string, options?: RequestInit, isRetry = false): Promise<T> {
    const requestId = uuid.v4() as string; // one id per call, sent to the server
    const response = await fetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            "x-request-id": requestId,
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
             ...options?.headers },
    });

    // An expired access token: get a new one and send the same request once more.
    // Not for /auth/* routes: a 401 there is the answer (bad code, dead refresh token), not an expiry.
    if (response.status === 401 && !isRetry && !path.startsWith("/auth/")) {
        const fresh = await refreshOnce().catch(() => null);   // a network failure here just means no retry
        if (fresh) return request<T>(path, options, true);
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        // Our Backend's error middleware always returns { error: "..." } -
        // surfacing that exact message is more useful than a generic one.
        console.error(`[api] ${options?.method ?? "GET"} ${path} -> ${response.status} [${requestId}]`, data.error);
        throw new ApiError(response.status, data.error ?? "Request failed", requestId, data);
    }

    return data as T;
}

export const api = {
    // headers: extra ones for this call, e.g. a sign-up token instead of the signed-in token
    post: <T>(path: string, body: unknown, headers?: Record<string, string>) =>
        request<T>(path, { method: "POST", body: JSON.stringify(body), headers }),
    get: <T>(path: string) => request<T>(path),
    patch: <T>(path: string, body: unknown) => request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
};
