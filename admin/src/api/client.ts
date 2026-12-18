import { API_BASE_URL } from "./config";

// The one error type for "the server answered, but not with success" (4xx/5xx).
// A network failure stays a plain Error (fetch rejects), which is how screens
// tell "server said no" from "no connection".
export class ApiError extends Error {
    readonly status: number;             // the HTTP status, e.g. 401, 403, 409
    readonly code: string | null;        // the backend's stable code from { error }, e.g. "rider_busy"
    readonly requestId: string | null;   // the server's id for this request, to quote when reporting a problem
    readonly body: unknown;              // the whole JSON error body, for the rare screen that needs more
    constructor(status: number, code: string | null, requestId: string | null, body: unknown) {
        super(code ? `HTTP ${status}: ${code}` : `HTTP ${status}`);
        this.name = "ApiError";
        this.status = status;
        this.code = code;
        this.requestId = requestId;
        this.body = body;
    }
}

// The admin token from POST /auth/google. Kept here in memory so every request
// can send it; AuthContext decides whether it is also saved on the device.
let authToken: string | null = null;
// What to do when the server says the token is no longer good (AuthContext signs out)
let onUnauthorized: (() => void) | null = null;

export function setAuthToken(token: string | null) {
    authToken = token;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
    onUnauthorized = handler;
}

// Builds "/orders?status=A%2CB&limit=30", leaving out empty values.
// Hand-rolled instead of URLSearchParams because React Native's version
// doesn't implement every method on every engine.
export function withQuery(path: string, params: Record<string, string | number | undefined | null>): string {
    const parts = Object.entries(params)
        .filter((entry): entry is [string, string | number] => entry[1] !== undefined && entry[1] !== null && entry[1] !== "")
        .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
    return parts.length ? `${path}?${parts.join("&")}` : path;
}

// Pulls a string field out of an unknown JSON body, or null
function stringField(body: unknown, key: string): string | null {
    if (typeof body !== "object" || body === null) return null;
    const value = (body as Record<string, unknown>)[key];
    return typeof value === "string" ? value : null;
}

interface RequestOptions {
    method?: "GET" | "POST" | "PATCH";
    body?: unknown;
}

// One helper for every backend call: adds the token, sends JSON, reads JSON,
// turns error answers into ApiError.
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
    // Remember which token this request carried. If the admin signs out and in
    // again while it is in flight, its late 401 must not sign out the new session.
    const sentWith = authToken;

    const res = await fetch(`${API_BASE_URL}${path}`, {
        method: options.method ?? "GET",
        headers: {
            Accept: "application/json",
            ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
            ...(sentWith ? { Authorization: `Bearer ${sentWith}` } : {}),
        },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });

    if (res.status === 204) return undefined as T;   // success with nothing to read

    // Read as text first, so an empty or HTML body (a proxy error page) can't crash us
    const text = await res.text();
    let body: unknown = null;
    try {
        body = text ? JSON.parse(text) : null;
    } catch {
        body = text;   // not JSON: keep the raw text for debugging
    }

    if (!res.ok) {
        // The admin token lasts one hour and can't be refreshed: a 401 means it
        // expired or the email was taken off the allow-list, so the session is over.
        // A 401 from /auth/* is the answer to a sign-in attempt itself, not an expiry.
        if (res.status === 401 && sentWith !== null && sentWith === authToken && !path.startsWith("/auth/")) {
            onUnauthorized?.();
        }
        // Error bodies are { error, requestId } (requestId only on server faults);
        // the x-request-id header carries it on every answer, so fall back to that.
        // The backend's CORS settings expose that header to the browser.
        const requestId = stringField(body, "requestId") ?? res.headers.get("x-request-id");
        throw new ApiError(res.status, stringField(body, "error"), requestId, body);
    }
    return body as T;
}
