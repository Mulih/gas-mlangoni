import { API_BASE_URL } from "./config";   // your existing backend address

// An error for when the server answered, but not with success (4xx/5xx).
// A network failure is a plain Error instead, which is how screens tell "server said no" from "no connection".
export class ApiError extends Error {
    status: number;   // the HTTP status, e.g. 401, 403, 409
    body: unknown;    // the server's JSON error body, e.g. { error: "phone already registered" }
    constructor(status: number, body: unknown) {
        super(`HTTP ${status}`);   // the message shown if this error is ever logged
        this.status = status;
        this.body = body;
    }
}

let authToken: string | null = null;              // the current token, added to every request
let onUnauthorized: (() => void) | null = null;   // what to do when the server says 401 (AuthContext signs out)

// Remember the token for future requests (null = signed out)
export function setAuthToken(token: string | null) {
    authToken = token;
}

// AuthContext registers its sign-out function here, once
export function setUnauthorizedHandler(handler: () => void) {
    onUnauthorized = handler;
}

// One helper for every backend call: adds the token, sends JSON, reads JSON, turns errors into ApiError.
export async function apiFetch<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const res = await fetch(`${API_BASE_URL}${path}`, {
        method: init.method ?? "GET",                                       // GET unless told otherwise
        headers: {
            "Content-Type": "application/json",                             // we always send JSON
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}), // the header only when signed in
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body), // no body for GET
    });

    if (res.status === 204) return undefined as T;   // success with nothing to read (push-token route)

    const text = await res.text();                   // read as text first, so an empty or HTML body can't crash us
    let body: unknown = null;
    try {
        body = text ? JSON.parse(text) : null;       // "null" is a valid answer (no current order)
    } catch {
        body = text;                                 // not JSON: keep the raw text for debugging
    }

    if (!res.ok) {
        if (res.status === 401) onUnauthorized?.();  // token expired or rejected: sign out
        throw new ApiError(res.status, body);        // let the screen decide what to show
    }
    return body as T;
}