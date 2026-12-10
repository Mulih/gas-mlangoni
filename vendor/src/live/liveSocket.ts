import { useEffect, useRef } from "react";
import { API_BASE_URL } from "../api/config";
import { getAuthToken, refreshOnce } from "../api/client";

// One live connection to the server for the whole app. The server sends
// a short message whenever something of ours changes; screens subscribe
// and fetch the new state through the normal REST routes. No polling.

// What the server sends, plus two events of our own: "connected" (fetch
// once now, to catch up on anything missed while disconnected) and
// "disconnected" (show that we can't reach the server)
export type LiveEvent =
    | { type: "order_updated"; orderId: string }
    | { type: "offer_changed" }
    | { type: "connected" }
    | { type: "disconnected" };

type Listener = (event: LiveEvent) => void;

// http://host/api/v1 -> ws://host/api/v1/live (https -> wss)
const LIVE_URL = `${API_BASE_URL.replace(/^http/, "ws")}/live`;

// React Native's WebSocket takes a third argument with headers. Expo's
// TypeScript setup includes the browser's types, whose WebSocket has no
// such argument, so we describe the native one here.
type WebSocketWithHeaders = new (
    url: string,
    protocols: string | string[] | null,
    options: { headers: Record<string, string> },
) => WebSocket;
const NativeWebSocket = WebSocket as unknown as WebSocketWithHeaders;

// Close codes from the server (see backend realtime.ts)
const CLOSE_UNAUTHORIZED = 4001;

// Wait before reconnecting: 1 s, doubling to at most 30 s, so a server
// that's down isn't hammered by every phone at once
const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 30 * 1000;

const listeners = new Set<Listener>();
let socket: WebSocket | null = null;
let wanted = false;                 // true while signed in and verified
let retryMs = FIRST_RETRY_MS;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function emit(event: LiveEvent) {
    for (const listener of listeners) listener(event);
}

// Starts the connection (and keeps it up) once the shop is verified
export function startLive() {
    if (wanted) return;
    wanted = true;
    void connect();
}

// Closes it for good: signed out, or no longer verified
export function stopLive() {
    wanted = false;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    retryMs = FIRST_RETRY_MS;
    const old = socket;
    socket = null;
    old?.close();
}

function scheduleRetry() {
    if (!wanted || retryTimer) return;
    retryTimer = setTimeout(() => {
        retryTimer = null;
        void connect();
    }, retryMs);
    retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
}

async function connect() {
    if (!wanted || socket) return;

    // Right after launch there may be no token in memory yet
    let token = getAuthToken();
    if (!token) token = await refreshOnce().catch(() => null);
    if (!wanted || socket) return;          // signed out or connected while we waited
    if (!token) {
        scheduleRetry();                    // no connection to refresh with: try later
        return;
    }

    // React Native's WebSocket can send headers, so the token travels
    // the same way as on every REST request (never in the URL, which
    // ends up in server logs)
    const ws = new NativeWebSocket(LIVE_URL, null, { headers: { Authorization: `Bearer ${token}` } });
    socket = ws;
    let opened = false;

    ws.onopen = () => {
        opened = true;
        retryMs = FIRST_RETRY_MS;
        emit({ type: "connected" });
    };
    ws.onmessage = (e) => {
        try {
            emit(JSON.parse(String(e.data)) as LiveEvent);
        } catch {
            // not one of ours: ignore it
        }
    };
    ws.onclose = (e) => {
        if (socket !== ws) return;          // stopLive already replaced it
        socket = null;
        if (opened) emit({ type: "disconnected" });
        if (!wanted) return;
        if (e.code === CLOSE_UNAUTHORIZED) {
            // The access token ran out: get a new one, then reconnect.
            // A dead session signs the vendor out (AuthContext), which
            // calls stopLive.
            void refreshOnce().catch(() => null).finally(scheduleRetry);
            return;
        }
        scheduleRetry();
    };
}

// Subscribes a screen or hook to live events while it's mounted. The
// latest handler is always used, so it can read fresh state without
// re-subscribing on every render.
export function useLiveEvents(handler: Listener) {
    const latest = useRef(handler);
    useEffect(() => {
        latest.current = handler;
    });
    useEffect(() => {
        const listener: Listener = (event) => latest.current(event);
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    }, []);
}
