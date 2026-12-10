import type { IncomingMessage, Server } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import jwt from "jsonwebtoken";
import * as Sentry from "@sentry/node";
import { prisma } from "../../lib/prisma";
import { verifyRoleToken } from "../auth/tokens";

// Live updates for the customer, rider and vendor apps. Every live message goes
// through this module, so moving to several servers later means
// changing only this file (Redis pub/sub in sendToUser).
//
// Messages say only WHAT changed, never the data itself. The app then
// fetches through the normal REST routes, which already check who may
// see what, so nothing private travels over this channel.

export const LIVE_PATH = "/api/v1/live";

// How often the server checks that each phone is still there
const HEARTBEAT_MS = 30 * 1000;

// Close codes the apps act on (4000-4999 are free for apps to use)
export const CLOSE_UNAUTHORIZED = 4001;   // missing, bad or expired token: refresh it, then reconnect
export const CLOSE_FORBIDDEN = 4003;      // wrong kind of user, or a rider not approved

export type LiveEvent =
    | { type: "order_updated"; orderId: string }   // the order's status (or rider) changed
    | { type: "payment_failed"; orderId: string }  // M-Pesa said no: cancelled or failed
    | { type: "offer_changed" };                   // an offer for this rider or vendor opened or closed

type LiveRole = "customer" | "rider" | "vendor";
interface LiveUser { role: LiveRole; id: string; exp: number }

// Every open connection, per user. A user signed in on two phones has two.
const connections = new Map<string, Set<WebSocket>>();
const keyOf = (role: LiveRole, id: string) => `${role}:${id}`;

// Sends one event to every open connection of one user. Users who
// aren't connected miss it; their app catches up when it reconnects.
export function sendToUser(role: LiveRole, id: string, event: LiveEvent) {
    const open = connections.get(keyOf(role, id));
    if (!open) return;
    const data = JSON.stringify(event);
    for (const ws of open) {
        if (ws.readyState === WebSocket.OPEN) ws.send(data);
    }
}

// How many open connections a user has (tests, and later a health check)
export function connectionCount(role: LiveRole, id: string): number {
    return connections.get(keyOf(role, id))?.size ?? 0;
}

// Tells the order's customer, vendor and rider that it changed. Call it after
// the change is saved (after the transaction), so the app never fetches
// the old state. Never throws: a failed live message mustn't fail the
// request that changed the order.
export function notifyOrder(orderId: string) {
    publishOrderUpdate(orderId).catch((err) => Sentry.captureException(err));
}

async function publishOrderUpdate(orderId: string) {
    const order = await prisma.order.findUnique({
        where: { id: orderId },
        select: { customerId: true, riderId: true, vendorId: true },
    });
    if (!order) return;
    const event: LiveEvent = { type: "order_updated", orderId };
    sendToUser("customer", order.customerId, event);
    sendToUser("vendor", order.vendorId, event);
    if (order.riderId) sendToUser("rider", order.riderId, event);
}

// Tells the customer their M-Pesa payment didn't go through
export function notifyPaymentFailed(customerId: string, orderId: string) {
    sendToUser("customer", customerId, { type: "payment_failed", orderId });
}

// Tells a rider an offer for them opened or closed
export function notifyOffer(riderId: string) {
    sendToUser("rider", riderId, { type: "offer_changed" });
}

// Tells a vendor an offer for them opened or closed
export function notifyVendorOffer(vendorId: string) {
    sendToUser("vendor", vendorId, { type: "offer_changed" });
}

// Who is connecting, from the same access token the REST routes use.
// Null when the token is missing, forged or expired.
function readToken(req: IncomingMessage): { role?: string; sub?: string; exp: number } | null {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) return null;
    const token = header.slice(7);
    try {
        const payload = verifyRoleToken(token);   // throws on a bad signature or expiry
        // verifyRoleToken doesn't return the expiry; the token is already
        // checked, so reading it without checking again is safe
        const { exp } = jwt.decode(token) as { exp?: number };
        if (!exp) return null;
        return { role: payload.role, sub: payload.sub, exp };
    } catch {
        return null;
    }
}

// Decides whether this connection may stay. Returns the user, or the
// close code to send.
async function authenticate(req: IncomingMessage): Promise<LiveUser | number> {
    const token = readToken(req);
    if (!token?.sub) return CLOSE_UNAUTHORIZED;
    if (token.role === "customer") return { role: "customer", id: token.sub, exp: token.exp };
    if (token.role === "rider") {
        // Same rule as requireApproved: only approved riders get jobs
        const rider = await prisma.rider.findUnique({ where: { id: token.sub }, select: { approvalStatus: true } });
        if (rider?.approvalStatus !== "APPROVED") return CLOSE_FORBIDDEN;
        return { role: "rider", id: token.sub, exp: token.exp };
    }
    if (token.role === "vendor") {
        // Same rule as requireVerifiedVendor: only verified vendors get orders
        const vendor = await prisma.vendor.findUnique({ where: { id: token.sub }, select: { permitStatus: true } });
        if (vendor?.permitStatus !== "VERIFIED") return CLOSE_FORBIDDEN;
        return { role: "vendor", id: token.sub, exp: token.exp };
    }
    return CLOSE_FORBIDDEN;   // admin and sign-up tokens have no live channel
}

// Keeps track of one accepted connection until it closes
function register(ws: WebSocket, user: LiveUser) {
    const key = keyOf(user.role, user.id);
    const open = connections.get(key) ?? new Set<WebSocket>();
    open.add(ws);
    connections.set(key, open);

    // Close when the access token runs out. The app reconnects with a
    // fresh one, so a signed-out user can't keep listening.
    const expiry = setTimeout(() => ws.close(CLOSE_UNAUTHORIZED, "token_expired"), user.exp * 1000 - Date.now());

    ws.on("close", () => {
        clearTimeout(expiry);
        open.delete(ws);
        if (open.size === 0) connections.delete(key);
    });
    // The apps only listen; anything they send is ignored
    ws.on("message", () => {});
}

// Adds the live endpoint to the HTTP server Express runs on. Returns the
// WebSocket server so tests (and a graceful shutdown) can close it.
export function attachRealtime(server: Server): WebSocketServer {
    // Messages from the apps are ignored, so refuse anything big
    const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });

    server.on("upgrade", (req, socket, head) => {
        const path = new URL(req.url ?? "/", "http://localhost").pathname;
        if (path !== LIVE_PATH) {
            socket.destroy();
            return;
        }
        // Accept first, then check: a refused upgrade reaches a React
        // Native app as an anonymous error, while a close code tells it
        // whether to refresh its token or give up
        wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
    });

    // Heartbeat: a phone that lost signal never says goodbye. Each round
    // pings every connection; one that didn't answer the last ping is cut.
    const alive = new WeakMap<WebSocket, boolean>();

    wss.on("connection", (ws: WebSocket, req: IncomingMessage) => {
        alive.set(ws, true);
        ws.on("pong", () => alive.set(ws, true));
        authenticate(req)
            .then((result) => {
                if (typeof result === "number") ws.close(result);
                else register(ws, result);
            })
            .catch((err) => {
                Sentry.captureException(err);
                ws.close(1011);   // server error: the app retries later
            });
    });
    const heartbeat = setInterval(() => {
        for (const ws of wss.clients) {
            if (alive.get(ws) === false) {
                ws.terminate();
                continue;
            }
            alive.set(ws, false);
            ws.ping();
        }
    }, HEARTBEAT_MS);
    wss.on("close", () => clearInterval(heartbeat));

    return wss;
}
